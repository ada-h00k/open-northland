import { marketTurnoverView } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { describe, expect, it } from 'vitest';
import { bazaarScene } from '../../../src/scenes/economy/bazaar.js';
import { createSceneSim } from '../../../src/scenes/runtime.js';
import { hasRealIr, loadContentUnderTest } from '../helpers.js';

/**
 * The bazaar over the REAL content: the pack's crew, shelves and prices, and the walls and stalls its
 * merchants walk round. The fallback catalogue has no bazaar, so the headless scene test runs without one.
 */

/** Headroom over the measured run, which sold and bought by tick 700. */
const TRADE_TICKS = 3_000;
const TICK_CHUNK = 100;

describe.runIf(hasRealIr())('the bazaar over real content', () => {
  it('sells what its carriers haul from the storehouse and buys with what that earns', async () => {
    const { merge } = await loadContentUnderTest();
    const sim = createSceneSim(bazaarScene, { content: merge.content });
    const turnover = () => marketTurnoverView(sim.snapshot(), HUMAN_PLAYER);
    const traded = (): boolean => turnover().sell.size > 0 && turnover().buy.size > 0;
    while (!traded() && sim.tick < TRADE_TICKS) sim.run(TICK_CHUNK);
    expect(traded()).toBe(true);
  });
});

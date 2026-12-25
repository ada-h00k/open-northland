import { describe, expect, it } from 'vitest';
import { Sandstorm } from '../../../src/components/index.js';
import { Simulation } from '../../../src/index.js';
import { blownSpread, stormLossAt } from '../../../src/systems/conflict/storm-hold.js';
import { testContent } from '../../fixtures/content.js';

const STORM = { radius: 10, coreRadius: 4, startedAt: 0, fullAt: 100 } as const;
const CENTRE = { hx: 40, hy: 40 };
const LONG_SHOT_NODES = 20;
const DRAWS = 400;

const at = (dx: number) => ({ hx: CENTRE.hx + dx, hy: CENTRE.hy });

/** A world with one storm over {@link CENTRE} that blows `shotLossPct` of the shots off in its core. */
function stormy(shotLossPct: number): Simulation {
  const sim = new Simulation({ seed: 3, content: testContent() });
  sim.world.add(sim.world.create(), Sandstorm, {
    player: 0,
    ...CENTRE,
    ...STORM,
    until: 1000,
    walkPacePct: 50,
    attackPacePct: 50,
    shotLossPct,
  });
  return sim;
}

/** How many of {@link DRAWS} long shots from `from` to `to` the storm blows off at `tick`. */
function blownOf(sim: Simulation, from: number, to: number, tick: number = STORM.fullAt): number {
  let blown = 0;
  for (let i = 0; i < DRAWS; i++)
    if (blownSpread(sim.world, { rng: sim.rng, tick }, at(from), at(to), LONG_SHOT_NODES) > 0) blown++;
  return blown;
}

describe("a storm's hold", () => {
  it('is whole in the core and falls to nothing one point past the radius', () => {
    const losses = Array.from({ length: STORM.radius + 2 }, (_, distance) =>
      stormLossAt(STORM, 50, distance, STORM.fullAt),
    );
    expect(new Set(losses.slice(0, STORM.coreRadius + 1))).toEqual(new Set([50]));
    expect(losses).toEqual([...losses].sort((a, b) => b - a));
    expect(losses[STORM.radius]).toBeGreaterThan(0);
    expect(losses[STORM.radius + 1]).toBe(0);
  });

  it('grows slowly at first while the storm gathers, and is whole from then on', () => {
    const loss = (tick: number): number => stormLossAt(STORM, 100, 0, tick);
    expect([0, 10, 50, 90, 100, 500].map(loss)).toEqual([0, 1, 25, 81, 100, 100]);
  });
});

describe('the shots a storm blows off', () => {
  it('are those that leave from it, aim into it or cross it', () => {
    const sim = stormy(100);
    expect(blownOf(sim, 0, 30)).toBe(DRAWS);
    expect(blownOf(sim, -30, 0)).toBe(DRAWS);
    expect(blownOf(sim, -12, 12)).toBe(DRAWS);
  });

  it('are fewer the farther from its core they fly', () => {
    const sim = stormy(50);
    const [core, edge] = [blownOf(sim, 0, 30), blownOf(sim, STORM.radius, 30)];
    expect(core).toBeGreaterThan(DRAWS / 3);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(core / 2);
  });

  it('leave a shot that keeps clear of it alone, its random stream too', () => {
    const sim = stormy(100);
    const state = sim.rng.getState();
    expect(blownOf(sim, STORM.radius + 1, 30)).toBe(0);
    expect(blownOf(sim, 0, 30, STORM.startedAt)).toBe(0);
    expect(sim.rng.getState()).toEqual(state);
  });
});

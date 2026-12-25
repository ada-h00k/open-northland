import type { ContentSet, SandstormPower } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { Production, Stockpile, StormCharge } from '../../../../src/components/index.js';
import { Simulation } from '../../../../src/index.js';
import { testContent } from '../../../fixtures/content.js';
import { CYCLE_TICKS, PLANK, SAWMILL, sawmill, WOOD } from './system/support.js';

const POWER: SandstormPower = {
  chargeGood: PLANK,
  chargeFull: 2,
  radius: 12,
  coreRadius: 8,
  callRadius: 4,
  gatherSeconds: 1,
  seconds: 5,
  walkPacePct: 50,
  attackPacePct: 50,
  shotLossPct: 50,
};
const LOGS = 6;
/** Longer than the whole charge takes, the operator's trips to his seat included. */
const LONG_ENOUGH = CYCLE_TICKS * 8;

function stormContent(power = POWER): ContentSet {
  const base = testContent();
  return {
    ...base,
    buildings: base.buildings.map((b) => (b.typeId === SAWMILL ? { ...b, sandstorm: power } : b)),
  };
}

describe("a sandstorm's charge", () => {
  it('fills from the finished batches, never the shelf, and stops the work when full', () => {
    const sim = new Simulation({ seed: 1, content: stormContent() });
    const { mill } = sawmill(sim, [[WOOD, LOGS]]);
    sim.run(LONG_ENOUGH);
    const stock = sim.world.get(mill, Stockpile).amounts;
    expect(sim.world.get(mill, StormCharge).amount).toBe(POWER.chargeFull);
    expect(stock.get(PLANK) ?? 0).toBe(0);
    expect(stock.get(WOOD)).toBe(LOGS - POWER.chargeFull);
    expect(sim.world.has(mill, Production)).toBe(false);
    // Spent, it wakes the workshop, which slept at a full charge.
    sim.world.remove(mill, StormCharge);
    sim.run(LONG_ENOUGH);
    expect(sim.world.get(mill, StormCharge).amount).toBe(POWER.chargeFull);
  });

  it('takes a last batch that overfills it, so it never stops short of full', () => {
    const base = stormContent({ ...POWER, chargeFull: 3 });
    const content: ContentSet = {
      ...base,
      buildings: base.buildings.map((b) => ({
        ...b,
        recipes: b.recipes.map((r) => ({
          ...r,
          outputs: r.outputs.map((out) => (out.goodType === PLANK ? { ...out, amount: 2 } : out)),
        })),
      })),
    };
    const sim = new Simulation({ seed: 1, content });
    const { mill } = sawmill(sim, [[WOOD, LOGS]]);
    sim.run(LONG_ENOUGH);
    expect(sim.world.get(mill, StormCharge).amount).toBe(3);
  });
});

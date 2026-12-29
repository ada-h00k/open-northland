import type { ContentSet, SandstormPower } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  IdleStand,
  JobAssignment,
  Production,
  Stockpile,
  StormCharge,
} from '../../../../src/components/index.js';
import { Simulation } from '../../../../src/index.js';
import { testContent } from '../../../fixtures/content.js';
import { CARPENTER, CYCLE_TICKS, PLANK, SAWMILL, sawmill, spawnSettler, WOOD } from './system/support.js';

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
  kin: { walkPacePct: 50, attackPacePct: 50, shotLossPct: 50 },
  wanderRadius: 0,
  wanderPace: 60,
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

  it('asks no works of its makers, though the good asks them of an ordinary workshop', () => {
    const chargedBy = (content: ContentSet): number => {
      const sim = new Simulation({ seed: 1, content });
      const { mill } = sawmill(sim, [[WOOD, LOGS]], false);
      sim.world.add(spawnSettler(sim, CARPENTER, 0, 0), JobAssignment, { workplace: mill });
      sim.run(LONG_ENOUGH);
      return LOGS - (sim.world.get(mill, Stockpile).amounts.get(WOOD) ?? 0);
    };
    expect(chargedBy(stormContent())).toBe(POWER.chargeFull);
    expect(chargedBy(testContent())).toBe(0);
  });

  it("states a priest's work there, never a temple's blessing", () => {
    const base = stormContent();
    const content: ContentSet = {
      ...base,
      jobs: base.jobs.map((job) => (job.typeId === CARPENTER ? { ...job, id: 'priest' } : job)),
    };
    const sim = new Simulation({ seed: 1, content });
    const { mill, worker } = sawmill(sim, []);
    if (worker === null) throw new Error('the mill has no worker');
    sim.world.add(worker, IdleStand, { standing: true });
    expect(sim.workStatus(worker)).toMatchObject({ kind: 'waitingInput' });
    sim.world.add(mill, StormCharge, { amount: POWER.chargeFull });
    expect(sim.workStatus(worker)).toEqual({ kind: 'stormCharged' });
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

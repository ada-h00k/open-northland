import { describe, expect, it } from 'vitest';
import {
  Equipment,
  ensureEquipment,
  FROST_FULL,
  Frost,
  MoveGoal,
  SettlerNeeds,
  writeEquipSlot,
} from '../../../../src/components/index.js';
import { ONE, ZERO } from '../../../../src/core/fixed.js';
import type { Entity } from '../../../../src/ecs/world.js';
import type { Simulation } from '../../../../src/index.js';
import {
  bandStepTicks,
  marchBands,
  START_SQUARE_NODES,
} from '../../../../src/systems/movement/march/bands.js';
import { walkStepModifiersOf, walkStepTicks } from '../../../../src/systems/movement/walk-cost.js';
import { ctxOf } from '../../../fixtures/context.js';
import { blockOf, field, orderShift, soldierAt, terrainOf } from './support.js';

const BOOTS_GOOD = 30;
const AMULET_SPEED = 28;
const ROAD = 1;
const PLAIN = 2;
const SNOW = 5;

function giveBoots(sim: Simulation, men: readonly Entity[]): void {
  for (const e of men) {
    ensureEquipment(sim.world, e);
    writeEquipSlot(sim.world, e, 'boots', 0, { goodType: BOOTS_GOOD, degreeOfUse: ZERO });
  }
}

describe('the bands of one order', () => {
  it('sets men who stand apart out as bands of their own, and a lone man without one', () => {
    const sim = field(200, 60);
    const west = blockOf(sim, 6, 3, 10, 10);
    const east = blockOf(sim, 4, 2, 10 + 3 * START_SQUARE_NODES, 10);
    const lone = soldierAt(sim, 10 + 6 * START_SQUARE_NODES, 40);
    const bands = marchBands(sim.world, ctxOf(sim), [...west, ...east, lone]);

    const named = (men: readonly Entity[]) => [...new Set(men.map((e) => bands.get(e)?.band))];
    expect(named(west)).toHaveLength(1);
    expect(named(east)).toHaveLength(1);
    expect(named(west)[0]).not.toBe(named(east)[0]);
    expect(bands.has(lone)).toBe(false);
  });

  it('keeps two orders of one tick apart, though the same man leads both', () => {
    const ROW = 60;
    const sim = field(200, 2 * ROW);
    const men = blockOf(sim, 12, 6, 10, ROW);
    const again = men.filter((_, i) => i === 0 || i >= 6);
    orderShift(sim, men, 90, -40);
    orderShift(sim, again, 90, 40);
    sim.step();

    const goalRow = (e: Entity): number => terrainOf(sim).yOf(sim.world.get(e, MoveGoal).cell);
    for (const e of men) expect(Math.sign(goalRow(e) - ROW)).toBe(again.includes(e) ? 1 : -1);
  });

  it('walks a band at the pace of its slowest rested man on every ground, a tired one not counted', () => {
    const sim = field(60, 40);
    const shod = blockOf(sim, 4, 2, 10, 10);
    giveBoots(sim, shod);
    const swift = blockOf(sim, 4, 2, 20, 10);
    giveBoots(sim, swift);
    for (const e of swift) {
      sim.world.mut(e, Equipment).misc = [{ goodType: AMULET_SPEED, degreeOfUse: ZERO }, null, null, null];
    }
    const tired = soldierAt(sim, 14, 10);
    sim.world.mut(tired, SettlerNeeds).fatigue = ONE;
    const barefoot = soldierAt(sim, 15, 10);

    const own = (e: Entity, roughness: number) =>
      walkStepTicks(roughness, walkStepModifiersOf(sim.world, e, sim.content));
    const together = (men: readonly Entity[], roughness: number) => {
      const march = marchBands(sim.world, ctxOf(sim), men).get(men[0] as Entity);
      return march === undefined ? undefined : bandStepTicks(march, roughness);
    };
    for (const ground of [PLAIN, SNOW]) {
      expect(together([...shod, tired], ground)).toBe(own(shod[0] as Entity, ground));
      expect(together([...shod, tired, barefoot], ground)).toBe(own(barefoot, ground));
      expect(together(swift, ground)).toBe(own(swift[0] as Entity, ground));
    }
    expect(together(shod, ROAD)).toBe(own(shod[0] as Entity, ROAD));
  });

  it('does not slow a band for the frost on one of its men', () => {
    const sim = field(60, 40);
    const men = blockOf(sim, 4, 2, 10, 10);
    const pace = () => marchBands(sim.world, ctxOf(sim), men).get(men[0] as Entity)?.stepTicks;
    const warm = pace();
    sim.world.add(men[1] as Entity, Frost, { amount: FROST_FULL / 2, tick: sim.tick });
    expect(pace()).toBe(warm);
  });
});

import { describe, expect, it } from 'vitest';
import {
  type BandPlace,
  Carrying,
  FROST_FULL,
  Frost,
  MoveGoal,
  SettlerNeeds,
} from '../../../../src/components/index.js';
import { ONE } from '../../../../src/core/fixed.js';
import type { Entity } from '../../../../src/ecs/world.js';
import {
  bandStepTicks,
  marchBands,
  START_SQUARE_NODES,
} from '../../../../src/systems/movement/march/bands.js';
import { walkStepModifiersOf, walkStepTicks } from '../../../../src/systems/movement/walk-cost.js';
import { testContent } from '../../../fixtures/content.js';
import { ctxOf } from '../../../fixtures/context.js';
import { terrainOf } from '../../../fixtures/terrain.js';
import { blockOf, field, giveBoots, makeSwift, orderShift, soldierAt } from './support.js';

const ROAD = 1;
const PLAIN = 2;
const SNOW = 5;
const WOOD = 1;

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

  it('asks for each man the pace he walks rested on every ground, and for a tired one none', () => {
    const sim = field(60, 40);
    const barefoot = soldierAt(sim, 10, 10);
    const shod = soldierAt(sim, 12, 10);
    giveBoots(sim, [shod]);
    const swift = soldierAt(sim, 14, 10);
    makeSwift(sim, [swift]);
    const tired = soldierAt(sim, 16, 10);
    sim.world.mut(tired, SettlerNeeds).fatigue = ONE;

    const bands = marchBands(sim.world, ctxOf(sim), [barefoot, shod, swift, tired]);
    const asked = (e: Entity, roughness: number) => bandStepTicks(bands.get(e) as BandPlace, roughness);
    for (const ground of [ROAD, PLAIN, SNOW]) {
      for (const e of [barefoot, shod, swift])
        expect(asked(e, ground)).toBe(walkStepTicks(ground, walkStepModifiersOf(sim.world, e, sim.content)));
      expect(asked(tired, ground)).toBe(0);
    }
  });

  it('keeps a swift nation whose step on plain ground meets the floor at its own pace on rough ground', () => {
    const base = testContent();
    const quick = { damageTakenPct: {}, stepTicks: -1 };
    const content = { ...base, tribes: base.tribes.map((t) => ({ ...t, soldier: quick })) };
    const sim = field(60, 40, undefined, undefined, content);
    const men = blockOf(sim, 4, 2, 10, 10);
    makeSwift(sim, men);
    const e = men[0] as Entity;
    const pace = marchBands(sim.world, ctxOf(sim), men).get(e) as BandPlace;
    const steps = [ROAD, PLAIN, SNOW].map((ground) => bandStepTicks(pace, ground));
    expect(steps).toEqual([3, 3, 5]); // on snow 2 + 2 - 2 - 1 + ceil(8 / 2)
  });

  it('does not slow a band for the frost on one of its men or the load he is about to set down', () => {
    const sim = field(60, 40);
    const men = blockOf(sim, 4, 2, 10, 10);
    const e = men[1] as Entity;
    const pace = () => marchBands(sim.world, ctxOf(sim), men).get(e)?.stepTicks;
    const rested = pace();
    sim.world.add(e, Frost, { amount: FROST_FULL / 2, tick: sim.tick });
    sim.world.add(e, Carrying, { goodType: WOOD, amount: 1 });
    expect(pace()).toBe(rested);
  });
});

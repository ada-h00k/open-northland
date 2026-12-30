import { describe, expect, it } from 'vitest';
import {
  addPerson,
  Felling,
  MineDeposit,
  Position,
  Resource,
  Stockpile,
} from '../../../../../../src/components/index.js';
import type { Entity } from '../../../../../../src/ecs/world.js';
import { fx, Simulation } from '../../../../../../src/index.js';
import {
  anchorOnlyFootprint,
  EXPERIENCE_MASTERY_XP,
  stampResourceFootprintData,
} from '../../../../../../src/systems/index.js';
import { harvestFromNode } from '../../../../../../src/systems/settlers/atomics/effects/goods/harvest.js';
import { carryParchment, withParchment } from '../../../../../fixtures/content/parchment.js';
import { testContent } from '../../../../../fixtures/content.js';
import { ctxOf } from '../../../../../fixtures/context.js';
import { setTrackXp } from '../../../../../fixtures/skill.js';

const WOODCUTTER = 1;
const WOOD = 1;
const WOOD_TRACK = 1;
const TREE_WOOD = 4;
const HARVEST_WOOD = 24;
const ONE_STROKE = 1;
/** A fifth of a piece: the raise gives one more for every five worked. */
const BONUS_PCT = 20;
const WORKS_PER_EXTRA = 5;

function woodcutter(xp: number): { sim: Simulation; cutter: Entity } {
  const sim = new Simulation({ seed: 1, content: withParchment(testContent(), 1000, BONUS_PCT) });
  const cutter = sim.world.create();
  sim.world.add(cutter, Position, { x: fx.fromInt(2), y: fx.fromInt(2) });
  const rested = fx.fromInt(0);
  addPerson(sim.world, cutter, {
    tribe: 1,
    jobType: WOODCUTTER,
    hunger: rested,
    fatigue: rested,
    piety: rested,
    enjoyment: rested,
  });
  setTrackXp(sim.world, cutter, WOOD_TRACK, xp);
  carryParchment(sim, cutter);
  return { sim, cutter };
}

function node(sim: Simulation, remaining: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(1), y: fx.fromInt(1) });
  sim.world.add(e, Resource, { goodType: WOOD, remaining, harvestAtomic: HARVEST_WOOD });
  stampResourceFootprintData(sim.world, e, anchorOnlyFootprint());
  return e;
}

/** The wood lying on the ground. */
function onGround(sim: Simulation): number {
  let units = 0;
  for (const pile of sim.world.query(Stockpile))
    units += sim.world.get(pile, Stockpile).amounts.get(WOOD) ?? 0;
  return units;
}

describe('harvestFromNode with a parchment at full experience', () => {
  it('fells every fifth tree for twice its wood', () => {
    const { sim, cutter } = woodcutter(EXPERIENCE_MASTERY_XP);
    const felled = Array.from({ length: WORKS_PER_EXTRA }, () => {
      const tree = node(sim, TREE_WOOD);
      sim.world.add(tree, Felling, { chops: 0 });
      return harvestFromNode(sim.world, ctxOf(sim), cutter, tree, WOOD, ONE_STROKE);
    });
    expect(felled).toEqual([TREE_WOOD, TREE_WOOD, TREE_WOOD, TREE_WOOD, 2 * TREE_WOOD]);
    expect(onGround(sim)).toBe((WORKS_PER_EXTRA + 1) * TREE_WOOD);
  });

  it.each([
    ['at full experience one more unit from every five', EXPERIENCE_MASTERY_XP, 1],
    ['short of it none', EXPERIENCE_MASTERY_XP - 1, 0],
  ])('chips a deposit for %s, which it does not drain', (_case, xp, extra) => {
    const { sim, cutter } = woodcutter(xp);
    const SIZE = 10;
    const deposit = node(sim, SIZE);
    sim.world.add(deposit, MineDeposit, { initial: SIZE, levels: 1, strikes: 0 });
    let units = 0;
    for (let i = 0; i < WORKS_PER_EXTRA; i++)
      units += harvestFromNode(sim.world, ctxOf(sim), cutter, deposit, WOOD, ONE_STROKE);
    expect(units).toBe(WORKS_PER_EXTRA + extra);
    expect(onGround(sim)).toBe(WORKS_PER_EXTRA + extra);
    expect(sim.world.get(deposit, Resource).remaining).toBe(SIZE - WORKS_PER_EXTRA);
  });
});

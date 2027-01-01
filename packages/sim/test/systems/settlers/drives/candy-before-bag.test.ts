import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  CurrentAtomic,
  Equipment,
  GroundDrop,
  Health,
  MealBreak,
  MoveGoal,
  NeedOrder,
  NoRegeneration,
  Owner,
  Position,
  Stockpile,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { fx, positionOfNode, Simulation } from '../../../../src/index.js';
import { mutNeeds } from '../../../../src/systems/lifecycle/needs/index.js';
import { CANDY_INSTEAD_OF_BAG_NODES } from '../../../../src/systems/settlers/targets/index.js';
import { withLooks } from '../../../fixtures/content/looks.js';
import { testContent } from '../../../fixtures/content.js';
import { justAbove, NEED_DRIVE_THRESHOLD, needsSettlerAt } from '../../../fixtures/needs.js';
import { needsOf } from '../../../fixtures/settler.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';

/**
 * A hungry soldier with food in his bag goes for a cake close by and keeps the bag for the march. Cakes lie on
 * the row he stands on, node (2, 6).
 */

const FOOD = 3;
const PROVISIONS = 30;
const FOOD_EXTRA = 40;
const SOLDIER = 31;
const PLAYER = 0;
const SOLDIER_X = 2;
const CLOSE = SOLDIER_X + CANDY_INSTEAD_OF_BAG_NODES - 4;
const TOO_FAR = SOLDIER_X + CANDY_INSTEAD_OF_BAG_NODES + 2;
/** Time to walk to the close cake and eat it. */
const MEAL_TICKS = 1200;
/** Part of the walk to the close cake. */
const WALK_TICKS = 40;
/** Walks too short for a stop on the way, so hunger turns critical on them. */
const SHORT_WALKS = 60;
const SHORT_WALK_NODES = 3;
const ALMOST_STARVING = fx.div(fx.fromInt(98), fx.fromInt(100));
const ENEMY_CELLS = 5;

function candyContent(): ContentSet {
  const base = testContent();
  return parseContentSet(
    withLooks({ ...base, goods: [...base.goods, { typeId: FOOD_EXTRA, id: 'food_extra', weight: 1 }] }),
  );
}

interface Spot {
  readonly goodType: number;
  readonly x: number;
}

function hungrySoldier(...heaps: readonly Spot[]): { readonly sim: Simulation; readonly soldier: Entity } {
  const sim = new Simulation({ seed: 1, content: candyContent(), map: grassNodeMap(160, 20) });
  const soldier = needsSettlerAt(sim, 1, 3, { hunger: justAbove(NEED_DRIVE_THRESHOLD) }, SOLDIER);
  sim.world.add(soldier, Owner, { player: PLAYER });
  const unused = { degreeOfUse: fx.fromInt(0) };
  const food = { goodType: FOOD, ...unused };
  const provisions = { goodType: PROVISIONS, ...unused, holds: [food, { ...food }] };
  sim.world.add(soldier, Equipment, {
    boots: null,
    tool: null,
    weapon: null,
    armor: null,
    misc: [provisions, null, null, null],
  });
  for (const { goodType, x } of heaps) {
    const heap = sim.world.create();
    sim.world.add(heap, Position, positionOfNode(x, 6));
    sim.world.add(heap, Stockpile, { amounts: new Map([[goodType, 1]]) });
    sim.world.add(heap, GroundDrop, { goodType });
  }
  return { sim, soldier };
}

const mealsInBag = (sim: Simulation, soldier: Entity): number =>
  sim.world.get(soldier, Equipment).misc[0]?.holds?.length ?? 0;

const eatsFromBag = (sim: Simulation, soldier: Entity): boolean =>
  sim.world.tryGet(soldier, CurrentAtomic)?.effect.kind === 'drink';

describe('a cake before the food in the bag', () => {
  it('sends a hungry soldier for a close cake past nearer plain food, and leaves his bag as it was', () => {
    const { sim, soldier } = hungrySoldier(
      { goodType: FOOD, x: SOLDIER_X + 6 },
      { goodType: FOOD_EXTRA, x: CLOSE },
    );
    sim.step();
    expect(sim.world.has(soldier, MoveGoal)).toBe(true);
    for (let i = 0; i < MEAL_TICKS; i++) {
      sim.step();
      expect(eatsFromBag(sim, soldier)).toBe(false);
    }
    expect(needsOf(sim, soldier).hunger).toBeLessThan(NEED_DRIVE_THRESHOLD);
    expect(mealsInBag(sim, soldier)).toBe(2);
    const left = [...sim.world.query(Stockpile)].flatMap((heap) => [
      ...sim.world.get(heap, Stockpile).amounts,
    ]);
    expect(left).toEqual([[FOOD, 1]]);
  });

  it('feeds him from the bag where he stands with no cake, or only one too far off', () => {
    for (const heaps of [[], [{ goodType: FOOD, x: CLOSE }], [{ goodType: FOOD_EXTRA, x: TOO_FAR }]]) {
      const { sim, soldier } = hungrySoldier(...heaps);
      sim.step();
      expect(eatsFromBag(sim, soldier)).toBe(true);
      expect(sim.world.has(soldier, MoveGoal)).toBe(false);
    }
  });

  it('answers an order to eat with the cake too, and a soldier forbidden to look for food with the bag', () => {
    const ordered = hungrySoldier({ goodType: FOOD_EXTRA, x: CLOSE });
    ordered.sim.world.add(ordered.soldier, NeedOrder, { need: 'hunger' });
    ordered.sim.step();
    expect(ordered.sim.world.has(ordered.soldier, MoveGoal)).toBe(true);

    const held = hungrySoldier({ goodType: FOOD_EXTRA, x: CLOSE });
    held.sim.world.add(held.soldier, NoRegeneration, { prohibited: true });
    held.sim.step();
    expect(eatsFromBag(held.sim, held.soldier)).toBe(true);
  });

  it('keeps the bag for the march on a meal break from a string of walks too', () => {
    const { sim, soldier } = hungrySoldier({ goodType: FOOD_EXTRA, x: CLOSE });
    mutNeeds(sim.world, soldier, sim.tick).hunger = ALMOST_STARVING;
    for (let i = 0; i < SHORT_WALKS; i++) {
      const x = SOLDIER_X + (i % 2 === 0 ? SHORT_WALK_NODES : 0);
      sim.enqueueSetup({ kind: 'moveUnit', entity: soldier, x, y: 6, queued: i > 0 });
    }
    let brokeOff = false;
    for (let i = 0; i < MEAL_TICKS; i++) {
      sim.step();
      brokeOff ||= sim.world.has(soldier, MealBreak);
      expect(eatsFromBag(sim, soldier)).toBe(false);
    }
    expect(brokeOff).toBe(true);
    expect(needsOf(sim, soldier).hunger).toBeLessThan(NEED_DRIVE_THRESHOLD);
    expect(mealsInBag(sim, soldier)).toBe(2);
  });

  it('turns to the bag when the cake is gone before he reaches it', () => {
    const { sim, soldier } = hungrySoldier({ goodType: FOOD_EXTRA, x: CLOSE });
    sim.run(WALK_TICKS);
    expect(eatsFromBag(sim, soldier)).toBe(false);
    for (const heap of [...sim.world.query(Stockpile)]) sim.world.destroy(heap);
    for (let i = 0; i < MEAL_TICKS && mealsInBag(sim, soldier) === 2; i++) sim.step();
    expect(mealsInBag(sim, soldier)).toBe(1);
    expect(needsOf(sim, soldier).hunger).toBeLessThan(NEED_DRIVE_THRESHOLD);
  });

  it('feeds a soldier with an enemy near from the bag', () => {
    const { sim, soldier } = hungrySoldier({ goodType: FOOD_EXTRA, x: CLOSE });
    sim.world.add(soldier, Health, { hitpoints: 1000, max: 1000 });
    const enemy = needsSettlerAt(sim, 1 + ENEMY_CELLS, 3, {}, SOLDIER);
    sim.world.add(enemy, Owner, { player: PLAYER + 1 });
    sim.world.add(enemy, Health, { hitpoints: 1000, max: 1000 });
    sim.step();
    expect(sim.world.has(soldier, MoveGoal)).toBe(false);
    for (let i = 0; i < MEAL_TICKS && mealsInBag(sim, soldier) === 2; i++) sim.step();
    expect(mealsInBag(sim, soldier)).toBe(1);
  });
});

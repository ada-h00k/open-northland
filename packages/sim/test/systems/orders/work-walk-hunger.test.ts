import { describe, expect, it } from 'vitest';
import {
  Building,
  Carrying,
  CurrentAtomic,
  JobAssignment,
  MealBreakRetry,
  Owner,
  PathFollow,
  Position,
  Stockpile,
} from '../../../src/components/index.js';
import { type Fixed, fx } from '../../../src/core/fixed.js';
import type { Entity } from '../../../src/ecs/world.js';
import { ONE, Simulation } from '../../../src/index.js';
import { NEED_CRITICAL_THRESHOLD, NEED_DRIVE_THRESHOLD, needBar } from '../../../src/systems/index.js';
import { standingHouse } from '../../fixtures/buildings.js';
import { testContent } from '../../fixtures/content.js';
import { needsOf, setNeeds, settlerAt } from '../../fixtures/settler.js';
import { grassCellMap as grassMap, waterColumnMap } from '../../fixtures/terrain.js';

/** A settler walking for its work with a load brings it home before it eats, unless its hunger is critical or the
 *  load is food. */

const VIKING = 1;
const PLAYER = 0;
const WOODCUTTER = 1;
const HEADQUARTERS = 1;
const WOOD = 1;
const FOOD = 3;
const START_X = 2;
const STORE_X = 90;
/** Near enough to reach before the hunger that starts on the way turns critical. */
const NEAR_STORE_X = 30;
const WALK_BUDGET = 4000;
/** Hungry a few steps into a walk that is far from its end. */
const NEARLY_HUNGRY: Fixed = fx.sub(NEED_DRIVE_THRESHOLD, needBar(40));

/** A settler at {@link START_X} with one unit of `good` to deliver to the only store, at `storeX`. */
function hauler(
  good: number,
  hunger = NEARLY_HUNGRY,
  storeX = STORE_X,
  map = grassMap(96, 8),
): { sim: Simulation; e: Entity; store: Entity } {
  const sim = new Simulation({ seed: 1, content: testContent(), map });
  const store = sim.world.create();
  sim.world.add(store, Position, { x: fx.fromInt(storeX), y: fx.fromInt(4) });
  sim.world.add(store, Building, {
    ...standingHouse(sim.content, HEADQUARTERS, VIKING),
    built: ONE,
    level: 0,
  });
  sim.world.add(store, Owner, { player: PLAYER });
  sim.world.add(store, Stockpile, { amounts: new Map() });
  const e = settlerAt(sim, {
    jobType: WOODCUTTER,
    needs: { hunger },
    position: { x: fx.fromInt(START_X), y: fx.fromInt(4) },
  });
  sim.world.add(e, Owner, { player: PLAYER });
  sim.world.add(e, Carrying, { goodType: good, amount: 1 });
  return { sim, e, store };
}

function foodPileAt(sim: Simulation, x: number): void {
  const pile = sim.world.create();
  sim.world.add(pile, Position, { x: fx.fromInt(x), y: fx.fromInt(6) });
  sim.world.add(pile, Stockpile, { amounts: new Map([[FOOD, 1]]) });
}

/** Counts the walks `e` ended, by arrival or by breaking off, each time it is asked after a step. */
function walkEnds(sim: Simulation, e: Entity): () => number {
  let ends = 0;
  let walked = false;
  return () => {
    const walks = sim.world.has(e, PathFollow);
    if (walked && !walks) ends++;
    walked = walks;
    return ends;
  };
}

function stepUntil(sim: Simulation, done: () => boolean, what: string): void {
  for (let t = 0; t < WALK_BUDGET; t++) {
    if (done()) return;
    sim.step();
  }
  throw new Error(`${what} not reached within ${WALK_BUDGET} ticks`);
}

const eats = (sim: Simulation, e: Entity): boolean =>
  sim.world.tryGet(e, CurrentAtomic)?.effect.kind === 'eat';
const cellX = (sim: Simulation, e: Entity): number => fx.toInt(sim.world.get(e, Position).x);

describe('hunger on a work walk', () => {
  it('eats the food it carries where it stands, long before the end of the haul', () => {
    const { sim, e, store } = hauler(FOOD);
    stepUntil(sim, () => eats(sim, e), 'meal');
    expect(cellX(sim, e)).toBeLessThan(STORE_X / 2);
    expect(sim.world.has(e, Carrying)).toBe(false);
    expect(sim.world.get(store, Stockpile).amounts.get(FOOD) ?? 0).toBe(0);
  });

  it('delivers its load before it goes to food it passed on the way', () => {
    const { sim, e, store } = hauler(WOOD, NEARLY_HUNGRY, NEAR_STORE_X);
    foodPileAt(sim, 20);
    const ends = walkEnds(sim, e);
    stepUntil(sim, () => ends() >= 0 && eats(sim, e), 'meal');
    expect(ends()).toBe(2); // at the store's door, and at the food
    expect(sim.world.get(store, Stockpile).amounts.get(WOOD)).toBe(1);
  });

  it('stands down for a meal at once with a load nothing takes', () => {
    const { sim, e, store } = hauler(WOOD);
    sim.world.remove(store, Stockpile);
    foodPileAt(sim, 20);
    setNeeds(sim, e, { hunger: NEED_DRIVE_THRESHOLD });
    stepUntil(sim, () => eats(sim, e), 'meal');
  });

  it('stands down for a meal once the walk to the store it is posted to has failed', () => {
    const { sim, e, store } = hauler(WOOD, NEED_DRIVE_THRESHOLD, STORE_X, waterColumnMap(96, 8, 50));
    sim.world.add(e, JobAssignment, { workplace: store });
    foodPileAt(sim, 6);
    stepUntil(sim, () => eats(sim, e), 'meal');
    expect(needsOf(sim, e).hunger).toBeLessThan(NEED_CRITICAL_THRESHOLD);
  });

  it('lays its load on the ground and eats once its hunger is critical', () => {
    const { sim, e, store } = hauler(WOOD, fx.sub(NEED_CRITICAL_THRESHOLD, needBar(40)));
    foodPileAt(sim, 20);
    stepUntil(sim, () => eats(sim, e), 'meal');
    expect(sim.world.has(e, Carrying)).toBe(false);
    expect(sim.world.get(store, Stockpile).amounts.get(WOOD) ?? 0).toBe(0);
    const heaps = [...sim.world.query(Stockpile)].filter((s) => s !== store);
    expect(heaps.some((heap) => sim.world.get(heap, Stockpile).amounts.get(WOOD) === 1)).toBe(true);
  });

  it('with critical hunger and nothing to eat breaks its walk once per retry period, and still delivers', () => {
    const { sim, e, store } = hauler(WOOD, fx.sub(NEED_CRITICAL_THRESHOLD, needBar(40)));
    const retries = new Set<number>();
    const ends = walkEnds(sim, e);
    stepUntil(
      sim,
      () => {
        const retry = sim.world.tryGet(e, MealBreakRetry);
        if (retry !== undefined) retries.add(retry.retryAt);
        ends();
        return sim.world.get(store, Stockpile).amounts.get(WOOD) === 1;
      },
      'delivery',
    );
    expect(retries.size).toBeGreaterThan(0);
    expect(ends()).toBeLessThanOrEqual(retries.size + 1); // the last one at the store's door
    expect(needsOf(sim, e).hunger).toBeGreaterThan(NEED_DRIVE_THRESHOLD);
  });
});

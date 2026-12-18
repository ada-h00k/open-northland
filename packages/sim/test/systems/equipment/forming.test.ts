import { describe, expect, it } from 'vitest';
import {
  addPerson,
  Equipment,
  type EquipmentSlot,
  EquipOrder,
  MISC_EQUIP_SLOTS,
  Owner,
  Position,
  Stance,
  Stockpile,
  setNeedsEnabled,
  setSettlerJob,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, ONE, Simulation } from '../../../src/index.js';
import { applyTradeChange } from '../../../src/systems/economy/jobs/trade-change.js';
import { formCarriedGoods } from '../../../src/systems/equipment/index.js';
import { defaultStance } from '../../../src/systems/readviews/index.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { grassCellMap as grassMap } from '../../fixtures/terrain.js';

/**
 * A soldier's carried food: plain food goes in a misc place of a soldier alone, forms provisions with an
 * unopened mead, and is set down when he leaves the trade. Fixture goods: 3 = food_simple, 13 = mead,
 * 30 = provisions (formed from the two).
 */

const FOOD = 3;
const MEAD = 13;
const PROVISIONS = 30;
const WOODCUTTER = 1;
const SOLDIER = 31;
const VIKING = 1;
const PLAYER = 0;
/** Enough ticks for a fetch across the small map and the walk back. */
const ERRAND_TICKS = 600;

const fresh = (goodType: number): EquipmentSlot => ({ goodType, degreeOfUse: fx.fromInt(0) });
const opened = (goodType: number): EquipmentSlot => ({ goodType, degreeOfUse: fx.div(ONE, fx.fromInt(2)) });

function freshSim(): Simulation {
  const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(16, 6) });
  setNeedsEnabled(sim.world, false);
  return sim;
}

function manAt(sim: Simulation, x: number, y: number, jobType: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(y) });
  const rested = fx.fromInt(0);
  addPerson(sim.world, e, {
    tribe: VIKING,
    jobType: WOODCUTTER,
    hunger: rested,
    fatigue: rested,
    piety: rested,
    enjoyment: rested,
  });
  sim.world.add(e, Owner, { player: PLAYER });
  if (jobType === SOLDIER) {
    setSettlerJob(sim.world, e, SOLDIER);
    sim.world.add(e, Stance, { mode: defaultStance(sim.world, sim.content, e), anchorCell: null });
  }
  return e;
}

function carry(sim: Simulation, e: Entity, slots: ReadonlyArray<EquipmentSlot | null>): void {
  const misc = [...slots, ...new Array<EquipmentSlot | null>(MISC_EQUIP_SLOTS).fill(null)].slice(
    0,
    MISC_EQUIP_SLOTS,
  );
  sim.world.add(e, Equipment, { boots: null, tool: null, weapon: null, armor: null, misc });
}

function pileAt(sim: Simulation, x: number, y: number, goodType: number, amount: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(y) });
  sim.world.add(e, Stockpile, { amounts: new Map([[goodType, amount]]) });
  return e;
}

const carried = (sim: Simulation, e: Entity): (number | null)[] =>
  (sim.world.tryGet(e, Equipment)?.misc ?? []).map((slot) => slot?.goodType ?? null);

describe('carried food and provisions', () => {
  it('a soldier ordered to take plain food fetches it into his bag; a civilian is refused', () => {
    const sim = freshSim();
    const soldier = manAt(sim, 2, 2, SOLDIER);
    const civilian = manAt(sim, 2, 4, WOODCUTTER);
    pileAt(sim, 10, 3, FOOD, 2);
    for (const entity of [soldier, civilian]) {
      sim.enqueueSetup({ kind: 'equipGood', entity, group: 'misc', slot: 0, goodType: FOOD });
    }
    sim.step();
    expect(sim.world.has(civilian, EquipOrder)).toBe(false);

    sim.run(ERRAND_TICKS);
    expect(carried(sim, soldier)).toEqual([FOOD, null, null, null]);
    expect(carried(sim, civilian)).toEqual([]);
  });

  it('food and unopened mead form provisions in the lower place as the second one is fetched', () => {
    const sim = freshSim();
    const soldier = manAt(sim, 2, 2, SOLDIER);
    carry(sim, soldier, [null, fresh(MEAD)]);
    pileAt(sim, 10, 2, FOOD, 1);
    sim.enqueueSetup({ kind: 'equipGood', entity: soldier, group: 'misc', slot: 2, goodType: FOOD });

    sim.run(ERRAND_TICKS);
    expect(sim.world.get(soldier, Equipment).misc).toEqual([null, fresh(PROVISIONS), null, null]);
  });

  it('a soldier spawned with food and unopened mead, or a man taking the trade with them, holds provisions', () => {
    const sim = freshSim();
    const bag = [{ goodType: MEAD }, { goodType: FOOD }];
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: SOLDIER,
      x: 2,
      y: 2,
      tribe: VIKING,
      equipment: { misc: bag },
    });
    sim.step();
    const [spawned] = sim.world.query(Equipment);
    expect(spawned === undefined ? [] : carried(sim, spawned)).toEqual([PROVISIONS, null, null, null]);

    const recruit = manAt(sim, 2, 4, WOODCUTTER);
    carry(sim, recruit, [fresh(FOOD), fresh(MEAD)]);
    applyTradeChange(sim.world, ctxOf(sim), recruit, SOLDIER);
    expect(carried(sim, recruit)).toEqual([PROVISIONS, null, null, null]);
  });

  it('nothing forms with an opened mead, nor in the bag of a man who is no soldier', () => {
    const sim = freshSim();
    const soldier = manAt(sim, 2, 2, SOLDIER);
    const civilian = manAt(sim, 2, 4, WOODCUTTER);
    carry(sim, soldier, [fresh(FOOD), opened(MEAD)]);
    carry(sim, civilian, [fresh(FOOD), fresh(MEAD)]);

    formCarriedGoods(sim.world, ctxOf(sim), soldier);
    formCarriedGoods(sim.world, ctxOf(sim), civilian);
    expect(carried(sim, soldier)).toEqual([FOOD, MEAD, null, null]);
    expect(carried(sim, civilian)).toEqual([FOOD, MEAD, null, null]);
  });

  it('a soldier taking another trade sets his food down and loses opened provisions, keeping his mead', () => {
    const sim = freshSim();
    const soldier = manAt(sim, 2, 2, SOLDIER);
    carry(sim, soldier, [fresh(FOOD), fresh(MEAD), opened(PROVISIONS)]);

    applyTradeChange(sim.world, ctxOf(sim), soldier, WOODCUTTER);
    expect(carried(sim, soldier)).toEqual([null, MEAD, null, null]);
    const dropped = [...sim.world.query(Stockpile)].map((pile) => [
      ...sim.world.get(pile, Stockpile).amounts,
    ]);
    expect(dropped).toEqual([[[FOOD, 1]]]);
  });
});

import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  addPerson,
  Building,
  Carrying,
  Equipment,
  type EquipmentSlot,
  EquipOrder,
  MISC_EQUIP_SLOTS,
  Owner,
  Position,
  Stance,
  Stockpile,
  setNeedsEnabled,
  setOpenedDegree,
  setSettlerJob,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, ONE, Simulation } from '../../../src/index.js';
import { nodeOfPosition } from '../../../src/nav/halfcell.js';
import { applyTradeChange } from '../../../src/systems/economy/jobs/trade-change.js';
import { formCarriedGoods } from '../../../src/systems/equipment/index.js';
import { defaultStance } from '../../../src/systems/readviews/index.js';
import { standingHouse } from '../../fixtures/buildings.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { grassCellMap as grassMap } from '../../fixtures/terrain.js';

/**
 * A soldier's carried food: plain food goes in a misc place of a soldier alone, forms provisions with mead,
 * and is set down when he leaves the trade; provisions never leave a bag whole. Fixture goods:
 * 3 = food_simple, 13 = mead (two sips), 30 = provisions (two portions, formed from the two; with opened mead they
 * keep the share of its sips left, rounded up; set down, unused ones leave food alone).
 */

const FOOD = 3;
const MEAD = 13;
const PROVISIONS = 30;
const SPICE = 31;
const FOOD_AMULET = 23;
const STAMINA_AMULET = 24;
const STRENGTH_AMULET = 25;
const HEADQUARTERS = 1;
const WOODCUTTER = 1;
const SOLDIER = 31;
const VIKING = 1;
const PLAYER = 0;
/** Enough ticks for a fetch across the small map and the walk back. */
const ERRAND_TICKS = 600;
const THREE_SIPS = 3;
const FOUR_SIPS = 4;

const fresh = (goodType: number): EquipmentSlot => ({ goodType, degreeOfUse: fx.fromInt(0) });
const opened = (goodType: number): EquipmentSlot => ({ goodType, degreeOfUse: fx.div(ONE, fx.fromInt(2)) });

/** A soldier's sim whose mead holds `sips`, and mead of that rating with `drunk` sips gone. */
function meadOfSips(sips: number): {
  readonly sim: Simulation;
  readonly sipped: (drunk: number) => EquipmentSlot;
} {
  const base = testContent();
  const content = parseContentSet({
    ...base,
    goods: base.goods.map((good) =>
      good.id === 'mead' && good.equip !== undefined
        ? { ...good, equip: { ...good.equip, uses: sips } }
        : good,
    ),
  });
  const sim = new Simulation({ seed: 1, content, map: grassMap(16, 6) });
  setNeedsEnabled(sim.world, false);
  const sipped = (drunk: number): EquipmentSlot => ({
    goodType: MEAD,
    degreeOfUse: fx.mulInt(fx.divCeil(ONE, fx.fromInt(sips)), drunk),
  });
  return { sim, sipped };
}

/** The fixture with spices that form the provisions with food as mead does. */
function spicedSim(): Simulation {
  const base = testContent();
  const spice = {
    typeId: SPICE,
    id: 'spice',
    weight: 1,
    equip: { category: 'misc', wears: true, uses: 5 },
  } as const;
  const content = parseContentSet({
    ...base,
    goods: [
      ...base.goods.map((good) =>
        good.typeId === PROVISIONS && good.equip !== undefined
          ? {
              ...good,
              equip: {
                ...good.equip,
                formedFrom: [
                  ['food_simple', 'mead'],
                  ['food_simple', 'spice'],
                ],
              },
            }
          : good,
      ),
      spice,
    ],
  });
  const sim = new Simulation({ seed: 1, content, map: grassMap(16, 6) });
  setNeedsEnabled(sim.world, false);
  return sim;
}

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

/** Every ground pile as its node and its goods. */
const piles = (sim: Simulation) =>
  [...sim.world.query(Stockpile)].map((pile) => {
    const pos = sim.world.get(pile, Position);
    return { node: nodeOfPosition(pos.x, pos.y), goods: [...sim.world.get(pile, Stockpile).amounts] };
  });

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

  it('opened mead fetched off the ground forms provisions holding its share of the sips', () => {
    const { sim, sipped } = meadOfSips(FOUR_SIPS);
    const soldier = manAt(sim, 2, 2, SOLDIER);
    carry(sim, soldier, [fresh(FOOD)]);
    setOpenedDegree(sim.world, pileAt(sim, 10, 2, MEAD, 1), MEAD, sipped(2).degreeOfUse);
    sim.enqueueSetup({ kind: 'equipGood', entity: soldier, group: 'misc', slot: 1, goodType: MEAD });

    sim.run(ERRAND_TICKS);
    expect(sim.world.get(soldier, Equipment).misc).toEqual([opened(PROVISIONS), null, null, null]);
  });

  it('a soldier with a full bag takes the other part into the place of the one he holds: mead from a store, food off the ground', () => {
    const sim = freshSim();
    const amulets = [fresh(FOOD_AMULET), fresh(STAMINA_AMULET), fresh(STRENGTH_AMULET)];
    const withFood = manAt(sim, 2, 2, SOLDIER);
    const withMead = manAt(sim, 2, 4, SOLDIER);
    carry(sim, withFood, [...amulets, fresh(FOOD)]);
    carry(sim, withMead, [...amulets, fresh(MEAD)]);
    const store = sim.world.create();
    sim.world.add(store, Position, { x: fx.fromInt(10), y: fx.fromInt(2) });
    sim.world.add(store, Building, {
      ...standingHouse(sim.content, HEADQUARTERS, VIKING),
      built: ONE,
      level: 0,
    });
    sim.world.add(store, Stockpile, { amounts: new Map([[MEAD, 1]]) });
    sim.world.add(store, Owner, { player: PLAYER });
    pileAt(sim, 10, 5, FOOD, 1);
    // The selection's window addresses an amulet's place in a full bag, the slot window the held part's.
    sim.enqueueSetup({ kind: 'equipGood', entity: withFood, group: 'misc', slot: 0, goodType: MEAD });
    sim.enqueueSetup({ kind: 'equipGood', entity: withMead, group: 'misc', slot: 3, goodType: FOOD });

    sim.run(ERRAND_TICKS);
    for (const soldier of [withFood, withMead]) {
      expect(sim.world.get(soldier, Equipment).misc).toEqual([...amulets, fresh(PROVISIONS)]);
    }
    // Nothing was swapped out: no load on a back, and the store's emptied stock is the only pile left.
    expect([...sim.world.query(Carrying)]).toEqual([]);
    expect(piles(sim).flatMap((pile) => pile.goods)).toEqual([[MEAD, 0]]);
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

  it('opened mead forms provisions holding the share of its sips left, unused mead going first, and nothing forms off a soldier', () => {
    const sim = freshSim();
    const soldier = manAt(sim, 2, 2, SOLDIER);
    const civilian = manAt(sim, 2, 4, WOODCUTTER);
    carry(sim, soldier, [fresh(FOOD), opened(MEAD), fresh(FOOD), fresh(MEAD)]);
    carry(sim, civilian, [fresh(FOOD), fresh(MEAD)]);

    formCarriedGoods(sim.world, ctxOf(sim), soldier);
    formCarriedGoods(sim.world, ctxOf(sim), civilian);
    // The fixture's mead holds two sips: the opened one has one left, so its provisions hold one portion.
    expect(sim.world.get(soldier, Equipment).misc).toEqual([
      fresh(PROVISIONS),
      opened(PROVISIONS),
      null,
      null,
    ]);
    expect(carried(sim, civilian)).toEqual([FOOD, MEAD, null, null]);

    // Three-sip mead: with two sips left (2/3) it still forms whole provisions, with one (1/3) one portion.
    const threeSip = meadOfSips(THREE_SIPS);
    const bearer = manAt(threeSip.sim, 2, 2, SOLDIER);
    carry(threeSip.sim, bearer, [fresh(FOOD), threeSip.sipped(1), fresh(FOOD), threeSip.sipped(2)]);
    formCarriedGoods(threeSip.sim.world, ctxOf(threeSip.sim), bearer);
    expect(threeSip.sim.world.get(bearer, Equipment).misc).toEqual([
      fresh(PROVISIONS),
      null,
      opened(PROVISIONS),
      null,
    ]);
  });

  it('four-sip mead forms whole provisions with three sips left or four, one portion with two or one', () => {
    const { sim, sipped } = meadOfSips(FOUR_SIPS);
    const formed = (mead: EquipmentSlot): EquipmentSlot | null | undefined => {
      const bearer = manAt(sim, 2, 2, SOLDIER);
      carry(sim, bearer, [fresh(FOOD), mead]);
      formCarriedGoods(sim.world, ctxOf(sim), bearer);
      return sim.world.get(bearer, Equipment).misc[0];
    };
    expect([0, 1, 2, 3].map((drunk) => formed(sipped(drunk)))).toEqual([
      fresh(PROVISIONS),
      fresh(PROVISIONS),
      opened(PROVISIONS),
      opened(PROVISIONS),
    ]);
  });

  it('a soldier taking another trade sets his food down and loses opened provisions, keeping his mead', () => {
    const sim = freshSim();
    const soldier = manAt(sim, 2, 2, SOLDIER);
    carry(sim, soldier, [fresh(FOOD), fresh(MEAD), opened(PROVISIONS)]);

    applyTradeChange(sim.world, ctxOf(sim), soldier, WOODCUTTER);
    expect(carried(sim, soldier)).toEqual([null, MEAD, null, null]);
    expect(piles(sim).map((pile) => pile.goods)).toEqual([[[FOOD, 1]]]);
  });

  it('unused provisions set down leave food alone at the feet', () => {
    const sim = freshSim();
    const soldier = manAt(sim, 4, 2, SOLDIER);
    carry(sim, soldier, [fresh(PROVISIONS)]);
    const pos = sim.world.get(soldier, Position);
    const feet = nodeOfPosition(pos.x, pos.y);

    applyTradeChange(sim.world, ctxOf(sim), soldier, WOODCUTTER);
    expect(carried(sim, soldier)).toEqual([null, null, null, null]);
    expect(piles(sim)).toEqual([{ node: feet, goods: [[FOOD, 1]] }]);
  });

  it('food and spices form the same provisions as food and mead, and they leave food when set down', () => {
    const sim = spicedSim();
    const soldier = manAt(sim, 4, 2, SOLDIER);
    carry(sim, soldier, [fresh(FOOD), fresh(SPICE)]);
    formCarriedGoods(sim.world, ctxOf(sim), soldier);
    expect(carried(sim, soldier)).toEqual([PROVISIONS, null, null, null]);

    applyTradeChange(sim.world, ctxOf(sim), soldier, WOODCUTTER);
    expect(piles(sim).map((pile) => pile.goods)).toEqual([[[FOOD, 1]]]);
  });

  it('provisions taken off by order leave food at the feet, part-used ones are lost', () => {
    const sim = freshSim();
    const whole = manAt(sim, 4, 2, SOLDIER);
    const halved = manAt(sim, 12, 4, SOLDIER);
    carry(sim, whole, [fresh(PROVISIONS)]);
    carry(sim, halved, [opened(PROVISIONS)]);
    pileAt(sim, 8, 2, FOOD, 1); // a store-like heap that would take food, never provisions
    for (const entity of [whole, halved]) {
      sim.enqueueSetup({ kind: 'unequipGood', entity, group: 'misc', slot: 0 });
    }

    sim.run(ERRAND_TICKS);
    expect(carried(sim, whole)).toEqual([null, null, null, null]);
    expect(carried(sim, halved)).toEqual([null, null, null, null]);
    const held = (good: number): number =>
      piles(sim).reduce((sum, pile) => sum + (new Map(pile.goods).get(good) ?? 0), 0);
    expect([held(FOOD), held(MEAD), held(PROVISIONS)]).toEqual([2, 0, 0]);
  });
});

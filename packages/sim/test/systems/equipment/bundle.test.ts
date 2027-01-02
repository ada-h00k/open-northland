import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  addPerson,
  Building,
  type CarriedUnit,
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
import { packBag, spendSip } from '../../../src/systems/equipment/index.js';
import { defaultStance } from '../../../src/systems/readviews/index.js';
import { standingHouse } from '../../fixtures/buildings.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { grassCellMap as grassMap } from '../../fixtures/terrain.js';

/**
 * A soldier's provisions: one place of his bag packing two of food, one of spices and one of mead, each used
 * up and set down by itself. Fixture goods: 3 = food_simple, 13 = mead (two sips), 30 = provisions; spices
 * (31) are added here.
 */

const FOOD = 3;
const MEAD = 13;
const POTION = 16;
const PROVISIONS = 30;
const SPICE = 31;
const FOOD_AMULET = 23;
const STAMINA_AMULET = 24;
const STRENGTH_AMULET = 25;
const HEADQUARTERS = 1;
/** The fixture's gear store, given a shelf for mead here. */
const ARMOURY = 22;
const WOODCUTTER = 1;
const SOLDIER = 31;
const VIKING = 1;
const PLAYER = 0;
/** Enough ticks for a fetch across the small map and the walk back. */
const ERRAND_TICKS = 600;

const fresh = (goodType: number): EquipmentSlot => ({ goodType, degreeOfUse: fx.fromInt(0) });
const opened = (goodType: number): EquipmentSlot => ({ goodType, degreeOfUse: fx.div(ONE, fx.fromInt(2)) });

/** Provisions holding `units`, in the bundle's order of goods. */
const provisions = (...units: CarriedUnit[]): EquipmentSlot => ({ ...fresh(PROVISIONS), holds: units });

function freshSim(): Simulation {
  const base = testContent();
  const equip = {
    category: 'misc',
    wears: true,
    uses: 5,
    mealBonusPct: { hunger: 15, fatigue: 15 },
  } as const;
  const content = parseContentSet({
    ...base,
    goods: [...base.goods, { typeId: SPICE, id: 'spice', weight: 1, equip }],
    buildings: base.buildings.map((type) =>
      type.typeId === ARMOURY
        ? { ...type, stock: [...type.stock, { goodType: MEAD, capacity: 10, input: false }] }
        : type,
    ),
  });
  const sim = new Simulation({ seed: 1, content, map: grassMap(16, 6) });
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
    expect(sim.world.get(soldier, Equipment).misc).toEqual([provisions(fresh(FOOD)), null, null, null]);
    expect(carried(sim, civilian)).toEqual([]);
  });

  /** What `goods` pack into on a soldier, or on a `man` of another trade. */
  const packed = (goods: ReadonlyArray<EquipmentSlot | null>, job = SOLDIER): (EquipmentSlot | null)[] => {
    const sim = freshSim();
    const man = manAt(sim, 2, 2, job);
    carry(sim, man, goods);
    packBag(sim.world, ctxOf(sim), man);
    return [...sim.world.get(man, Equipment).misc];
  };

  it('food, mead and spices pack into provisions on a soldier, one alone too, and stay loose on a civilian', () => {
    for (const alone of [fresh(FOOD), opened(MEAD), fresh(SPICE)])
      expect(packed([null, alone])).toEqual([null, provisions(alone), null, null]);
    expect(packed([fresh(SPICE), fresh(MEAD)])).toEqual([
      provisions(fresh(MEAD), fresh(SPICE)),
      null,
      null,
      null,
    ]);
    expect(packed([fresh(FOOD), fresh(FOOD)])[0]).toEqual(provisions(fresh(FOOD), fresh(FOOD)));
    expect(packed([fresh(SPICE), fresh(FOOD)])).toEqual([
      provisions(fresh(FOOD), fresh(SPICE)),
      null,
      null,
      null,
    ]);
    const all = [fresh(FOOD), opened(MEAD), fresh(SPICE), fresh(FOOD)];
    expect(packed(all)).toEqual([
      provisions(fresh(FOOD), fresh(FOOD), opened(MEAD), fresh(SPICE)),
      null,
      null,
      null,
    ]);
    expect(packed([fresh(FOOD), fresh(MEAD)], WOODCUTTER).slice(0, 2)).toEqual([fresh(FOOD), fresh(MEAD)]);
  });

  it('a bag holds one provisions: what it has no room for lies loose and moves in as room comes up', () => {
    const full = provisions(fresh(FOOD), fresh(FOOD), opened(MEAD), fresh(SPICE));
    const loose = [fresh(FOOD), fresh(MEAD), fresh(FOOD)];
    expect(packed([full, ...loose])).toEqual([full, ...loose]);

    const sim = freshSim();
    const soldier = manAt(sim, 2, 2, SOLDIER);
    carry(sim, soldier, [full, ...loose]);
    const spend = (goodType: number): void => spendSip(sim.world, ctxOf(sim), soldier, { slot: 0, goodType });
    spend(MEAD); // its last sip
    const misc = () => sim.world.get(soldier, Equipment).misc;
    expect(misc()).toEqual([
      provisions(fresh(FOOD), fresh(FOOD), fresh(MEAD), fresh(SPICE)),
      fresh(FOOD),
      null,
      fresh(FOOD),
    ]);
    spend(FOOD);
    expect(misc().map((slot) => slot?.goodType ?? null)).toEqual([PROVISIONS, null, null, FOOD]);
  });

  it('provisions last until the last unit in them is used up', () => {
    const sim = freshSim();
    const soldier = manAt(sim, 2, 2, SOLDIER);
    carry(sim, soldier, [provisions(fresh(FOOD), fresh(MEAD))]);
    const spend = (goodType: number): void => spendSip(sim.world, ctxOf(sim), soldier, { slot: 0, goodType });
    const held = () => sim.world.get(soldier, Equipment).misc[0];
    spend(FOOD);
    expect(held()).toEqual(provisions(fresh(MEAD)));
    spend(MEAD);
    expect(held()).toEqual(provisions(opened(MEAD)));
    spend(MEAD);
    expect(held()).toBeNull();
  });

  it('food and mead fetched into any place join what the bag holds, a full bag included', () => {
    const sim = freshSim();
    const amulets = [fresh(FOOD_AMULET), fresh(STAMINA_AMULET), fresh(STRENGTH_AMULET)];
    const withFood = manAt(sim, 2, 2, SOLDIER);
    const withProvisions = manAt(sim, 2, 4, SOLDIER);
    carry(sim, withFood, [...amulets, provisions(fresh(FOOD))]);
    carry(sim, withProvisions, [...amulets, provisions(fresh(FOOD), fresh(MEAD))]);
    const store = sim.world.create();
    sim.world.add(store, Position, { x: fx.fromInt(10), y: fx.fromInt(2) });
    sim.world.add(store, Building, {
      ...standingHouse(sim.content, HEADQUARTERS, VIKING),
      built: ONE,
      level: 0,
    });
    sim.world.add(store, Stockpile, { amounts: new Map([[MEAD, 1]]) });
    sim.world.add(store, Owner, { player: PLAYER });
    setOpenedDegree(sim.world, store, MEAD, opened(MEAD).degreeOfUse);
    pileAt(sim, 10, 5, FOOD, 1);
    // The selection's window addresses an amulet's place in a full bag, the slot window the provisions' own.
    sim.enqueueSetup({ kind: 'equipGood', entity: withFood, group: 'misc', slot: 0, goodType: MEAD });
    sim.enqueueSetup({ kind: 'equipGood', entity: withProvisions, group: 'misc', slot: 3, goodType: FOOD });

    sim.run(ERRAND_TICKS);
    expect(sim.world.get(withFood, Equipment).misc).toEqual([
      ...amulets,
      provisions(fresh(FOOD), opened(MEAD)),
    ]);
    expect(sim.world.get(withProvisions, Equipment).misc).toEqual([
      ...amulets,
      provisions(fresh(FOOD), fresh(FOOD), fresh(MEAD)),
    ]);
    // Nothing was swapped out: no load on a back, and the store's emptied stock is the only pile left.
    expect([...sim.world.query(Carrying)]).toEqual([]);
    expect(piles(sim).flatMap((pile) => pile.goods)).toEqual([[MEAD, 0]]);
  });

  it('mead ordered onto provisions with opened mead swaps that mead alone, a third food takes a free place', () => {
    const sim = freshSim();
    const soldier = manAt(sim, 2, 2, SOLDIER);
    carry(sim, soldier, [provisions(fresh(FOOD), fresh(FOOD), opened(MEAD))]);
    pileAt(sim, 10, 2, MEAD, 1);
    sim.enqueueSetup({ kind: 'equipGood', entity: soldier, group: 'misc', slot: 0, goodType: MEAD });
    sim.run(ERRAND_TICKS);
    const full = provisions(fresh(FOOD), fresh(FOOD), fresh(MEAD));
    expect(sim.world.get(soldier, Equipment).misc).toEqual([full, null, null, null]);
    expect(piles(sim).flatMap((pile) => pile.goods)).toEqual([[MEAD, 1]]); // the opened one, set down

    pileAt(sim, 10, 4, FOOD, 1);
    sim.enqueueSetup({ kind: 'equipGood', entity: soldier, group: 'misc', slot: 1, goodType: FOOD });
    sim.run(ERRAND_TICKS);
    expect(sim.world.get(soldier, Equipment).misc).toEqual([full, fresh(FOOD), null, null]);
  });

  it('a potion ordered in the stead of provisions leaves the loose food and mead to pack anew', () => {
    const sim = freshSim();
    const soldier = manAt(sim, 2, 2, SOLDIER);
    const whole = provisions(fresh(FOOD), fresh(FOOD), fresh(MEAD));
    carry(sim, soldier, [whole, fresh(FOOD), fresh(MEAD), fresh(SPICE)]);
    pileAt(sim, 10, 2, POTION, 1);
    sim.enqueueSetup({ kind: 'equipGood', entity: soldier, group: 'misc', slot: 0, goodType: POTION });
    sim.run(ERRAND_TICKS);
    const { misc } = sim.world.get(soldier, Equipment);
    expect(misc.flatMap((slot) => slot ?? [])).toEqual([
      fresh(POTION),
      provisions(fresh(FOOD), fresh(MEAD), fresh(SPICE)),
    ]);
    const ground = piles(sim).flatMap((pile) => pile.goods);
    expect(ground.toString()).toBe(
      [
        [FOOD, 2],
        [MEAD, 1],
      ].toString(),
    );
  });

  it('a soldier spawned with food and mead, or a man taking the trade with them, holds provisions; spawned ones come full', () => {
    const sim = freshSim();
    const spawnWith = (...goods: number[]) =>
      sim.enqueueSetup({
        kind: 'spawnSettler',
        jobType: SOLDIER,
        x: 2,
        y: 2,
        tribe: VIKING,
        equipment: { misc: goods.map((goodType) => ({ goodType })) },
      });
    spawnWith(MEAD, FOOD);
    spawnWith(PROVISIONS, PROVISIONS);
    sim.step();
    const bags = [...sim.world.query(Equipment)].map((e) => [...sim.world.get(e, Equipment).misc]);
    expect(bags).toEqual([
      [provisions(fresh(FOOD), fresh(MEAD)), null, null, null],
      [provisions(fresh(FOOD), fresh(FOOD), fresh(MEAD), fresh(SPICE)), null, null, null],
    ]);

    const recruit = manAt(sim, 2, 4, WOODCUTTER);
    carry(sim, recruit, [fresh(FOOD), fresh(MEAD)]);
    applyTradeChange(sim.world, ctxOf(sim), recruit, SOLDIER);
    expect(carried(sim, recruit)).toEqual([PROVISIONS, null, null, null]);
  });

  it('a soldier taking another trade sets his food down, and keeps the mead and spices he has places for', () => {
    const sim = freshSim();
    const soldier = manAt(sim, 4, 2, SOLDIER);
    const full = provisions(fresh(FOOD), fresh(FOOD), opened(MEAD), fresh(SPICE));
    carry(sim, soldier, [fresh(FOOD), fresh(MEAD), full]);
    const pos = sim.world.get(soldier, Position);
    const feet = nodeOfPosition(pos.x, pos.y);

    applyTradeChange(sim.world, ctxOf(sim), soldier, WOODCUTTER);
    expect(sim.world.get(soldier, Equipment).misc).toEqual([opened(MEAD), fresh(MEAD), fresh(SPICE), null]);
    const dropped = piles(sim);
    expect(dropped[0]?.node).toEqual(feet);
    expect(dropped.flatMap((pile) => pile.goods)).toEqual([[FOOD, 3]]);

    const crowded = manAt(sim, 8, 2, SOLDIER);
    const amulets = [fresh(FOOD_AMULET), fresh(STAMINA_AMULET), fresh(STRENGTH_AMULET)];
    carry(sim, crowded, [...amulets, provisions(fresh(MEAD), fresh(SPICE))]);
    applyTradeChange(sim.world, ctxOf(sim), crowded, WOODCUTTER);
    expect(sim.world.get(crowded, Equipment).misc).toEqual([...amulets, fresh(MEAD)]);
    expect(piles(sim).flatMap((pile) => pile.goods)).toEqual([
      [FOOD, 3],
      [SPICE, 1],
    ]);
  });

  it('a lone unit of provisions goes back to a store, taken off or swapped out', () => {
    const sim = freshSim();
    const stripped = manAt(sim, 4, 2, SOLDIER);
    const swapped = manAt(sim, 4, 4, SOLDIER);
    for (const e of [stripped, swapped]) carry(sim, e, [provisions(opened(MEAD))]);
    const store = sim.world.create();
    sim.world.add(store, Position, { x: fx.fromInt(10), y: fx.fromInt(2) });
    sim.world.add(store, Building, {
      ...standingHouse(sim.content, ARMOURY, VIKING),
      built: ONE,
      level: 0,
    });
    sim.world.add(store, Stockpile, { amounts: new Map([[POTION, 1]]) });
    sim.world.add(store, Owner, { player: PLAYER });
    sim.enqueueSetup({ kind: 'unequipGood', entity: stripped, group: 'misc', slot: 0 });
    sim.enqueueSetup({ kind: 'equipGood', entity: swapped, group: 'misc', slot: 0, goodType: POTION });

    sim.run(ERRAND_TICKS);
    expect(carried(sim, stripped)).toEqual([null, null, null, null]);
    expect(carried(sim, swapped)).toEqual([POTION, null, null, null]);
    expect(sim.world.get(store, Stockpile).amounts.get(MEAD)).toBe(1); // the two half mugs joined there
    expect(piles(sim)).toHaveLength(1);
  });

  it('provisions taken off by order leave every unit at the feet', () => {
    const sim = freshSim();
    const soldier = manAt(sim, 4, 2, SOLDIER);
    carry(sim, soldier, [provisions(fresh(FOOD), fresh(FOOD), fresh(MEAD))]);
    sim.enqueueSetup({ kind: 'unequipGood', entity: soldier, group: 'misc', slot: 0 });

    sim.run(ERRAND_TICKS);
    expect(carried(sim, soldier)).toEqual([null, null, null, null]);
    expect(
      piles(sim)
        .flatMap((pile) => pile.goods)
        .sort(([a], [b]) => a - b),
    ).toEqual([
      [FOOD, 2],
      [MEAD, 1],
    ]);
  });
});

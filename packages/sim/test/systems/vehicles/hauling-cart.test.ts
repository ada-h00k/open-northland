import { type ContentSet, MISSION_BEHAVIOUR, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Ablaze,
  Building,
  Carrying,
  ChildOrder,
  CurrentAtomic,
  Female,
  HaulingCart,
  type HaulingLift,
  JobAssignment,
  Marriage,
  MoveGoal,
  openedDegreeAt,
  PickupClaim,
  Position,
  Residence,
  Resting,
  Rider,
  Settler,
  Stockpile,
  setMissionBehaviour,
  setOpenedDegree,
  Vehicle,
  VehicleStock,
} from '../../../src/components/index.js';
import { contentIndex } from '../../../src/core/content-index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { checkInvariants } from '../../../src/harness/invariants.js';
import { fx, nodeOfPosition, playerCommand, Simulation } from '../../../src/index.js';
import { hexDistance } from '../../../src/nav/halfcell.js';
import { setAblaze } from '../../../src/systems/conflict/effects/ablaze.js';
import { vehicleBlockedCells } from '../../../src/systems/footprint/index.js';
import { NEED_CRITICAL_THRESHOLD, NEED_DRIVE_THRESHOLD } from '../../../src/systems/index.js';
import { reap } from '../../../src/systems/lifecycle/death.js';
import { PAIR_UNITS } from '../../../src/systems/progression/index.js';
import { atomicDuration } from '../../../src/systems/readviews/animations.js';
import { settlerIdentity } from '../../../src/systems/readviews/index.js';
import { MEAL_UNITS } from '../../../src/systems/settlers/atomics/effects/goods/index.js';
import { PICKUP_ATOMIC_ID, PILEUP_ATOMIC_ID } from '../../../src/systems/settlers/atomics/start.js';
import { noteUnreachableGoal } from '../../../src/systems/settlers/unreachable-goals.js';
import { stockCapacity } from '../../../src/systems/stores/index.js';
import { cartLiftTicks } from '../../../src/systems/vehicles/drag.js';
import {
  cartWorkNode,
  haulingCartGoods,
  haulingCartUnits,
  parkHaulingCart,
  releasesHaulingCart,
  unloadHaulingCart,
} from '../../../src/systems/vehicles/hauling-cart.js';
import { createVehicle, removeVehicle } from '../../../src/systems/vehicles/index.js';
import { placing } from '../../fixtures/buildings.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { practisedLifter } from '../../fixtures/pair-lift.js';
import { needsOf, personFields, setNeeds, WOMAN_FIELDS } from '../../fixtures/settler.js';
import { grassNodeMap } from '../../fixtures/terrain.js';
import { utilityContent, WAREHOUSE, WATER, WELL } from '../economy/production/utility-content.js';

/**
 * A posted carrier's hauling cart (`HaulingCart`, a named addition): the attach order hands a cart to a
 * carrier posted at a store or workshop instead of seating it, the carrier takes the cart at its door and
 * keeps its post, its lifts grow to the cart's free hold, and the detach, the post's end and death set the
 * cart down beside it with the load in its hold. An unposted carrier still crews a cart as before.
 */

const VIKING = 1;
const P0 = 0;
const HANDCART = 1;
const SHIP_SMALL = 3;
const CARRIER = 24;
const CARPENTER = 2;
/** The fixture's second carrier id, the one its workshops post. */
const WORKSHOP_CARRIER = 36;
const HEADQUARTERS = 1;
const TWIN_MILL = 8;
const WOOD = 1;
const PLANK = 2;
/** A good the fixture carts list no hold line for. */
const STONE = 4;
const WHEAT = 6;
const WAREHOUSE_TYPE = 7;
/** The fixture's two-product workshop: wood into planks and wheat into food, ten units an input slot. */
const BAKEHOUSE = 20;
const BAKEHOUSE_INPUT_CAPACITY = 10;
/** Past the walk of its baker to the door and the start of a batch. */
const BAKER_AT_WORK_TICKS = 60;
/** The planks its shelf holds; {@link wheatCartContent} gives food twice the room. */
const BAKEHOUSE_SHELF = 20;
/** The fixture's edible good, which a hungry settler eats out of its own hands first. */
const FOOD = 3;
const MAP_NODES = 120;
const HQ_AT = { hx: 30, hy: 20 };
const CART_AT = { hx: 20, hy: 20 };
const PORTER_AT = { hx: 22, hy: 20 };
/** A ground pile holds at most five units, so a pile this size is one cart lift and five lifts by hand. */
const PILE_UNITS = 5;
const PILE_AT = { hx: 24, hy: 26 };
/** A store well outside the pickup area of a flag at the pile. */
const GRANARY_AT = { hx: 80, hy: 30 };
/** On the grass map a ship spawns unmoored wherever it is put; only the load order's gate is asked. */
const SHIP_AT = { hx: 40, hy: 40 };
/** Headroom over a porter's walk to its cart two nodes off and a round trip to the pile and back. */
const TAKE_TICKS = 60;
const TRIP_TICKS = 800;
/** The twin mill's wood slot takes ten units. */
const MILL_WOOD_CAPACITY = 10;
/** The wood one cycle of the mill takes. */
const MILL_WOOD_FOR_A_CYCLE = 1;
/** The mill slot part filled, so the fetch has a shortfall smaller than the source's stock. */
const MILL_STOCKED_WOOD = 8;
const HQ_WOOD_FOR_MILL = 14;
/** The wood the headquarters these trips draw on is placed holding. */
const HQ_INITIAL_WOOD = 10;

const HQ_WOOD_CAPACITY = 150;
/** Finished planks waiting on the mill's shelf for its carrier. */
const MILL_PLANKS = 4;
/** The fixture handcart's `stockslots`: all a porter lifts with the cart, its hands carrying nothing. */
const HANDCART_SLOTS = 15;
/** A second pile four nodes from the first and one far off it, both inside the porter's collect radius
 *  around the headquarters. */
const NEAR_PILE_AT = { hx: 28, hy: 26 };
const FAR_PILE_AT = { hx: 46, hy: 34 };
/** A one-unit well beside the store; a cart lift there waits out a refill a game second per unit. */
const WELL_AT = { hx: 24, hy: 30 };
const WELL_TRIP_TICKS = 4_000;
/** Headroom over an ordered sleep: the walk off, the sleep clip and the walk back to the cart. */
const BREAK_TICKS = 3_000;

function sim(seed = 5, needs = false, content = testContent()): Simulation {
  const s = new Simulation({ seed, content, map: grassNodeMap(MAP_NODES, MAP_NODES) });
  if (!needs) s.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  return s;
}

/** The utility fixture's one-unit well, with water among the carts' cargo as in the real data. */
function wellContent(): ContentSet {
  const base = utilityContent();
  return parseContentSet({
    ...base,
    vehicles: base.vehicles.map((v) => ({ ...v, cargoGoods: [...v.cargoGoods, WATER] })),
  });
}

function spawnCart(s: Simulation, at = CART_AT): Entity {
  const e = createVehicle(s.world, ctxOf(s), {
    vehicleType: HANDCART,
    x: at.hx,
    y: at.hy,
    tribe: VIKING,
    owner: P0,
  });
  if (e === null) throw new Error('handcart not in the fixture');
  return e;
}

function spawnCarrier(s: Simulation, at = PORTER_AT, jobType = CARRIER): Entity {
  s.enqueueSetup({ kind: 'spawnSettler', jobType, x: at.hx, y: at.hy, tribe: VIKING, owner: P0 });
  s.step();
  let last: Entity | undefined;
  for (const e of s.world.query(Settler)) last = e;
  if (last === undefined) throw new Error('settler missing');
  return last;
}

function placeHouse(s: Simulation, at: { hx: number; hy: number }, buildingType = HEADQUARTERS): Entity {
  s.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(s.content, buildingType, VIKING),
    x: at.hx,
    y: at.hy,
    owner: P0,
    force: true,
    ...(buildingType === HEADQUARTERS ? { initialGoods: [{ good: WOOD, amount: HQ_INITIAL_WOOD }] } : {}),
  });
  s.step();
  const houses = [...s.world.query(Building)];
  const house = houses[houses.length - 1];
  if (house === undefined) throw new Error('house missing');
  return house;
}

/** A carrier posted to `workplace` beside a cart, the attach order already given. */
function postedPorterWithCart(
  s: Simulation,
  workplace: Entity,
  jobType = CARRIER,
): { porter: Entity; cart: Entity } {
  const cart = spawnCart(s);
  const porter = spawnCarrier(s, PORTER_AT, jobType);
  s.world.add(porter, JobAssignment, { workplace });
  s.enqueue(playerCommand(P0, { kind: 'attachToVehicle', entity: porter, vehicle: cart }));
  s.step();
  return { porter, cart };
}

function dropPile(s: Simulation, good: number, at: { hx: number; hy: number }, amount: number): void {
  s.enqueueSetup({ kind: 'dropGood', good, x: at.hx, y: at.hy, amount });
  s.step();
}

function nodeOf(s: Simulation, e: Entity): { hx: number; hy: number } {
  const p = s.world.get(e, Position);
  return nodeOfPosition(p.x, p.y);
}

/** Step until `done` holds or `ticks` pass; the tick count it took, or -1. */
function runUntil(s: Simulation, ticks: number, done: () => boolean): number {
  for (let i = 0; i < ticks; i++) {
    if (done()) return i;
    s.step();
  }
  return done() ? ticks : -1;
}

function stockOf(s: Simulation, store: Entity, good: number): number {
  return s.world.get(store, Stockpile).amounts.get(good) ?? 0;
}

describe('taking a hauling cart', () => {
  it('hands a free cart to a posted carrier, which keeps its post and takes the cart at its door', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter, cart } = postedPorterWithCart(s, hq);
    expect(s.world.get(porter, HaulingCart)).toEqual({
      vehicle: cart,
      taken: false,
      parked: false,
      lift: null,
    });
    expect(s.world.has(porter, Rider)).toBe(false);
    expect(s.world.get(porter, JobAssignment).workplace).toBe(hq);
    expect(s.world.get(cart, Vehicle).hauler).toBe(porter);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    expect(s.world.has(cart, Position)).toBe(false);
    expect(s.world.has(porter, Position)).toBe(true);
    expect(s.world.get(cart, Vehicle).passengers.every((seat) => seat === null)).toBe(true);
  });

  it('puts out the fire on a cart its carrier takes up', () => {
    const s = sim();
    const { porter, cart } = postedPorterWithCart(s, placeHouse(s, HQ_AT));
    setAblaze(s.world, cart, { size: 'small', hitpoints: TAKE_TICKS, seconds: TAKE_TICKS }, null, null);
    s.step();
    expect(s.world.has(cart, Ablaze)).toBe(true);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    expect(s.world.has(cart, Ablaze)).toBe(false);
  });

  it('lights a free cart for a posted carrier and refuses one another carrier pulls or crews', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter, cart } = postedPorterWithCart(s, hq);
    const other = spawnCarrier(s, { hx: 26, hy: 22 });
    s.world.add(other, JobAssignment, { workplace: hq });
    expect(s.canAttachToVehicle(porter, cart)).toBe(true);
    expect(s.canAttachToVehicle(other, cart)).toBe(false);
    s.enqueue(playerCommand(P0, { kind: 'attachToVehicle', entity: other, vehicle: cart }));
    s.step();
    expect(s.world.has(other, Rider)).toBe(false);
    expect(s.world.has(other, HaulingCart)).toBe(false);
    const crewed = spawnCart(s, { hx: 20, hy: 26 });
    const crew = spawnCarrier(s, { hx: 20, hy: 28 });
    s.enqueue(playerCommand(P0, { kind: 'attachToVehicle', entity: crew, vehicle: crewed }));
    s.step();
    expect(s.canAttachToVehicle(other, crewed)).toBe(false);
  });
});

describe('hauling with the cart', () => {
  it('lifts a whole pile in one trip and delivers it to the store', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    dropPile(s, WOOD, PILE_AT, PILE_UNITS);
    expect(runUntil(s, TRIP_TICKS, () => s.world.has(porter, Carrying))).toBeGreaterThan(0);
    expect(s.world.get(porter, Carrying)).toEqual({ goodType: WOOD, amount: PILE_UNITS });
    expect(
      runUntil(s, TRIP_TICKS, () => stockOf(s, hq, WOOD) === HQ_INITIAL_WOOD + PILE_UNITS),
    ).toBeGreaterThan(0);
    expect(s.world.has(porter, Carrying)).toBe(false);
  });

  it('lifts a practised pair of one good by hand, a unit a bend', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const porter = spawnCarrier(s);
    practisedLifter(s, porter);
    s.world.add(porter, JobAssignment, { workplace: hq });
    dropPile(s, WOOD, PILE_AT, PILE_UNITS);
    expect(runUntil(s, TRIP_TICKS, () => s.world.has(porter, Carrying))).toBeGreaterThan(0);
    // The clip plays again for the second unit, still claimed on the heap.
    const rest = PAIR_UNITS - 1;
    expect(s.world.get(porter, Carrying)).toEqual({ goodType: WOOD, amount: 1 });
    expect(s.world.get(porter, CurrentAtomic).effect).toMatchObject({ kind: 'pickup', amount: rest });
    expect(s.world.get(porter, PickupClaim).amount).toBe(rest);
    expect(
      runUntil(s, TRIP_TICKS, () => s.world.get(porter, Carrying).amount === PAIR_UNITS),
    ).toBeGreaterThan(0);
    expect(s.world.has(porter, PickupClaim)).toBe(false);
  });

  it('brings a workshop input up to its slot in one trip and lifts no more than the shortfall', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const mill = placeHouse(s, { hx: 20, hy: 30 }, TWIN_MILL);
    s.world.mut(hq, Stockpile).amounts.set(WOOD, HQ_WOOD_FOR_MILL);
    s.world.mut(mill, Stockpile).amounts.set(WOOD, MILL_STOCKED_WOOD);
    const { porter } = postedPorterWithCart(s, mill, WORKSHOP_CARRIER);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    // The lift carries the units out to the standing cart one by one; the take puts them in hand.
    const loaded = (): boolean => s.world.has(porter, Carrying) && s.world.get(porter, HaulingCart).taken;
    expect(runUntil(s, TRIP_TICKS, loaded)).toBeGreaterThan(0);
    const shortfall = MILL_WOOD_CAPACITY - MILL_STOCKED_WOOD;
    expect(s.world.get(porter, Carrying)).toEqual({ goodType: WOOD, amount: shortfall });
    expect(stockOf(s, hq, WOOD)).toBe(HQ_WOOD_FOR_MILL - shortfall);
  });
});

describe('setting the cart down', () => {
  it('a park keeps the cells standing vehicles cover true', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    const ctx = ctxOf(s);
    if (ctx.terrain === undefined) throw new Error('mapless sim');
    vehicleBlockedCells(s.world, ctx, ctx.terrain);

    parkHaulingCart(s.world, ctx, porter);

    expect(checkInvariants(s.world, s.content)).toEqual([]);
  });

  it('detach stands the cart beside the carrier with its load in the hold', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter, cart } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    dropPile(s, WOOD, PILE_AT, PILE_UNITS);
    expect(runUntil(s, TRIP_TICKS, () => s.world.has(porter, Carrying))).toBeGreaterThan(0);
    s.enqueue(playerCommand(P0, { kind: 'detachFromVehicle', entity: porter }));
    s.step();
    expect(s.world.has(porter, HaulingCart)).toBe(false);
    expect(s.world.get(cart, Vehicle).hauler).toBeNull();
    expect(s.world.get(porter, JobAssignment).workplace).toBe(hq);
    const at = nodeOf(s, cart);
    const porterAt = nodeOf(s, porter);
    expect(Math.abs(at.hx - porterAt.hx) + Math.abs(at.hy - porterAt.hy)).toBeLessThanOrEqual(2);
    expect(s.world.get(cart, VehicleStock).lines.get(WOOD)).toEqual({
      current: PILE_UNITS,
      wanted: PILE_UNITS,
      reserved: PILE_UNITS,
    });
    expect(s.world.has(porter, Carrying)).toBe(false);
    // Back to one unit a trip, and the cart is free to be taken again.
    expect(s.canAttachToVehicle(porter, cart)).toBe(true);
  });

  it('gives up a parked cart a walk failed to reach, then hauls by hand', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter, cart } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    const ctx = ctxOf(s);
    if (ctx.terrain === undefined) throw new Error('mapless sim');
    parkHaulingCart(s.world, ctx, porter);
    const parkedAt = nodeOf(s, cart);
    const door = cartWorkNode(s.world, ctx, ctx.terrain, cart);
    if (door === null) throw new Error('cart stand missing');
    noteUnreachableGoal(s.world, ctx, porter, door);
    s.enqueue(
      playerCommand(P0, { kind: 'moveUnit', entity: porter, x: NEAR_PILE_AT.hx, y: NEAR_PILE_AT.hy }),
    );
    s.step();
    expect(runUntil(s, TRIP_TICKS, () => !s.world.has(porter, MoveGoal))).toBeGreaterThan(0);
    dropPile(s, WOOD, PILE_AT, PILE_UNITS);

    expect(runUntil(s, TRIP_TICKS, () => stockOf(s, hq, WOOD) > HQ_INITIAL_WOOD)).toBeGreaterThan(0);
    expect(stockOf(s, hq, WOOD)).toBe(HQ_INITIAL_WOOD + 1);
    expect(s.world.has(porter, HaulingCart)).toBe(false);
    expect(s.world.get(cart, Vehicle).hauler).toBeNull();
    expect(nodeOf(s, cart)).toEqual(parkedAt);
  });

  it('the end of the post sets the cart down', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter, cart } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    s.enqueue(playerCommand(P0, { kind: 'unassignWorker', entity: porter }));
    s.step();
    expect(s.world.has(porter, HaulingCart)).toBe(false);
    expect(s.world.has(cart, Position)).toBe(true);
    expect(s.world.get(cart, Vehicle).hauler).toBeNull();
  });

  it('comes out of a forbidden zone with the carrier it is painted over', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter, cart } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    parkHaulingCart(s.world, ctxOf(s), porter);
    const at = nodeOf(s, porter);
    const stroke = { kind: 'paintForbiddenZone', player: P0, stamps: [{ x: at.hx, y: at.hy }] } as const;
    s.enqueue(playerCommand(P0, { ...stroke, radius: 6, shape: 'circle', closed: true }));
    s.step();
    const closed = (node: { hx: number; hy: number }): boolean => hexDistance(node, at) <= 4;
    expect(runUntil(s, TRIP_TICKS, () => !closed(nodeOf(s, porter)))).toBeGreaterThan(0);
    expect(s.world.get(porter, HaulingCart)).toMatchObject({ vehicle: cart, taken: true });
  });
});

describe('the cart leaving on its own', () => {
  it('a cart removed by script frees its carrier, the load staying in hand', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter, cart } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    dropPile(s, WOOD, PILE_AT, PILE_UNITS);
    expect(runUntil(s, TRIP_TICKS, () => s.world.has(porter, Carrying))).toBeGreaterThan(0);
    removeVehicle(s.world, ctxOf(s), cart, 'script');
    expect(s.world.isAlive(cart)).toBe(false);
    expect(s.world.has(porter, HaulingCart)).toBe(false);
    expect(s.world.get(porter, Carrying)).toEqual({ goodType: WOOD, amount: PILE_UNITS });
    expect(checkInvariants(s.world, s.content)).toEqual([]);
  });

  it('a ship takes no cart a carrier pulls or walks to', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { cart } = postedPorterWithCart(s, hq);
    const ship = createVehicle(s.world, ctxOf(s), {
      vehicleType: SHIP_SMALL,
      x: SHIP_AT.hx,
      y: SHIP_AT.hy,
      tribe: VIKING,
      owner: P0,
    });
    if (ship === null) throw new Error('ship not in the fixture');
    s.enqueue(playerCommand(P0, { kind: 'loadIntoVehicle', vehicle: cart, carrier: ship }));
    s.step();
    expect(s.world.get(cart, Vehicle).carrier).toBeNull();
    expect(s.world.get(cart, Vehicle).task).toBe('none');
  });

  it('death with a load in hand stows the load in the cart, so nothing is lost', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter, cart } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    dropPile(s, WOOD, PILE_AT, PILE_UNITS);
    expect(runUntil(s, TRIP_TICKS, () => s.world.has(porter, Carrying))).toBeGreaterThan(0);
    reap(s.world, ctxOf(s), porter);
    expect(s.world.get(cart, VehicleStock).lines.get(WOOD)?.current).toBe(PILE_UNITS);
    expect(checkInvariants(s.world, s.content)).toEqual([]);
  });

  it('a carrier a script bars from work mid-lift frees its cart', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter, cart } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    dropPile(s, WOOD, PILE_AT, PILE_UNITS);
    expect(runUntil(s, TRIP_TICKS, () => s.world.get(porter, HaulingCart).lift !== null)).toBeGreaterThan(0);
    setMissionBehaviour(s.world, porter, MISSION_BEHAVIOUR.DOES_NOT_WORK, true);
    expect(runUntil(s, TAKE_TICKS, () => !s.world.has(porter, HaulingCart))).toBeGreaterThan(0);
    expect(s.world.get(cart, Vehicle).hauler).toBeNull();
    expect(checkInvariants(s.world, s.content)).toEqual([]);
  });

  it('the errand orders set the cart down, the others keep it', () => {
    const e = 1 as Entity;
    expect(releasesHaulingCart({ kind: 'explore', entity: e })).toBe(true);
    expect(releasesHaulingCart({ kind: 'moveUnit', entity: e, x: 0, y: 0 })).toBe(false);
    expect(releasesHaulingCart({ kind: 'orderNeed', entity: e, need: 'hunger' })).toBe(false);
  });
});

describe('the cart as a work tool', () => {
  it.each([
    ['a unit', 1, false],
    ['a practised pair', PAIR_UNITS, true],
  ])(
    'lifts a pile into the cart beside it, and carries %s a lift from the cart through the store door',
    (_, hands, practised) => {
      const s = sim();
      const hq = placeHouse(s, HQ_AT);
      const { porter, cart } = postedPorterWithCart(s, hq);
      if (practised) practisedLifter(s, porter);
      expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
      dropPile(s, WOOD, PILE_AT, PILE_UNITS);
      const identity = settlerIdentity(s.world, s.content, porter);
      const cartType = contentIndex(s.content).vehicles.get(s.world.get(cart, Vehicle).vehicleType);
      if (cartType === undefined) throw new Error('cart type not in the fixture');
      const clip = (atomicId: number): number => atomicDuration(s.content, identity, atomicId);
      const atCart = (atomicId: number): number => cartLiftTicks(s.content, cartType, clip(atomicId));
      const clips = { haulLoad: 0, haulUnload: 0, cartFetch: 0 };
      let last: object | undefined;
      let haltedInHand = false;
      const count = () => {
        const atomic = s.world.tryGet(porter, CurrentAtomic);
        if (atomic === undefined || atomic === last) return;
        last = atomic;
        const kind = atomic.effect.kind;
        // Come to the store, it halts with the cart still in hand before it lets go of it.
        if (kind === 'cartHalt') haltedInHand ||= s.world.get(porter, HaulingCart).taken;
        if (kind !== 'haulLoad' && kind !== 'haulUnload' && kind !== 'cartFetch') return;
        clips[kind] += 1;
        // Beside the pile and at the cart a lift lasts what the cart's kind sets; inside the store, its clip.
        if (kind === 'haulLoad') expect(atomic.duration).toBe(atCart(PICKUP_ATOMIC_ID));
        if (kind === 'cartFetch') expect(atomic.duration).toBe(atCart(PICKUP_ATOMIC_ID));
        if (kind === 'cartFetch') {
          // It lifts from beside the handcart, which it stood beside the store's door, not on it.
          expect(hexDistance(nodeOf(s, porter), nodeOf(s, cart))).toBe(1);
          expect(hexDistance(nodeOf(s, cart), HQ_AT)).toBeGreaterThan(0);
        }
        if (kind === 'haulUnload') {
          expect(atomic.duration).toBe(clip(PILEUP_ATOMIC_ID));
          const held = s.world.get(porter, Carrying);
          expect(held.goodType).toBe(WOOD);
          expect(held.amount).toBeLessThanOrEqual(hands);
        }
        // The cart stands through the lift, the carrier on foot, the heap's rest claimed.
        if (kind === 'haulLoad') expect(s.world.has(porter, PickupClaim)).toBe(true);
        expect(s.world.get(porter, HaulingCart).taken).toBe(false);
        expect(s.world.get(porter, HaulingCart).lift).not.toBeNull();
        expect(s.world.has(cart, Position)).toBe(true);
      };
      for (let i = 0; i < 3 * TRIP_TICKS && stockOf(s, hq, WOOD) < HQ_INITIAL_WOOD + PILE_UNITS; i++) {
        s.step();
        count();
      }
      expect(stockOf(s, hq, WOOD)).toBe(HQ_INITIAL_WOOD + PILE_UNITS);
      // The carrier lets go of the cart at its stand and fetches every unit there for the door.
      const lifts = Math.ceil(PILE_UNITS / hands);
      expect(clips).toEqual({ haulLoad: lifts, haulUnload: lifts, cartFetch: lifts });
      expect(haltedInHand).toBe(true);
      expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
      expect(checkInvariants(s.world, s.content)).toEqual([]);
    },
  );

  it("sweeps the store porter's area in one round, different goods in the one cart", () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    dropPile(s, WOOD, PILE_AT, PILE_UNITS);
    dropPile(s, FOOD, NEAR_PILE_AT, PILE_UNITS);
    dropPile(s, WOOD, FAR_PILE_AT, PILE_UNITS);
    const aboard = (): number =>
      haulingCartUnits(s.world, porter, WOOD) + haulingCartUnits(s.world, porter, FOOD);
    expect(runUntil(s, 2 * TRIP_TICKS, () => aboard() === 3 * PILE_UNITS)).toBeGreaterThan(0);
    expect(stockOf(s, hq, WOOD)).toBe(HQ_INITIAL_WOOD);
    expect(
      runUntil(
        s,
        2 * TRIP_TICKS,
        () =>
          stockOf(s, hq, WOOD) === HQ_INITIAL_WOOD + 2 * PILE_UNITS && stockOf(s, hq, FOOD) === PILE_UNITS,
      ),
    ).toBeGreaterThan(0);
    expect(haulingCartGoods(s.world, porter)).toEqual([]);
  });

  it('brings part-used units home in its hands beside a loaded cart, joined on the shelf', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    const NEARLY_WHOLE = fx.div(fx.fromInt(1), fx.fromInt(4));
    dropPile(s, WOOD, PILE_AT, PILE_UNITS);
    dropPile(s, FOOD, NEAR_PILE_AT, PILE_UNITS);
    dropPile(s, WOOD, FAR_PILE_AT, PILE_UNITS);
    for (const pile of [...s.world.query(Stockpile)]) {
      if (pile !== hq && stockOf(s, pile, WOOD) > 0) setOpenedDegree(s.world, pile, WOOD, NEARLY_WHOLE);
    }
    const home = (): boolean =>
      stockOf(s, hq, WOOD) === HQ_INITIAL_WOOD + 2 * PILE_UNITS && stockOf(s, hq, FOOD) === PILE_UNITS;
    expect(runUntil(s, 6 * TRIP_TICKS, home)).toBeGreaterThan(0);
    expect(openedDegreeAt(s.world, hq, WOOD)).toBe(2 * NEARLY_WHOLE);
    expect(haulingCartGoods(s.world, porter)).toEqual([]);
    expect(checkInvariants(s.world, s.content)).toEqual([]);
  });

  it('lifts the part-used unit left of a heap before it takes the cart up', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    dropPile(s, WOOD, PILE_AT, 2);
    const pile = [...s.world.query(Stockpile)].find((e) => e !== hq && stockOf(s, e, WOOD) > 0);
    if (pile === undefined) throw new Error('setup: a pile');
    setOpenedDegree(s.world, pile, WOOD, fx.div(fx.fromInt(1), fx.fromInt(4)));
    expect(runUntil(s, TRIP_TICKS, () => haulingCartUnits(s.world, porter, WOOD) === 1)).toBeGreaterThan(0);
    let takenUp = false;
    const inHand = (): boolean => {
      takenUp ||= s.world.get(porter, HaulingCart).taken;
      return s.world.tryGet(porter, Carrying)?.degreeOfUse !== undefined;
    };
    expect(runUntil(s, TRIP_TICKS, inHand)).toBeGreaterThan(0);
    expect(takenUp).toBe(false);
  });

  it('delivers a good the hold has no line for out of its hands', () => {
    const s = sim();
    const store = placeHouse(s, HQ_AT, WAREHOUSE_TYPE);
    const { porter } = postedPorterWithCart(s, store);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    dropPile(s, STONE, PILE_AT, PILE_UNITS);
    expect(runUntil(s, 2 * TRIP_TICKS, () => stockOf(s, store, STONE) === PILE_UNITS)).toBeGreaterThan(0);
  });

  it('hands up a good a store takes when the one in hand has nowhere to go', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter, cart } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    s.world.mut(hq, Stockpile).amounts.set(WOOD, HQ_WOOD_CAPACITY);
    s.world.add(porter, Carrying, { goodType: WOOD, amount: 2 });
    s.world.mut(cart, VehicleStock).lines.set(FOOD, { current: 3, wanted: 3, reserved: 3 });
    expect(runUntil(s, TRIP_TICKS, () => stockOf(s, hq, FOOD) === 3)).toBeGreaterThan(0);
    expect(haulingCartUnits(s.world, porter, WOOD)).toBe(2);
  });
});

describe("a workshop carrier's cart round", () => {
  /** The fixture with wheat among the carts' cargo, so both of the bakehouse's inputs ride in a hold, and a
   *  food shelf there twice as long as the planks'. */
  function wheatCartContent(): ContentSet {
    const base = testContent();
    return parseContentSet({
      ...base,
      vehicles: base.vehicles.map((v) => ({ ...v, cargoGoods: [...v.cargoGoods, WHEAT] })),
      buildings: base.buildings.map((b) =>
        b.typeId !== BAKEHOUSE
          ? b
          : {
              ...b,
              stock: b.stock.map((line) =>
                line.goodType === FOOD ? { ...line, capacity: 2 * BAKEHOUSE_SHELF } : line,
              ),
            },
      ),
    });
  }

  function millScene(millWood: number): { s: Simulation; hq: Entity; mill: Entity; porter: Entity } {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const mill = placeHouse(s, { hx: 20, hy: 30 }, TWIN_MILL);
    s.world.mut(hq, Stockpile).amounts.set(WOOD, HQ_WOOD_FOR_MILL);
    s.world.mut(mill, Stockpile).amounts.set(WOOD, millWood);
    const { porter } = postedPorterWithCart(s, mill, WORKSHOP_CARRIER);
    return { s, hq, mill, porter };
  }

  it('goes on to a second source when the nearest held less than the shortfall', () => {
    const { s, mill, porter } = millScene(MILL_WOOD_FOR_A_CYCLE);
    dropPile(s, WOOD, { hx: 22, hy: 34 }, 1);
    const shortfall = MILL_WOOD_CAPACITY - MILL_WOOD_FOR_A_CYCLE;
    expect(
      runUntil(s, 2 * TRIP_TICKS, () => haulingCartUnits(s.world, porter, WOOD) === shortfall),
    ).toBeGreaterThan(0);
    expect(stockOf(s, mill, WOOD)).toBe(MILL_WOOD_FOR_A_CYCLE);
    expect(runUntil(s, TRIP_TICKS, () => stockOf(s, mill, WOOD) === MILL_WOOD_CAPACITY)).toBeGreaterThan(0);
  });

  it('leaves the part-used unit of a heap lying and goes on supplying, with no storehouse to take it', () => {
    const s = sim();
    const mill = placeHouse(s, { hx: 20, hy: 30 }, TWIN_MILL);
    s.world.mut(mill, Stockpile).amounts.set(WOOD, 0);
    const { porter } = postedPorterWithCart(s, mill, WORKSHOP_CARRIER);
    const HALF_USED = fx.div(fx.fromInt(1), fx.fromInt(2));
    dropPile(s, WOOD, PILE_AT, 2);
    const pile = [...s.world.query(Stockpile)].find((e) => e !== mill && stockOf(s, e, WOOD) > 0);
    if (pile === undefined) throw new Error('setup: a pile');
    setOpenedDegree(s.world, pile, WOOD, HALF_USED);
    expect(runUntil(s, 2 * TRIP_TICKS, () => stockOf(s, mill, WOOD) === 1)).toBeGreaterThan(0);
    dropPile(s, WOOD, NEAR_PILE_AT, PILE_UNITS);
    expect(runUntil(s, 2 * TRIP_TICKS, () => stockOf(s, mill, WOOD) === 1 + PILE_UNITS)).toBeGreaterThan(0);
    expect(openedDegreeAt(s.world, pile, WOOD)).toBe(HALF_USED);
    expect(s.world.has(porter, Carrying)).toBe(false);
  });

  it('brings two inputs in one trip and sets both on the shelf beside the standing cart', () => {
    const s = new Simulation({
      seed: 5,
      content: wheatCartContent(),
      map: grassNodeMap(MAP_NODES, MAP_NODES),
    });
    s.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
    placeHouse(s, HQ_AT);
    const granary = placeHouse(s, { hx: 40, hy: 30 }, WAREHOUSE_TYPE);
    s.world.mut(granary, Stockpile).amounts.set(WHEAT, 2 * BAKEHOUSE_INPUT_CAPACITY);
    const bakehouse = placeHouse(s, { hx: 20, hy: 30 }, BAKEHOUSE);
    const { porter } = postedPorterWithCart(s, bakehouse, WORKSHOP_CARRIER);
    const full = (holder: (good: number) => number): boolean =>
      holder(WOOD) === BAKEHOUSE_INPUT_CAPACITY && holder(WHEAT) === BAKEHOUSE_INPUT_CAPACITY;
    // The handcart's fifteen slots hold the first input whole and half the second.
    let stowsHoldingClaim = 0;
    expect(
      runUntil(s, 2 * TRIP_TICKS, () => {
        const stowing = s.world.tryGet(porter, CurrentAtomic)?.effect.kind === 'cartStow';
        if (stowing && s.world.has(porter, PickupClaim)) stowsHoldingClaim += 1;
        return (
          haulingCartUnits(s.world, porter, WOOD) + haulingCartUnits(s.world, porter, WHEAT) ===
          HANDCART_SLOTS
        );
      }),
    ).toBeGreaterThan(0);
    // The shelf's rest stays claimed while a unit is carried out to the cart, so nobody lifts it meanwhile.
    expect(stowsHoldingClaim).toBeGreaterThan(0);
    expect(stockOf(s, bakehouse, WOOD) + stockOf(s, bakehouse, WHEAT)).toBe(0);
    let takenBetween = false;
    const landed = runUntil(s, 2 * TRIP_TICKS, () => {
      const onShelf = stockOf(s, bakehouse, WOOD) + stockOf(s, bakehouse, WHEAT);
      if (onShelf > 0 && onShelf < HANDCART_SLOTS && s.world.get(porter, HaulingCart).taken)
        takenBetween = true;
      return onShelf === HANDCART_SLOTS;
    });
    expect(landed).toBeGreaterThan(0);
    expect(takenBetween).toBe(false);
    expect(runUntil(s, 2 * TRIP_TICKS, () => full((good) => stockOf(s, bakehouse, good)))).toBeGreaterThan(0);
  });

  it.each([
    {
      name: 'takes the planks along on the way to the wood while the shelf funds a cycle',
      millWood: 5,
      first: PLANK,
    },
    { name: 'fetches the wood first once the shelf funds no cycle', millWood: 0, first: WOOD },
  ])('$name', ({ millWood, first }) => {
    const { s, hq, mill, porter } = millScene(millWood);
    s.world.mut(mill, Stockpile).amounts.set(PLANK, MILL_PLANKS);
    expect(runUntil(s, TRIP_TICKS, () => haulingCartGoods(s.world, porter).length > 0)).toBeGreaterThan(0);
    expect(haulingCartGoods(s.world, porter)).toEqual([first]);
    expect(
      runUntil(
        s,
        3 * TRIP_TICKS,
        () => stockOf(s, hq, PLANK) === MILL_PLANKS && stockOf(s, mill, WOOD) === MILL_WOOD_CAPACITY,
      ),
    ).toBeGreaterThan(0);
  });

  /** The first good in a carrier's cart at a bakehouse short of wheat, whose shelf holds `planks`, `food` and
   *  some wood whatever its baker makes or carries out. `storesTakePlanks` off fills every store with them,
   *  `flagged` puts the carrier's flag at a wood pile. */
  function firstLoadShortOfWheat({
    planks,
    food = 0,
    wheatInStore = 0,
    storesTakePlanks = true,
    flagged = false,
  }: {
    planks: number;
    food?: number;
    wheatInStore?: number;
    storesTakePlanks?: boolean;
    flagged?: boolean;
  }): number | undefined {
    const s = sim(5, false, wheatCartContent());
    s.enqueueSetup({ kind: 'setProfessionProgression', enabled: false });
    const stores = [placeHouse(s, HQ_AT), placeHouse(s, GRANARY_AT, WAREHOUSE_TYPE)];
    for (const store of stores) {
      const taken = storesTakePlanks ? 0 : stockCapacity(s.world, ctxOf(s), store, PLANK);
      s.world.mut(store, Stockpile).amounts.set(WHEAT, 0).set(PLANK, taken);
    }
    const [, granary] = stores;
    if (granary !== undefined) s.world.mut(granary, Stockpile).amounts.set(WHEAT, wheatInStore);
    const bakehouse = placeHouse(s, { hx: 20, hy: 30 }, BAKEHOUSE);
    const holdShelf = (): void => {
      s.world.mut(bakehouse, Stockpile).amounts.set(WOOD, 5).set(PLANK, planks).set(FOOD, food);
    };
    holdShelf();
    const baker = spawnCarrier(s, { hx: 20, hy: 34 }, CARPENTER);
    s.world.add(baker, JobAssignment, { workplace: bakehouse });
    for (let i = 0; i < BAKER_AT_WORK_TICKS; i++) {
      holdShelf();
      s.step();
    }
    const { porter } = postedPorterWithCart(s, bakehouse, WORKSHOP_CARRIER);
    if (flagged) {
      dropPile(s, WOOD, PILE_AT, PILE_UNITS);
      s.enqueue(playerCommand(P0, { kind: 'setWorkFlag', entity: porter, x: PILE_AT.hx, y: PILE_AT.hy }));
    }
    const loaded = runUntil(s, TRIP_TICKS, () => {
      if (haulingCartGoods(s.world, porter).length > 0) return true;
      holdShelf();
      return false;
    });
    expect(loaded).toBeGreaterThan(0);
    return haulingCartGoods(s.world, porter)[0];
  }

  it('carries out a full shelf while another product waits for an input no store holds, not one with room', () => {
    expect(firstLoadShortOfWheat({ planks: BAKEHOUSE_SHELF })).toBe(PLANK);
    expect(firstLoadShortOfWheat({ planks: MILL_PLANKS })).toBe(WOOD);
  });

  it('leaves a full shelf that no store takes from', () => {
    expect(firstLoadShortOfWheat({ planks: BAKEHOUSE_SHELF, storesTakePlanks: false })).toBe(WOOD);
  });

  it('counts the batch at work into a full shelf and clears it before a fuller one with room', () => {
    expect(firstLoadShortOfWheat({ planks: BAKEHOUSE_SHELF - 1, food: BAKEHOUSE_SHELF + 1 })).toBe(PLANK);
  });

  it('leaves a full shelf while a product waits for an input a store holds, its flag showing it another', () => {
    const wheatInStore = BAKEHOUSE_INPUT_CAPACITY;
    expect(firstLoadShortOfWheat({ planks: BAKEHOUSE_SHELF, wheatInStore, flagged: true })).toBe(WOOD);
  });

  it("fills the well porter's cart one refill at a time before the trip to the store", () => {
    const s = new Simulation({ seed: 5, content: wellContent(), map: grassNodeMap(MAP_NODES, MAP_NODES) });
    s.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
    const warehouse = placeHouse(s, HQ_AT, WAREHOUSE);
    const well = placeHouse(s, WELL_AT, WELL);
    const { porter } = postedPorterWithCart(s, well);
    expect(runUntil(s, WELL_TRIP_TICKS, () => stockOf(s, warehouse, WATER) > 0)).toBeGreaterThan(0);
    expect(runUntil(s, TRIP_TICKS, () => s.world.get(porter, HaulingCart).lift === null)).toBeGreaterThan(0);
    expect(stockOf(s, warehouse, WATER)).toBe(HANDCART_SLOTS);
  });

  it('parks the cart for a break and takes it up again after, the load riding it out in the hold', () => {
    const s = sim(5, true);
    const hq = placeHouse(s, HQ_AT);
    const { porter, cart } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    dropPile(s, WOOD, PILE_AT, PILE_UNITS);
    expect(runUntil(s, TRIP_TICKS, () => s.world.has(porter, Carrying))).toBeGreaterThan(0);
    s.enqueue(playerCommand(P0, { kind: 'orderNeed', entity: porter, need: 'fatigue' }));
    expect(runUntil(s, TAKE_TICKS, () => !s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    expect(s.world.get(porter, HaulingCart)).toEqual({
      vehicle: cart,
      taken: false,
      parked: true,
      lift: null,
    });
    expect(s.world.get(cart, Vehicle).hauler).toBe(porter);
    expect(s.world.has(cart, Position)).toBe(true);
    expect(s.world.has(porter, Carrying)).toBe(false);
    expect(s.world.get(cart, VehicleStock).lines.get(WOOD)?.current).toBe(PILE_UNITS);
    expect(checkInvariants(s.world, s.content)).toEqual([]);
    expect(runUntil(s, BREAK_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    expect(s.world.has(cart, Position)).toBe(false);
    expect(s.world.get(porter, Carrying)).toEqual({ goodType: WOOD, amount: PILE_UNITS });
    expect(s.world.get(cart, VehicleStock).lines.get(WOOD)?.current ?? 0).toBe(0);
    expect(
      runUntil(s, TRIP_TICKS, () => stockOf(s, hq, WOOD) === HQ_INITIAL_WOOD + PILE_UNITS),
    ).toBeGreaterThan(0);
    expect(checkInvariants(s.world, s.content)).toEqual([]);
  });

  describe('called home for a child', () => {
    const HOME = 90;
    /** Between the far pile and the headquarters, and on the far side of the pile. */
    const HOME_ON_THE_WAY = { hx: 40, hy: 26 };
    const HOME_BEYOND = { hx: 66, hy: 40 };
    const CHILD_TICKS = 3_000;
    /** Further from a door than a cart is ever stood beside it. */
    const PAST_THE_YARD = 5;

    function homeContent(): ContentSet {
      const base = testContent();
      return parseContentSet(
        withLooks({
          ...base,
          buildings: [
            ...base.buildings,
            {
              typeId: HOME,
              id: 'home_level_00',
              kind: 'home',
              homeSize: 1,
              stock: [{ goodType: FOOD, capacity: PILE_UNITS }],
            },
          ],
        }),
      );
    }

    /** A porter whose cart is on the road with the far pile, and his wife waiting at home for a child. */
    function calledPorter(homeAt: { hx: number; hy: number }, when: (held: HeldCart) => boolean) {
      const s = sim(5, false, homeContent());
      const hq = placeHouse(s, HQ_AT);
      const home = placeHouse(s, homeAt, HOME);
      s.world.mut(home, Stockpile).amounts.set(FOOD, PILE_UNITS);
      const { porter, cart } = postedPorterWithCart(s, hq);
      expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
      dropPile(s, WOOD, FAR_PILE_AT, PILE_UNITS);
      const held = (): boolean =>
        when({ ...s.world.get(porter, HaulingCart), loaded: s.world.has(porter, Carrying) });
      expect(runUntil(s, TRIP_TICKS, held)).toBeGreaterThan(0);
      s.enqueueSetup({
        kind: 'spawnSettler',
        ...personFields(WOMAN_FIELDS),
        x: homeAt.hx,
        y: homeAt.hy + 4,
        tribe: VIKING,
        owner: P0,
      });
      s.step();
      const wife = [...s.world.query(Female)][0];
      if (wife === undefined) throw new Error('wife missing');
      s.world.add(wife, Marriage, { spouse: porter, child: null });
      s.world.add(porter, Marriage, { spouse: wife, child: null });
      for (const e of [wife, porter]) s.world.add(e, Residence, { home, since: s.tick });
      s.world.add(wife, Resting, { at: home });
      s.world.add(wife, ChildOrder, { child: 'female' });
      const isHome = (): boolean => s.world.tryGet(porter, Resting)?.at === home;
      const delivered = (): boolean => stockOf(s, hq, WOOD) === HQ_INITIAL_WOOD + PILE_UNITS;
      return { s, porter, cart, wife, isHome, delivered };
    }
    type HeldCart = { taken: boolean; lift: HaulingLift | null; loaded: boolean };

    const onTheRoad = (held: HeldCart): boolean => held.taken && held.loaded;

    it('drives there with the cart when the home lies on his way, then finishes the delivery', () => {
      const { s, porter, wife, isHome, delivered } = calledPorter(HOME_ON_THE_WAY, onTheRoad);
      let furthest = nodeOf(s, porter).hx;
      const comesHome = (): boolean => {
        furthest = Math.min(furthest, nodeOf(s, porter).hx);
        return isHome();
      };
      expect(runUntil(s, TRIP_TICKS, comesHome)).toBeGreaterThan(0);
      expect(furthest).toBeGreaterThan(HOME_ON_THE_WAY.hx - PAST_THE_YARD); // never on to the store and back
      expect(delivered()).toBe(false);
      expect(
        hexDistance(nodeOf(s, s.world.get(porter, HaulingCart).vehicle), nodeOf(s, porter)),
      ).toBeLessThan(PAST_THE_YARD);
      expect(runUntil(s, CHILD_TICKS, () => s.world.get(wife, Marriage).child !== null)).toBeGreaterThan(0);
      expect(runUntil(s, TRIP_TICKS, delivered)).toBeGreaterThan(0);
    });

    it('leaves the loaded cart where it is for a home the other way, and comes back to it', () => {
      const { s, porter, cart, wife, isHome, delivered } = calledPorter(HOME_BEYOND, onTheRoad);
      expect(runUntil(s, TAKE_TICKS, () => s.world.has(cart, Position))).toBeGreaterThan(-1);
      const left = nodeOf(s, cart);
      expect(runUntil(s, TRIP_TICKS, isHome)).toBeGreaterThan(0);
      expect(nodeOf(s, cart)).toEqual(left);
      expect(s.world.get(cart, Vehicle).hauler).toBe(porter);
      expect(s.world.get(cart, VehicleStock).lines.get(WOOD)?.current).toBe(PILE_UNITS);
      expect(checkInvariants(s.world, s.content)).toEqual([]);
      expect(runUntil(s, CHILD_TICKS, () => s.world.get(wife, Marriage).child !== null)).toBeGreaterThan(0);
      expect(runUntil(s, TRIP_TICKS, delivered)).toBeGreaterThan(0);
    });

    it('unloads first at the door he has reached', () => {
      const { s, isHome, delivered } = calledPorter(HOME_BEYOND, (held) => held.lift?.kind === 'unload');
      expect(delivered()).toBe(false);
      expect(runUntil(s, TRIP_TICKS, isHome)).toBeGreaterThan(0);
      expect(delivered()).toBe(true);
    });
  });

  it('eats at a meal far from its parked cart while no store takes the load aboard', () => {
    const s = sim(5, true);
    const hq = placeHouse(s, HQ_AT);
    const { porter } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    dropPile(s, WOOD, PILE_AT, PILE_UNITS);
    expect(runUntil(s, TRIP_TICKS, () => s.world.has(porter, Carrying))).toBeGreaterThan(0);
    s.world.mut(hq, Stockpile).amounts.set(WOOD, HQ_WOOD_CAPACITY);
    // Hungry in the tick the food appears, or he would first set out to haul it.
    setNeeds(s, porter, { hunger: NEED_DRIVE_THRESHOLD });
    dropPile(s, FOOD, FAR_PILE_AT, PILE_UNITS);
    const eating = () => s.world.tryGet(porter, CurrentAtomic)?.effect.kind === 'eat';
    expect(runUntil(s, TRIP_TICKS, eating)).toBeGreaterThan(0);
    expect(needsOf(s, porter).hunger).toBeLessThan(NEED_CRITICAL_THRESHOLD);
    expect(s.world.get(porter, HaulingCart).parked).toBe(true);
  });

  it('eats a meal out of its own hands with the cart in hand, the food paid for', () => {
    const s = sim(5, true);
    const hq = placeHouse(s, HQ_AT);
    const { porter, cart } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    dropPile(s, FOOD, PILE_AT, PILE_UNITS);
    expect(runUntil(s, TRIP_TICKS, () => s.world.has(porter, Carrying))).toBeGreaterThan(0);
    s.enqueue(playerCommand(P0, { kind: 'orderNeed', entity: porter, need: 'hunger' }));
    const eating = () => s.world.tryGet(porter, CurrentAtomic)?.effect.kind === 'eat';
    expect(runUntil(s, TAKE_TICKS, eating)).toBeGreaterThan(0);
    expect(s.world.get(porter, HaulingCart).taken).toBe(true);
    expect(s.world.has(cart, Position)).toBe(false);
    expect(runUntil(s, TRIP_TICKS, () => !eating())).toBeGreaterThan(0);
    expect(s.world.get(porter, Carrying)).toEqual({ goodType: FOOD, amount: PILE_UNITS - MEAL_UNITS });
    expect(s.world.get(cart, VehicleStock).lines.get(FOOD)?.current ?? 0).toBe(0);
  });

  it('a store that refuses a unit ends the unload with the unit still in hand, a second good aboard', () => {
    const s = sim();
    placeHouse(s, HQ_AT);
    const mill = placeHouse(s, { hx: 20, hy: 30 }, TWIN_MILL);
    const { porter, cart } = postedPorterWithCart(s, mill, WORKSHOP_CARRIER);
    s.world.mut(mill, Stockpile).amounts.set(WOOD, MILL_WOOD_CAPACITY);
    s.world.mut(porter, HaulingCart).lift = { kind: 'unload', store: mill, goodType: WOOD, refused: false };
    s.world.mut(cart, VehicleStock).lines.set(WOOD, { current: 1, wanted: 1, reserved: 1 });
    s.world.mut(cart, VehicleStock).lines.set(FOOD, { current: 1, wanted: 1, reserved: 1 });
    s.world.add(porter, Carrying, { goodType: WOOD, amount: 1 });
    expect(unloadHaulingCart(s.world, ctxOf(s), porter, mill, WOOD)).toBe(false);
    expect(s.world.get(porter, HaulingCart).lift).toMatchObject({ refused: true });
    expect(s.world.get(porter, Carrying)).toEqual({ goodType: WOOD, amount: 1 });
    expect(s.world.get(cart, VehicleStock).lines.get(WOOD)?.current).toBe(1);
    expect(s.world.get(cart, VehicleStock).lines.get(FOOD)?.current).toBe(1);
    expect(stockOf(s, mill, WOOD)).toBe(MILL_WOOD_CAPACITY);
  });

  it('a walk order moves the loaded cart along, nothing set down on the spot', () => {
    const s = sim();
    const hq = placeHouse(s, HQ_AT);
    const { porter, cart } = postedPorterWithCart(s, hq);
    expect(runUntil(s, TAKE_TICKS, () => s.world.get(porter, HaulingCart).taken)).toBeGreaterThan(0);
    dropPile(s, WOOD, PILE_AT, PILE_UNITS);
    expect(runUntil(s, TRIP_TICKS, () => s.world.has(porter, Carrying))).toBeGreaterThan(0);
    const away = { hx: 40, hy: 40 };
    s.enqueue(playerCommand(P0, { kind: 'moveUnit', entity: porter, x: away.hx, y: away.hy }));
    s.step();
    expect(s.world.get(porter, Carrying)).toEqual({ goodType: WOOD, amount: PILE_UNITS });
    expect(s.world.get(porter, HaulingCart).taken).toBe(true);
    expect(
      runUntil(s, TRIP_TICKS, () => {
        const at = nodeOf(s, porter);
        return at.hx === away.hx && at.hy === away.hy;
      }),
    ).toBeGreaterThan(0);
    expect(s.world.get(porter, Carrying)).toEqual({ goodType: WOOD, amount: PILE_UNITS });
    expect(s.world.has(cart, Position)).toBe(false);
    expect([...s.world.query(Stockpile)].filter((e) => !s.world.has(e, Building))).toHaveLength(0);
  });
});

import { Building, Health, seatPeaceEndTick, Vehicle } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { homeBuildings } from '../../ai-shared/home-roster.js';
import { isBuilt } from '../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../context.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { vehicleHouseOfGood } from '../../readviews/index.js';
import { vehicleIndex } from '../../vehicles/registry.js';
import { colonyFleetShips, colonySmallShips, colonyTradeShips } from '../colony/sea/fleet.js';
import { TRADE_SHIP_ID } from '../colony/sea/trade-ship.js';
import { type ComputerProfile, shareOf } from '../difficulty.js';
import { type JoineryRole, ROLE_JOINERY_ID, smallestShipHouse } from '../joinery-role.js';
import { ARMY_CAP_SOLDIERS } from '../military/plan.js';
import { strandedShip } from '../sea-route.js';
import { seatBillsOf } from '../seat-bills.js';
import { militaryOrdersOf } from '../strategy/military.js';
import { COLLECTED_GOOD_IDS } from './collectors/wanted-goods.js';
import { standsFree } from './hauling-carts.js';

/** Owner ruling: a small ship carries 20 soldiers, its 19 passengers and the commander at the helm. */
export const SOLDIERS_PER_SHIP = 20;

/** Owner ruling: an island seat gathers a fleet of 2 to 10 ships for its landing. */
export const LANDING_FLEET_MIN_SHIPS = 2;
export const LANDING_FLEET_MAX_SHIPS = 10;

/** Owner ruling: a big landing sails with at least 4 loaded ships, about 80 men, or with the seat's whole
 *  landing fleet ({@link landingFleetShips}) when that is smaller, and never fewer than
 *  {@link LANDING_FLEET_MIN_SHIPS}. */
export const LANDING_BIG_SHIPS = 4;

/** The fewest free ships a landing sails with for a landing fleet of `fleet` ships. */
export function landingFewestShips(fleet: number): number {
  return Math.max(LANDING_FLEET_MIN_SHIPS, Math.min(LANDING_BIG_SHIPS, fleet));
}

/** Owner ruling: an island seat scouts its rival by sea. Its joinery builds enough ships that this many
 *  can scout while the landing's fewest ({@link landingFewestShips}) lie free. */
export const SEA_SCOUT_SHIPS = 1;

/** The ships a seat's planned army fills: the army at which its barracks sends the whole band scaled by its
 *  plan's draft share (`strategy/military.ts`), in {@link SOLDIERS_PER_SHIP}, within the owner's fleet
 *  band. The pause between landings is measured against it. */
export function plannedFleetShips(world: World, player: number, profile: ComputerProfile): number {
  const army = profile.army.cap ?? ARMY_CAP_SOLDIERS;
  return fleetFor(shareOf(army, militaryOrdersOf(world, player).draftCapShare));
}

/**
 * The ships a seat's landing takes, and its joinery builds toward: its {@link plannedFleetShips}, and once
 * the seat may land (its peace over and its difficulty's first wave due) at least the fighters it holds
 * now, in {@link SOLDIERS_PER_SHIP}, within the owner's fleet band. So an army grown past its plan gets the
 * ships to land as a whole, at most {@link LANDING_FLEET_MAX_SHIPS}, and no seat builds for it while it may
 * not land. Costs the seat's fighters once it may land.
 */
export function landingFleetShips(
  world: World,
  ctx: SystemContext,
  player: number,
  profile: ComputerProfile,
): number {
  const planned = plannedFleetShips(world, player, profile);
  const mayLand = ctx.tick >= landingFromTick(world, player, profile);
  return mayLand ? Math.max(planned, fleetFor(liveFighters(world, ctx, player))) : planned;
}

/** The tick from which `player` may land: its peace over and its difficulty's first wave due. */
export function landingFromTick(world: World, player: number, profile: ComputerProfile): number {
  return Math.max(seatPeaceEndTick(world, player), profile.army.firstWaveFromTick);
}

function fleetFor(men: number): number {
  const ships = Math.ceil(men / SOLDIERS_PER_SHIP);
  return Math.min(LANDING_FLEET_MAX_SHIPS, Math.max(LANDING_FLEET_MIN_SHIPS, ships));
}

/** The live fighters of `player`'s, a colony's and an operation's included. */
function liveFighters(world: World, ctx: SystemContext, player: number): number {
  let men = 0;
  for (const e of ownedFightersOf(world, ctx.content, player))
    if ((world.tryGet(e, Health)?.hitpoints ?? 0) > 0) men++;
  return men;
}

/** The ships a seat's joinery builds toward, each kind counted once a decision. */
export interface ShipsWanted {
  /** The small ships: the seat's {@link landingFleetShips}, raised for a seat whose rival lies over the sea
   *  to room for {@link SEA_SCOUT_SHIPS}, beside those its colonies hold and ask for. */
  readonly landing: () => number;
  /** The trade ships its colonies owe ({@link colonyTradeShips}) beside the ones they hold. */
  readonly trade: () => number;
}

export function shipsWanted(
  world: World,
  ctx: SystemContext,
  player: number,
  profile: ComputerProfile,
  needsShips: () => boolean,
): ShipsWanted {
  const landingShips = (): number => {
    const fleet = landingFleetShips(world, ctx, player, profile);
    return (
      (needsShips() ? Math.max(fleet, landingFewestShips(fleet) + SEA_SCOUT_SHIPS) : fleet) +
      colonyShipsOf(world, ctx, player, smallShipVehicle(ctx)) +
      colonySmallShips(world, ctx, player)
    );
  };
  let landing: number | undefined;
  let trade: number | undefined;
  return {
    landing: () => (landing ??= landingShips()),
    trade: () =>
      (trade ??=
        colonyTradeShips(world, ctx, player) + colonyShipsOf(world, ctx, player, tradeShipVehicle(ctx))),
  };
}

/** The ships of `vehicleType` `player`'s colonies hold off the home fleet: the joinery builds that many
 *  more. */
function colonyShipsOf(
  world: World,
  ctx: SystemContext,
  player: number,
  vehicleType: number | undefined,
): number {
  if (vehicleType === undefined) return 0;
  return colonyFleetShips(world, ctx, player).filter(
    (e) => world.tryGet(e, Vehicle)?.vehicleType === vehicleType,
  ).length;
}

/** The vehicle type of the smallest ship, the landing fleet's. */
function smallShipVehicle(ctx: SystemContext): number | undefined {
  const index = contentIndex(ctx.content);
  const house = smallestShipHouse(index);
  return house === null ? undefined : index.buildings.get(house)?.vehicleType;
}

/** The vehicle type of the trade ship ({@link TRADE_SHIP_ID}). */
function tradeShipVehicle(ctx: SystemContext): number | undefined {
  const index = contentIndex(ctx.content);
  const house = index.buildingTypeBySlug.get(TRADE_SHIP_ID);
  return house === undefined ? undefined : index.buildings.get(house)?.vehicleType;
}

/** How many of the vehicle made as `good` the seat owns: standing on the map or carried, or with
 *  `freeOnly` standing free. A yard still under construction does not count, so its crew finishes it
 *  while the fleet stands under its cap rather than leaving it half built at the cap; the crew reuses an
 *  unfinished yard before it opens another (`vehicle-yard.ts`). The cost is the seat's vehicles. */
export function seatFleet(
  world: World,
  ctx: SystemContext,
  player: number,
  good: number,
  freeOnly: boolean,
): number {
  const house = vehicleHouseOfGood(ctx.content, good);
  const vehicleType =
    house === undefined ? undefined : contentIndex(ctx.content).buildings.get(house)?.vehicleType;
  if (house === undefined || vehicleType === undefined) return 0;
  let owned = 0;
  for (const e of vehicleIndex(world).ownedBy(player)) {
    if (world.get(e, Vehicle).vehicleType !== vehicleType || strandedShip(world, ctx, player, e)) continue;
    if (!freeOnly || standsFree(world, e)) owned++;
  }
  return owned;
}

/**
 * The units of each good the seat's crafts leave in stock for the ships its landing fleet and its colonies'
 * trade ships still lack, while its ship joinery stands: the missing ships' share of every line of their
 * bills that no collector gathers (the wood and the like come through the supply lines and their gatherers).
 * Authored: observed on arabskie_wyspy_wolna_gra_mieszana, a seat's tailors sewed the leather it started
 * with into shoes, and its ship yard then waited long on the leather of its bill.
 */
export function fleetReserve(
  world: World,
  ctx: SystemContext,
  player: number,
  roleOf: (joinery: Entity) => JoineryRole,
  wanted: ShipsWanted,
): ReadonlyMap<number, number> {
  const index = contentIndex(ctx.content);
  const house = smallestShipHouse(index);
  const joinery = index.buildingTypeBySlug.get(ROLE_JOINERY_ID);
  const vehicleType = house === null ? undefined : index.buildings.get(house)?.vehicleType;
  if (house === null || joinery === undefined || vehicleType === undefined) return NO_RESERVE;
  const shipYard = homeBuildings(world, ctx, player).some(
    (e) => world.get(e, Building).buildingType === joinery && isBuilt(world, e) && roleOf(e) === 'ship',
  );
  if (!shipYard) return NO_RESERVE;
  const tradeVehicle = tradeShipVehicle(ctx);
  let standing = 0;
  let trading = 0;
  for (const e of vehicleIndex(world).ownedBy(player)) {
    const type = world.get(e, Vehicle).vehicleType;
    if ((type !== vehicleType && type !== tradeVehicle) || strandedShip(world, ctx, player, e)) continue;
    if (type === vehicleType) standing++;
    else trading++;
  }
  const missing = Math.max(0, wanted.landing() - standing);
  const trade = Math.max(0, wanted.trade() - trading);
  if (missing === 0 && trade === 0) return NO_RESERVE;
  const collected = new Set(COLLECTED_GOOD_IDS.flatMap((id) => index.goodTypeBySlug.get(id) ?? []));
  const reserve = new Map<number, number>();
  const bills = seatBillsOf(world, ctx, player);
  const hold = (ship: number | undefined, ships: number): void => {
    for (const line of (ship === undefined ? undefined : bills.get(ship)) ?? [])
      if (!collected.has(line.goodType))
        reserve.set(line.goodType, (reserve.get(line.goodType) ?? 0) + ships * line.amount);
  };
  hold(house, missing);
  hold(index.buildingTypeBySlug.get(TRADE_SHIP_ID), trade);
  return reserve;
}

const NO_RESERVE: ReadonlyMap<number, number> = new Map();

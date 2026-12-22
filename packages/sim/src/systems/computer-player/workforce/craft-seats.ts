import { BUILDING_KIND, type BuildingType, type GoodType } from '@open-northland/data';
import { Building, playerPlacementTribes, professionProgressionEnabled } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { World } from '../../../ecs/world.js';
import { goodTypeByContentId } from '../../ai-shared/content-lookup.js';
import { everySettlerOf, homeBuildings } from '../../ai-shared/home-roster.js';
import { isBuilt } from '../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../context.js';
import { heldGatherGood } from '../../economy/gather-goods.js';
import { liveWorkFlag } from '../../economy/work-flag.js';
import { goodEnabled, typeAllowed } from '../../progression/index.js';
import { ownVehicleGood } from '../../readviews/index.js';
import { type BillTables, billTablesOf } from '../../stores/index.js';
import { type ShipsWanted, seatFleet } from './craft-fleet.js';
import { craftedGoods, goodsOf, inputsSpare } from './craft-goods.js';
import {
  COLONY_TRADE_FLEET,
  CRAFT_GLUT_BAND_UNITS,
  type CraftPlan,
  type CraftSeat,
  LANDING_FLEET,
} from './craft-plans.js';
import type { SeatSupply } from './supply.js';

/** What the seats of every workplace type read this decision, each read made once. */
export interface SeatReads {
  readonly ctx: SystemContext;
  readonly supply: SeatSupply;
  /** How many of the vehicle made as `good` the seat owns ({@link seatFleet}). */
  readonly fleetOf: (good: number, freeOnly: boolean) => number;
  readonly ships: ShipsWanted;
  /** Whether the seat owns a building of the type with this stable content id, standing or a site. */
  readonly owns: (buildingId: string) => boolean;
  /** Whether the seat may make the good with this stable content id ({@link goodEnabled}). */
  readonly earned: (id: string) => boolean;
  /** Whether the seat's nation may have the good at all ({@link typeAllowed}). */
  readonly allowed: (good: number) => boolean;
  /** The construction bills the match charges. */
  readonly bills: BillTables;
  /** Whether a fleet seat of the seat's plans names the vehicle good with this stable content id. */
  readonly buildsFleet: (id: string) => boolean;
  /** Whether the seat gathers the good with this stable content id ({@link seatGathers}). */
  readonly gathers: (id: string) => boolean;
  /** The seat's built homes the ware with this stable content id serves ({@link servedHomes}). */
  readonly homes: (ware: string) => number;
  /** Whether an operator of the seat works the good this decision from inputs in stock. */
  readonly brews: (good: number) => boolean;
}

/** What one workplace type's seats read this decision. */
export interface SeatChoice extends SeatReads {
  /** The workplace type whose recipes a `spareOnly` seat reads. */
  readonly type: BuildingType;
  /** The goods the type makes that the seat may make ({@link enabledProducts}). */
  readonly products: readonly number[];
  /** Read a glutted goods list as still wanted rather than handing over to its `otherwise`, and an `until`
   *  seat that would rest once its good is earned as still working its `works`. */
  readonly pastGlut?: true;
}

/** The {@link SeatReads} of a seat working `plans`, its fleet planned toward `ships`. */
export function seatReads(
  world: World,
  ctx: SystemContext,
  player: number,
  supply: SeatSupply,
  plans: readonly CraftPlan[],
  ships: ShipsWanted,
  brews: (good: number) => boolean,
): SeatReads {
  const tribe = playerPlacementTribes(world, player)?.[0];
  const goodOf = (id: string): number | undefined => goodTypeByContentId(ctx.content, id)?.typeId;
  const ownedVehicles = oncePerKey((good: number) => seatFleet(world, ctx, player, good, false));
  const freeVehicles = oncePerKey((good: number) => seatFleet(world, ctx, player, good, true));
  let fleetIds: ReadonlySet<string> | undefined;
  return {
    ctx,
    supply,
    fleetOf: (good, freeOnly) => (freeOnly ? freeVehicles(good) : ownedVehicles(good)),
    ships,
    owns: oncePerKey((id) => ownsBuildingOf(world, ctx, player, id)),
    earned: oncePerKey((id) => {
      const good = goodOf(id);
      return (
        good !== undefined &&
        (tribe === undefined ||
          !professionProgressionEnabled(world) ||
          goodEnabled(world, ctx, player, tribe, good))
      );
    }),
    allowed: (good) => tribe === undefined || typeAllowed(world, ctx, player, tribe, 'good', good),
    bills: billTablesOf(world, ctx.content),
    buildsFleet: (id) => {
      fleetIds ??= new Set(plans.flatMap((plan) => [...plannedFleets(plan)]));
      return fleetIds.has(id);
    },
    gathers: oncePerKey((id) => {
      const good = goodOf(id);
      return good !== undefined && seatGathers(world, ctx, player, good);
    }),
    homes: oncePerKey((ware) => servedHomes(world, ctx, player, ware)),
    brews,
  };
}

/** `read`, asked at most once for each key. */
function oncePerKey<Key, Value extends number | boolean>(read: (key: Key) => Value): (key: Key) => Value {
  const known = new Map<Key, Value>();
  return (key) => {
    let value = known.get(key);
    if (value === undefined) {
      value = read(key);
      known.set(key, value);
    }
    return value;
  };
}

/** What a {@link CraftSeat} resolves to when its operator rests. */
export const REST = 'rest';

/**
 * What a {@link CraftSeat} works right now, or {@link REST}. A capped good the worker has on his `current`
 * selection is dropped at its glut; one he does not have comes back only under the glut by the band, so the
 * two lines a stock crosses are the hysteresis and no state beyond the live selection is kept.
 */
export function seatProducts(
  choice: SeatChoice,
  current: readonly number[],
  seat: CraftSeat,
): readonly string[] | typeof REST {
  const { ctx, supply, fleetOf } = choice;
  if ('rest' in seat) return REST;
  if ('fleet' in seat) {
    // A vehicle the seat has yet to earn: the crew works `otherwise`, which earns it.
    const good = seatVehicleGood(choice, seat.fleet);
    if (good === undefined || !choice.products.includes(good.typeId) || !yardBillSupplied(choice, good))
      return seatProducts(choice, current, seat.otherwise);
    const limit =
      seat.cap === LANDING_FLEET
        ? choice.ships.landing()
        : seat.cap === COLONY_TRADE_FLEET
          ? choice.ships.trade()
          : current.includes(good.typeId)
            ? seat.cap
            : seat.resume + 1;
    return fleetOf(good.typeId, seat.freeOnly === true) < limit
      ? [good.id, ...(seat.beside ?? [])]
      : seatProducts(choice, current, seat.otherwise);
  }
  if ('until' in seat) {
    if (!choice.earned(seat.until)) return seatProducts(choice, current, seat.works);
    const goods = seatProducts(choice, current, seat.otherwise);
    return goods === REST && choice.pastGlut === true ? seatProducts(choice, current, seat.works) : goods;
  }
  if ('whileOwned' in seat) {
    const owned = choice.owns(seat.whileOwned);
    return seatProducts(choice, current, owned ? seat.works : seat.otherwise);
  }
  if ('whileGathered' in seat)
    return seatProducts(choice, current, choice.gathers(seat.whileGathered) ? seat.works : seat.otherwise);
  if ('firstEnabled' in seat) {
    for (const option of seat.firstEnabled) {
      const goods = seatProducts(choice, current, option);
      if (goods === REST || goodsOf(ctx, choice.products, goods).length > 0) return goods;
    }
    return [];
  }
  if ('firstFed' in seat) {
    const fed = seat.firstFed.find((line) => {
      const input = goodTypeByContentId(ctx.content, line.input);
      return input !== undefined && supply.units(input.typeId) > 0;
    });
    if (fed !== undefined) return [fed.good];
    return seat.unfed === undefined
      ? seat.firstFed.map((line) => line.good)
      : seatProducts(choice, current, seat.unfed);
  }
  if ('yardBill' in seat) {
    if (!choice.buildsFleet(seat.yardBill)) return seatProducts(choice, current, seat.otherwise);
    const house = seatVehicleGood(choice, seat.yardBill)?.vehicleHouse;
    const index = contentIndex(ctx.content);
    const short: string[] = [];
    for (const line of house === undefined
      ? []
      : (choice.bills.constructionBillByBuilding.get(house) ?? [])) {
      const id = index.goods.get(line.goodType)?.id;
      if (
        id !== undefined &&
        choice.products.includes(line.goodType) &&
        supply.units(line.goodType) < line.amount
      )
        short.push(id);
    }
    return short.length > 0 ? short : seatProducts(choice, current, seat.otherwise);
  }
  if ('homeWare' in seat) {
    const good = goodTypeByContentId(ctx.content, seat.homeWare)?.typeId;
    const line = Math.ceil(choice.homes(seat.homeWare) / seat.homesPerUnit);
    const wanted =
      good !== undefined &&
      choice.products.includes(good) &&
      supply.units(good) < line &&
      inputsSpare(ctx, supply, choice.type, good, current.includes(good));
    return wanted ? [seat.homeWare] : seatProducts(choice, current, seat.otherwise);
  }
  if (!('goods' in seat)) return seat;
  const goods =
    seat.spareOnly === true
      ? seat.goods.filter((id) => {
          const good = goodTypeByContentId(ctx.content, id)?.typeId;
          return good === undefined || inputsSpare(ctx, supply, choice.type, good, current.includes(good));
        })
      : seat.goods;
  const kept = goods.filter((id) => {
    const glut = seat.glut[id];
    const good = glut === undefined ? undefined : goodTypeByContentId(ctx.content, id);
    if (glut === undefined || good === undefined) return true;
    const dropAt = current.includes(good.typeId) ? glut : glut - (seat.band ?? CRAFT_GLUT_BAND_UNITS);
    return !supply.exceeds(good.typeId, dropAt - 1);
  });
  if (kept.length > 0 || (choice.pastGlut === true && goods.length > 0))
    return kept.length > 0 ? kept : goods;
  if (seat.otherwise !== undefined) return seatProducts(choice, current, seat.otherwise);
  return goods.length > 0 ? goods : REST;
}

/** The vehicle good the seat builds for the one with stable content id `id` ({@link ownVehicleGood}). */
function seatVehicleGood(choice: SeatChoice, id: string): GoodType | undefined {
  const named = goodTypeByContentId(choice.ctx.content, id);
  const own =
    named === undefined ? undefined : ownVehicleGood(choice.ctx.content, named.typeId, choice.allowed);
  return own === undefined ? undefined : contentIndex(choice.ctx.content).goods.get(own);
}

/** Whether the seat can get the bill of vehicle `good`'s yard: each line it holds, whose good no recipe
 *  makes (gatherers bring it), or that an operator of the seat works this decision. */
function yardBillSupplied(choice: SeatChoice, good: GoodType): boolean {
  const house = good.vehicleHouse;
  if (house === undefined) return true;
  const crafted = craftedGoods(choice.ctx.content);
  return (choice.bills.constructionBillByBuilding.get(house) ?? []).every(
    (line) =>
      choice.supply.units(line.goodType) >= line.amount ||
      !crafted.has(line.goodType) ||
      choice.brews(line.goodType),
  );
}

/** Plan-keyed: the vehicle goods, by stable content id, a fleet seat of the plan names. */
const fleetsByPlan = new WeakMap<CraftPlan, ReadonlySet<string>>();

function plannedFleets(plan: CraftPlan): ReadonlySet<string> {
  let fleets = fleetsByPlan.get(plan);
  if (fleets === undefined) {
    const found = new Set<string>();
    const walk = (seat: CraftSeat | undefined): void => {
      if (seat === undefined) return;
      if ('fleet' in seat) found.add(seat.fleet);
      for (const next of seatBranches(seat)) walk(next);
    };
    if (!('wants' in plan)) {
      for (const seat of plan.seats) walk(seat);
      walk(plan.unfed);
    }
    fleets = found;
    fleetsByPlan.set(plan, fleets);
  }
  return fleets;
}

/** The seats a {@link CraftSeat} may hand over to. */
function seatBranches(seat: CraftSeat): readonly (CraftSeat | undefined)[] {
  if ('works' in seat) return [seat.works, seat.otherwise];
  if ('firstEnabled' in seat) return seat.firstEnabled;
  if ('firstFed' in seat) return [seat.unfed];
  if ('otherwise' in seat) return [seat.otherwise];
  return [];
}

/** How many of `player`'s built homes at home take the household ware with stable content id `ware`: those
 *  at its `minimumHomeLevel`, and for the lodging ware those with extra family slots to furnish. */
function servedHomes(world: World, ctx: SystemContext, player: number, ware: string): number {
  const use = goodTypeByContentId(ctx.content, ware)?.homeQuality;
  if (use === undefined) return 0;
  const index = contentIndex(ctx.content);
  let homes = 0;
  for (const e of homeBuildings(world, ctx, player)) {
    const building = world.get(e, Building);
    const type = index.buildings.get(building.buildingType);
    if (type?.kind !== BUILDING_KIND.home || !isBuilt(world, e) || building.level < use.minimumHomeLevel)
      continue;
    if (use.effect === 'lodging' && type.furnishedFamilies === 0) continue;
    homes++;
  }
  return homes;
}

/** Whether a settler of `player`, at home or on a colony, works a live flag held to `good`: a colony ships
 *  its dug surplus home. */
function seatGathers(world: World, ctx: SystemContext, player: number, good: number): boolean {
  return everySettlerOf(world, player).some(
    (e) => liveWorkFlag(world, e) !== undefined && heldGatherGood(world, ctx, e) === good,
  );
}

/** Whether `player` owns a building of the type with stable content id `buildingId`, standing or a site. */
function ownsBuildingOf(world: World, ctx: SystemContext, player: number, buildingId: string): boolean {
  const type = contentIndex(ctx.content).buildingTypeBySlug.get(buildingId);
  if (type === undefined) return false;
  for (const e of homeBuildings(world, ctx, player))
    if (world.get(e, Building).buildingType === type) return true;
  return false;
}

import type { BuildingType } from '@open-northland/data';
import {
  Building,
  playerPlacementTribes,
  professionProgressionEnabled,
  Settler,
} from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { tierRow } from '../../ai-shared/content-lookup.js';
import type { SystemContext } from '../../context.js';
import { goodEnabled, jobEnabled, typeAllowed } from '../../progression/index.js';
import { assignedWorkers } from '../../stores/assigned-workers.js';
import { isCarrierJob } from '../../stores/index.js';
import { seatArchetype, seatRaisesOwnCatapults } from '../build-order/order/seat-order.js';
import { computerProfileOf } from '../difficulty.js';
import { CORE_CREW_FROM_TICKS, LATE_GAME_FROM_TICKS } from '../game-phase.js';
import { isOperatorSlot } from './operator-slot.js';

/** A building's staffing plan: workers per operator trade and total transport carriers, filled tier by
 *  tier so everyone's minimum beats anyone's second worker. Slot counts cap every value. */
export interface BuildingStaffing {
  readonly operatorMin: number;
  readonly operatorTarget: number;
  /** Operators filled only by the `surplus` pass. Absent: the target count is final. */
  readonly operatorSurplus?: number;
  readonly carrierMin: number;
  readonly carrierTarget: number;
  /** Carriers filled only by the `surplus` pass, and the count a release keeps. Absent: the target count
   *  is final. */
  readonly carrierSurplus?: number;
}

/** The baseline workplace plan: one worker per operator trade, no carrier (authored). */
const DEFAULT_WORKPLACE_STAFFING: BuildingStaffing = {
  operatorMin: 1,
  operatorTarget: 1,
  carrierMin: 0,
  carrierTarget: 0,
};

/** A row's tiers plus the floor a product gate keeps. */
interface StaffingTiers extends Partial<BuildingStaffing> {
  /** The operators a product gate never cuts the crew below, the tiers permitting; by default the first
   *  craftsman, but none of a later house of a type filled one after another ({@link StaffingRow.fullFirst}). */
  readonly gateFloor?: number;
}

/** One {@link STAFFING_BY_BUILDING_ID} row. */
export interface StaffingRow extends StaffingTiers {
  /** The minimum and target tiers' operators beyond the first are posts only while one of the type's
   *  products with supply lines (`SeatSupply`) is short: under its comfort line while one man or
   *  none works there, under its glut line while more do, one operator more per supply unit it lacks to
   *  its comfort line (`gatedOperators`). The surplus tier is gated the same way. While the seat makes too
   *  little of its food the whole crew and a porter come at the minimum tier (`wholeCrew`). */
  readonly productGated?: true;
  /** Of a product-gated type, whether a further house employs nobody until those before it are full (owner ruling:
   *  one herb hut with its three herbalists rather than three with one each). A farm is not, since one left to
   *  itself loses its sown fields. */
  readonly fullFirst?: true;
  /** The home settlement's tiers from {@link CORE_CREW_FROM_TICKS} on, over the rest of the row. Owner
   *  ruling: a colony keeps to the row itself, two farmers a farm. */
  readonly settled?: StaffingTiers;
  /** The tiers from the late game ({@link LATE_GAME_FROM_TICKS}) on, over the rest of the row and, at
   *  home, {@link settled}. */
  readonly late?: StaffingTiers;
  /** A discovery until which the building keeps one operator: a discovery's experience counts on one
   *  man, so a second hand would halve the first one's share of the work. */
  readonly aloneUntil?: DiscoveryTarget;
  /** A discovery until which the building never rests its first operator, whatever its products' stock:
   *  his own work earns it, and a man sent off to another post starts over. */
  readonly keptUntil?: DiscoveryTarget;
  /** A discovery until which the building runs a carrier at the minimum tier, so its operator works
   *  instead of fetching his inputs and earns it sooner. */
  readonly porterUntil?: DiscoveryTarget;
  /** On an island seat alone, {@link aloneUntil}, {@link keptUntil} and {@link porterUntil} at once. */
  readonly islandMasterUntil?: DiscoveryTarget;
  /** The same on a seat raising its nation's own catapult joinery early (`seatRaisesOwnCatapults`,
   *  `../build-order/order/seat-order.ts`). */
  readonly catapultMasterUntil?: DiscoveryTarget;
  /** The tiers on an island seat, over the rest of the row. */
  readonly islandSeat?: Partial<BuildingStaffing>;
  /** The tiers on a seat dressing from its herd (`seatDressesFromHerd`,
   *  `../build-order/order/seat-order.ts`), over the rest of the row. */
  readonly tunicSeat?: Partial<BuildingStaffing>;
  /** What it employs nobody without (owner ruling, `../herd.ts`): a pair of either livestock species, or
   *  wool or leather for a tailor. */
  readonly restsWithout?: 'herd' | 'cloth';
}

/** A job or good the seat discovers, by stable content id. */
export interface DiscoveryTarget {
  readonly kind: 'job' | 'good';
  readonly id: string;
}

const BIG_HEALING_POTION: DiscoveryTarget = { kind: 'good', id: 'potion_heal_big' };
const TILE: DiscoveryTarget = { kind: 'good', id: 'tile' };
const CROCKERY: DiscoveryTarget = { kind: 'good', id: 'crockery' };
const ORNAMENT: DiscoveryTarget = { kind: 'good', id: 'ornament' };
const SMALL_SHIP: DiscoveryTarget = { kind: 'good', id: 'ship_small' };
const IRON_TOOL: DiscoveryTarget = { kind: 'good', id: 'tool_iron' };

/** Per-building overrides of {@link DEFAULT_WORKPLACE_STAFFING}, by stable content id (authored),
 *  applied per building instance. A second hand is a target-tier extra unless its row says otherwise,
 *  so it waits until men are actually spare. A workshop's product lines, not
 *  its row, decide when it rests (`productsRest`). */
export const STAFFING_BY_BUILDING_ID: Readonly<Record<string, StaffingRow>> = {
  // One farmer while the grain keeps up. Short of it, one more per unit it lacks: a lone farmer cannot walk
  // the watering circuit in time, so the second hand comes at the target tier, and the fourth, which only
  // pays off out of genuine surplus, from the surplus tier. Once the opening's men stand the second and the
  // third are minimum posts: behind the builder reserve the second was seen to come at game minute 75 or
  // never on krwawa_rzeka, with 3-6 wheat in store from minute 30 on while the mill and two animal farms
  // waited. The crew shrinks at the grain's glut, to its first farmer and in the late game to two.
  work_farm_00: {
    operatorTarget: 2,
    operatorSurplus: 4,
    productGated: true,
    settled: { operatorMin: 3, operatorTarget: 3 },
    late: { gateFloor: 2 },
  },
  // One miller while the flour keeps up; one farm grows roughly what one miller grinds, so the second seat
  // is worth filling only out of surplus and only while the flour runs short.
  // Owner ruling: a porter feeds the miller wheat until the bakery's baker is earned.
  work_mill_00: { operatorSurplus: 2, productGated: true, porterUntil: { kind: 'job', id: 'baker' } },
  // Owner ruling: the vikings live on mead, so the brewery's second brewer is a minimum post.
  work_brewery: { operatorMin: 2, operatorTarget: 2, carrierTarget: 1 },
  // The top house one nation alone raises, here and below, is run like the one it grows out of, with every one
  // of its three seats a post.
  work_brewery_01: { operatorMin: 2, operatorTarget: 3, carrierTarget: 1 },
  // The drying house stands in the brewery's place for the nations without mead, and is crewed alike.
  work_drying_house: { operatorMin: 2, operatorTarget: 2, carrierTarget: 1 },
  // Both breeders keep the cattle (CRAFT_PLANS_BY_BUILDING_ID), or a tunic seat's one cattle and one
  // sheep, so the pair works from the start. Owner ruling: a porter feeds them wheat and water, at the
  // target tier: measured on seven maps, a minimum post brought no more meat or people by game minute 60.
  work_animal_farm: { operatorMin: 2, operatorTarget: 2, carrierTarget: 1, restsWithout: 'herd' },
  // One hunter alone brings most of the game; the second adds nearly as much, a third house's little.
  work_hunter_hut: { operatorMin: 2, operatorTarget: 2, carrierTarget: 1 },
  // The level-0 bakery offers a single baker slot, so only its carrier is planned.
  work_bakery_00: { carrierMin: 1, carrierTarget: 1 },
  // Owner ruling: an upgraded bakery runs its full crew before the seat raises another.
  work_bakery_01: { operatorMin: 2, operatorTarget: 2, carrierMin: 1, carrierTarget: 1 },
  // The tools joinery runs two joiners and a carrier. Owner ruling: the handcarts' joinery runs its carrier
  // as a minimum post, since a joiner fetches a cart's bill from his own shelves first and the carts speed
  // every haul, and fills its third joiner slot, since iron tools and handcarts are always short.
  // Owner ruling: on the island plan the carpenter comes first: one man, kept and fed by a porter, earns
  // the small ship. Observed on arabskie_wyspy_wolna_gra_mieszana: a lone joiner waited on his shelves with
  // iron and wood in store, many times slower than a fed one.
  // A seat raising its own catapults early earns the top tier the same way, since the small ship opens it
  // and the catapult takes as many repeats of the same man: krwawa_rzeka and magiczny_las seats made 25-45
  // joiner's goods by game minute 75, split between two or three men.
  // A porter feeds the lower joinery's joiner until the iron tool is earned, which ends his wooden tools
  // there: with him the seats were measured to make an eighth more tools by game minute 60.
  work_joinery_00: { porterUntil: IRON_TOOL, islandMasterUntil: SMALL_SHIP },
  work_joinery_01: {
    operatorTarget: 2,
    carrierTarget: 1,
    islandMasterUntil: SMALL_SHIP,
    catapultMasterUntil: SMALL_SHIP,
  },
  work_joinery_02: {
    operatorTarget: 3,
    carrierMin: 1,
    carrierTarget: 1,
    islandMasterUntil: SMALL_SHIP,
    catapultMasterUntil: SMALL_SHIP,
  },
  // Owner ruling: on the island plan the ship joinery runs its whole crew and a porter as minimum posts: a
  // yard's bill goes up one fetch at a time, and a lone joiner was seen taking far longer per small ship on
  // arabskie_wyspy_wolna_gra_mieszana with every good of the bill in store.
  work_joinery_03: {
    operatorTarget: 3,
    carrierTarget: 1,
    islandSeat: { operatorMin: 3, operatorTarget: 3, carrierMin: 1 },
  },
  // The first potter and mason work alone, so a carrier hauls for them once the builder reserve is full.
  // The middle pottery and the upper mason hut keep one only while their goods run short
  // (SUPPLY_CARRIER_GOODS_BY_BUILDING_ID), except that from the late game the middle pottery runs one
  // whenever clay is not short (rawGoodShort), since bricks bottleneck the late bills. Its second potter
  // is a minimum post, ahead of the builder reserve, while a building material runs short (once its
  // opening run is done). Owner ruling: the top pottery always keeps three potters at the target tier, its
  // crockery potter and its first brick potter as minimum posts, and a carrier while clay is not short.
  // Owner ruling: the potter and the mason stay at work until they earn the tiles and the ornaments,
  // since the upper tiers' bills wait on them. The middle pottery's stays on for the crockery, which opens
  // the top pottery and goes into most druids' brews.
  work_pottery_00: { carrierTarget: 1, keptUntil: TILE, islandMasterUntil: TILE },
  work_mason_hut_00: { carrierTarget: 1, keptUntil: ORNAMENT },
  work_pottery_01: {
    operatorMin: 2,
    operatorTarget: 2,
    productGated: true,
    late: { carrierTarget: 1 },
    keptUntil: CROCKERY,
  },
  work_pottery_02: { operatorMin: 2, operatorTarget: 3, carrierTarget: 1 },
  work_mason_hut_01: { operatorTarget: 2, productGated: true, keptUntil: ORNAMENT },
  // Owner ruling: each tailor runs a porter, and a tunic seat's upper tailor its second tailor as a minimum
  // post, so its two shops' four tailors stand early. The lower tailor's porter is a minimum post too: boots
  // take a quarter off every step, and with leather lying in store a lone tailor fetching it himself had two
  // fifths of the men in boots by game minute 60, a fed one more than half.
  work_tailor_00: { carrierMin: 1, carrierTarget: 1, restsWithout: 'cloth' },
  work_tailor_01: {
    operatorTarget: 2,
    carrierTarget: 1,
    tunicSeat: { operatorMin: 2 },
    restsWithout: 'cloth',
  },
  work_tailor_02: {
    operatorTarget: 3,
    carrierTarget: 1,
    tunicSeat: { operatorMin: 2 },
    restsWithout: 'cloth',
  },
  // A porter fetches the lower smith's iron and wood until chain mail, which opens the upper tier, is
  // earned, so he forges rather than walks: a lone smith forging about a piece every two to three minutes
  // took 20-30 game minutes for its ten forgings (diamentowa_dolina, magiczny_las).
  work_smithy_00: { porterUntil: { kind: 'good', id: 'armor_chain' } },
  // Owner ruling: the upgraded smithy's two smiths split the core arms between them, so the second is a
  // minimum post; another smithy rises only once the standing ones are fully crewed.
  work_smithy_01: { operatorMin: 2, operatorTarget: 2, carrierTarget: 1 },
  work_smithy_02: { operatorMin: 2, operatorTarget: 3, carrierTarget: 1 },
  // Owner ruling: one upgraded armoury with two armourers and a porter arms the seat for most of the game,
  // so its whole crew are minimum posts.
  work_armory_01: { operatorMin: 2, operatorTarget: 2, carrierMin: 1, carrierTarget: 1 },
  // One herbalist while the herbs keep up with the breweries and druids; short of them, one more per supply
  // unit they lack, up to the hut's three, since an idle brewery stops the mead for the whole settlement.
  work_herb_hut: { operatorTarget: 3, productGated: true, fullFirst: true },
  // Owner ruling: one druid earns the big healing potion alone, more brew once it is earned. Until then
  // both huts run a porter: the oil he trains on takes a mushroom a brew, and without one the druid
  // averaged a brew in 75 seconds against the recipe's 15, his mushroom shelf empty (magiczny_las).
  work_druid_00: { porterUntil: BIG_HEALING_POTION },
  work_druid_01: {
    operatorTarget: 2,
    carrierTarget: 1,
    aloneUntil: BIG_HEALING_POTION,
    porterUntil: BIG_HEALING_POTION,
  },
  work_druid_02: {
    operatorTarget: 3,
    carrierTarget: 1,
    aloneUntil: BIG_HEALING_POTION,
    porterUntil: BIG_HEALING_POTION,
  },
  // Owner ruling: three priests and a porter bless a whole army. The first priest is a minimum post, since the
  // temple blesses nobody without him; the druids earn the trade and the school teaches the rest. A colony's
  // temple stands for its people's prayers, which take no priest.
  work_temple: {
    operatorMin: 0,
    operatorTarget: 0,
    settled: { operatorMin: 1, operatorTarget: 3, carrierTarget: 1 },
  },
  // Owner ruling: the first coiner earns the amulets alone.
  work_coin_mint: {
    operatorTarget: 2,
    carrierTarget: 1,
    aloneUntil: { kind: 'good', id: 'amulet_strength' },
  },
  // The house Byzantium alone raises over the mint, with a third coiner's post.
  work_coin_mint_01: { operatorTarget: 3, carrierTarget: 1 },
  // Its first priest is a minimum post, so the charge grows from the day it stands; the other two and the
  // porter who brings the oil come out of spare men.
  work_pyramid: { operatorTarget: 3, carrierTarget: 1 },
  // Owner ruling: the market runs up to four merchants and three carriers, those past the second merchant and the
  // first carrier only out of surplus men, and as many as its open deals call for (`marketCrew`).
  work_bazaar: { operatorTarget: 2, operatorSurplus: 4, carrierTarget: 1, carrierSurplus: 3 },
  // The well and the hive stay unstaffed: the brewery's carrier draws its water and honey himself, and
  // fetches its herbs off the herb hut's shelf.
};

/** The authored row `type` is staffed by ({@link tierRow}), undefined for the baseline plan. */
export function staffingRow(ctx: SystemContext, type: BuildingType): StaffingRow | undefined {
  return tierRow(contentIndex(ctx.content), STAFFING_BY_BUILDING_ID, type);
}

/** The operators a workplace type's plan staffs at the target tier, each operator trade capped by its
 *  slot count; 0 for any other kind. */
export function plannedOperators(
  ctx: SystemContext,
  type: BuildingType,
  place: SettlementPlace = 'home',
): number {
  if (type.kind !== 'workplace') return 0;
  const want = rowPlan(ctx, type, place).plan.operatorTarget;
  let operators = 0;
  for (let i = 0; i < type.workers.length; i++) {
    const slot = type.workers[i];
    if (slot === undefined) continue;
    if (!isOperatorSlot(ctx, type, slot.jobType)) continue;
    operators += Math.min(slot.count, want);
  }
  return operators;
}

/** The operators a workplace of `type` holds with its full crew for `player`'s seat: the target tier's
 *  ({@link plannedOperators}), one while it earns the discovery its row keeps it alone for. */
export function fullCrew(
  world: World,
  ctx: SystemContext,
  player: number,
  type: BuildingType,
  place: SettlementPlace = 'home',
): number {
  const planned = plannedOperators(ctx, type, place);
  const row = staffingRow(ctx, type);
  return discoveryPending(world, ctx, player, row?.aloneUntil) || masterPending(world, ctx, player, row)
    ? Math.min(planned, 1)
    : planned;
}

/** Whether a building of `row` keeps one fed man while he earns `player`'s seat its small ship: on an
 *  island seat ({@link StaffingRow.islandMasterUntil}) or one raising its own catapults early
 *  ({@link StaffingRow.catapultMasterUntil}). */
export function masterPending(
  world: World,
  ctx: SystemContext,
  player: number,
  row: StaffingRow | undefined,
): boolean {
  const pending = (target: DiscoveryTarget | undefined, plays: () => boolean): boolean =>
    target !== undefined && plays() && discoveryPending(world, ctx, player, target);
  return (
    pending(row?.islandMasterUntil, () => seatArchetype(world, player) === 'islands') ||
    pending(row?.catapultMasterUntil, () =>
      seatRaisesOwnCatapults(world, ctx, player, computerProfileOf(world, player)),
    )
  );
}

/** The operator posts a building of `type` has. */
export function operatorPosts(ctx: SystemContext, type: BuildingType): number {
  let posts = 0;
  for (const { jobType, count } of type.workers) if (isOperatorSlot(ctx, type, jobType)) posts += count;
  return posts;
}

/** The operators bound to `building`: carriers and gatherers left out. */
export function crewAt(world: World, ctx: SystemContext, building: Entity): number {
  const type = contentIndex(ctx.content).buildings.get(world.get(building, Building).buildingType);
  if (type === undefined) return 0;
  let crew = 0;
  for (const e of assignedWorkers(world, building)) {
    const job = world.tryGet(e, Settler)?.jobType ?? null;
    if (job !== null && isOperatorSlot(ctx, type, job)) crew++;
  }
  return crew;
}

/** Whether `building` of `type` has a man at every operator post, and at its porter's where it has one. */
export function postsFilled(world: World, ctx: SystemContext, building: Entity, type: BuildingType): boolean {
  if (crewAt(world, ctx, building) < operatorPosts(ctx, type)) return false;
  if (!type.workers.some(({ jobType }) => isCarrierJob(ctx, jobType))) return true;
  return assignedWorkers(world, building).some((e) => {
    const job = world.tryGet(e, Settler)?.jobType ?? null;
    return job !== null && isCarrierJob(ctx, job);
  });
}

/** Which of the seat's settlements a building stands in: its colonies play the rows without the home's
 *  {@link StaffingRow.settled} tiers. */
type SettlementPlace = 'home' | 'colony';

export interface RowPlan {
  readonly plan: BuildingStaffing;
  readonly gateFloor: number | undefined;
}

/** A workplace type's row at the decision's tick, over the default plan. Shared, never edited. */
export function rowPlan(ctx: SystemContext, type: BuildingType, place: SettlementPlace = 'home'): RowPlan {
  let plans = rowPlansByType.get(type);
  if (plans === undefined) {
    const row = staffingRow(ctx, type);
    plans = {
      early: deriveRowPlan([row]),
      settled: deriveRowPlan([row, row?.settled]),
      late: deriveRowPlan([row, row?.settled, row?.late]),
      colonyLate: deriveRowPlan([row, row?.late]),
    };
    rowPlansByType.set(type, plans);
  }
  const late = ctx.tick >= LATE_GAME_FROM_TICKS;
  if (place === 'colony') return late ? plans.colonyLate : plans.early;
  if (late) return plans.late;
  return ctx.tick >= CORE_CREW_FROM_TICKS ? plans.settled : plans.early;
}

/** The plan of `sources` laid over each other, the later over the earlier. */
function deriveRowPlan(sources: readonly (StaffingTiers | undefined)[]): RowPlan {
  const { gateFloor, ...tiers }: StaffingTiers = Object.assign({}, ...sources.map(tiersOf));
  return { plan: { ...DEFAULT_WORKPLACE_STAFFING, ...tiers }, gateFloor };
}

/** Every field of {@link StaffingTiers}: typed so a new tier field must be listed here and a row's rule
 *  fields never reach a plan. */
const TIER_FIELDS: Readonly<Record<keyof StaffingTiers, true>> = {
  operatorMin: true,
  operatorTarget: true,
  operatorSurplus: true,
  carrierMin: true,
  carrierTarget: true,
  carrierSurplus: true,
  gateFloor: true,
};
const TIER_KEYS = Object.keys(TIER_FIELDS) as readonly (keyof StaffingTiers)[];

/** The tier fields `source` sets, rule fields left out. */
function tiersOf(source: StaffingTiers | undefined): StaffingTiers {
  const tiers: { -readonly [K in keyof StaffingTiers]: StaffingTiers[K] } = {};
  if (source === undefined) return tiers;
  for (const key of TIER_KEYS) {
    const value = source[key];
    if (value !== undefined) tiers[key] = value;
  }
  return tiers;
}

/** {@link rowPlan} per content building type and clock step: the rows are authored constants, so the plans
 *  are content-static. */
const rowPlansByType = new WeakMap<
  BuildingType,
  Readonly<Record<'early' | 'settled' | 'late' | 'colonyLate', RowPlan>>
>();

/** Whether the seat may still make the `target` discovery under the experience gates and has not yet;
 *  false with no target, with the gates off, for a banned one or one the content lacks. */
export function discoveryPending(
  world: World,
  ctx: SystemContext,
  player: number,
  target: DiscoveryTarget | undefined,
): boolean {
  if (target === undefined || !professionProgressionEnabled(world)) return false;
  const index = contentIndex(ctx.content);
  const typeId = (target.kind === 'job' ? index.jobTypeBySlug : index.goodTypeBySlug).get(target.id);
  const tribe = playerPlacementTribes(world, player)?.[0];
  if (
    typeId === undefined ||
    tribe === undefined ||
    !typeAllowed(world, ctx, player, tribe, target.kind, typeId)
  )
    return false;
  return target.kind === 'job'
    ? !jobEnabled(world, ctx, player, tribe, typeId)
    : !goodEnabled(world, ctx, player, tribe, typeId);
}

import type { BuildingType } from '@open-northland/data';
import {
  Building,
  playerPlacementTribes,
  UnderConstruction,
  Upgrading,
} from '../../../../components/index.js';
import { type ContentIndex, contentIndex } from '../../../../core/content-index.js';
import { ONE } from '../../../../core/fixed.js';
import type { Entity, World } from '../../../../ecs/world.js';
import {
  buildingTypeByContentId,
  countedTiers,
  goodTypeByContentId,
  upgradesInto,
} from '../../../ai-shared/content-lookup.js';
import { colonyOverflow } from '../../../ai-shared/home-roster.js';
import type { SystemContext } from '../../../context.js';
import { upgradeBarred } from '../../../footprint/index.js';
import { seatLivesOffHuts } from '../../herd.js';
import { homeStockOf } from '../../home-stock.js';
import type { JoineryRole } from '../../joinery-role.js';
import { anyLiveResource, knownResourceTest } from '../../live-resources.js';
import { technologyReach } from '../../technology/reach.js';
import { unservedAnchor } from '../ground/affinity.js';
import { grassBound } from '../ground/grass-reserve.js';
import { seatHomesCap } from '../ground/plots.js';
import {
  type BuildLineId,
  type BuildOrder,
  type BuildOrderEntry,
  type EntryStatus,
  isLaneEntry,
  type LineStatuses,
  linesByPriority,
  orderSteps,
  type PlaceEntry,
} from '../order/entries.js';
import { coverageOf, seatCovered } from '../towers/tower-coverage.js';
import { stepHeld } from './holds.js';
import { housingShort } from './housing.js';
import {
  type DecisionMemo,
  decisionMemo,
  memoFlagsByGood,
  memoGrassScarce,
  memoHerdless,
  memoNeedsShips,
  memoRoles,
  type OwnedTally,
  ownedTally,
} from './memo.js';
import { copyNeeded } from './needed-copy.js';

const NO_BUILDING_TYPE = -1;

/** The buildings of `tiers` the seat's order has handed to its colony: home's step reads them as its own,
 *  so its line moves on. */
function handedOverCount(
  index: ContentIndex,
  world: World,
  player: number,
  tiers: ReadonlySet<number>,
  memo: DecisionMemo,
): number {
  memo.handedOver ??= colonyOverflow(world, player);
  let count = 0;
  for (const { building } of memo.handedOver)
    if (tiers.has(index.buildingTypeBySlug.get(building) ?? NO_BUILDING_TYPE)) count++;
  return count;
}

function countOfTypes(tally: OwnedTally, types: ReadonlySet<number>): number {
  let count = 0;
  for (const type of types) count += tally.byType.get(type) ?? 0;
  return count;
}

/** The upgrades in flight whose building sits below `tiers` and is becoming one of them. */
function becomingCounted(tally: OwnedTally, tiers: ReadonlySet<number>): number {
  let count = 0;
  for (const [type, becoming] of tally.upgrading) if (!tiers.has(type) && tiers.has(becoming)) count++;
  return count;
}

/** The owned buildings an upgrade `entry` may lift: every one, or with a `role` only the joineries holding
 *  it this decision. */
export function upgradeFilter(
  world: World,
  ctx: SystemContext,
  player: number,
  entry: Extract<BuildOrderEntry, { kind: 'upgrade' }>,
  memo: DecisionMemo,
): ((e: Entity) => boolean) | undefined {
  if (entry.role === undefined) return undefined;
  const roleOf = memoRoles(world, ctx, player, memo);
  return (e) => roleOf(e) === entry.role;
}

/** What one step's status is read from. */
interface StatusRead {
  readonly world: World;
  readonly ctx: SystemContext;
  readonly player: number;
  readonly owned: readonly Entity[];
  readonly memo: DecisionMemo;
  readonly inFlightUpgrades: boolean;
}

/** `entry`'s status now. It can regress (a razed home, a fringe building re-arming `towerCoverage`), so a
 *  reader must tolerate a temporary drop. `owned` is the seat's home buildings and `memo` this decision's,
 *  both passed in so one decision computes them once. An upgrade in flight counts toward the tier it is
 *  becoming, as a placed site counts toward its entry, unless `inFlightUpgrades` is false. */
export function entryStatus(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  entry: BuildOrderEntry,
  memo: DecisionMemo,
  inFlightUpgrades = true,
): EntryStatus {
  const read: StatusRead = { world, ctx, player, owned, memo, inFlightUpgrades };
  switch (entry.kind) {
    case 'place':
      return placeStatus(read, entry);
    case 'upgrade':
      return upgradeStatus(read, entry);
    case 'collector':
      return collectorStatus(read, entry);
    case 'towerCoverage':
    case 'storeCoverage':
      if (buildingTypeByContentId(ctx.content, entry.building) === undefined) return 'skip';
      return seatCovered(world, ctx, player, owned, coverageOf(world, ctx, player, entry))
        ? 'satisfied'
        : 'unmet';
    case 'housing':
      if (buildingTypeByContentId(ctx.content, entry.building) === undefined) return 'skip';
      return housingShort(world, ctx, player, owned, entry) ? 'unmet' : 'satisfied';
  }
}

function placeStatus(read: StatusRead, entry: PlaceEntry): EntryStatus {
  const { world, ctx, player, owned, memo } = read;
  const index = contentIndex(ctx.content);
  const type = buildingTypeByContentId(ctx.content, entry.building);
  if (type === undefined) return 'skip';
  // The placed tier or anything above it on its chain, below `belowTier`, counts, so an upgraded
  // workshop never triggers a duplicate placement; a home entry counts every home tier.
  const counted = countedTiers(ctx.content, type, entry.belowTier);
  const have =
    type.kind === 'home'
      ? ownedTally(world, index, owned, memo).homes
      : tiersHeld(read, index, counted, entry.role);
  const handedOver = handedOverCount(index, world, player, counted, memo);
  if (have + handedOver >= placesWanted(read, type, entry)) return 'satisfied';
  if (entry.asNeeded === true && (have === 0 || !copyNeeded(world, ctx, player, owned, type, counted, memo)))
    return 'satisfied';
  if (!conditionMet(read, entry)) return 'skip';
  if (
    entry.unlessWithin !== undefined &&
    unservedAnchor(world, index, owned, counted, entry.unlessWithin) === null
  )
    return 'skip';
  const needs = entry.needsResources ?? [];
  for (let j = 0; j < needs.length; j++) {
    const needed = goodTypeByContentId(ctx.content, needs[j] as string);
    if (needed === undefined || !liveResourceOnMap(world, ctx, player, needed.typeId, memo.live))
      return 'skip';
  }
  return unmetHouse(read, type);
}

function upgradeStatus(read: StatusRead, entry: Extract<BuildOrderEntry, { kind: 'upgrade' }>): EntryStatus {
  const { world, ctx, player, memo } = read;
  const index = contentIndex(ctx.content);
  const target = buildingTypeByContentId(ctx.content, entry.building);
  if (target === undefined) return 'skip';
  const done = countedTiers(ctx.content, target, entry.belowTier);
  const have = tiersHeld(read, index, done, entry.role) + handedOverCount(index, world, player, done, memo);
  if (have >= entry.count) return 'satisfied';
  if (!conditionMet(read, entry)) return 'skip';
  const reach = technologyReach(world, ctx, player, memo);
  if (reach === null) return 'unmet';
  // Nobody learns the trades of a tier the nation only keeps while no house of the seat can rise to it.
  if (
    reach.keeps(target.typeId) &&
    nothingToUpgrade(world, ctx, read.owned, target, upgradeFilter(world, ctx, player, entry, memo))
  )
    return 'skip';
  return reach.tier(target.typeId) ? 'unmet' : 'skip';
}

function collectorStatus(
  { world, ctx, player, memo }: StatusRead,
  entry: Extract<BuildOrderEntry, { kind: 'collector' }>,
): EntryStatus {
  const good = goodTypeByContentId(ctx.content, entry.good);
  if (good?.atomics?.harvest === undefined) return 'skip';
  const holders = memoFlagsByGood(world, ctx, player, memo).get(good.typeId) ?? 0;
  if (collectorStocked(world, ctx, player, entry, good.typeId, holders)) return 'skip';
  if (holders >= collectorCount(entry)) return 'satisfied';
  // Nothing left to collect anywhere counts as done, so the list never stalls on a dry map.
  if (!liveResourceOnMap(world, ctx, player, good.typeId, memo.live)) return 'skip';
  return technologyReach(world, ctx, player, memo)?.target('good', good.typeId) === false ? 'skip' : 'unmet';
}

/** The buildings of the read's list at one of `tiers`, with a `role` only the joineries holding it.
 *  `upgradeBuilding` keeps the lower type until the site finishes, so one in flight counts by the tier it is
 *  becoming, which may skip tiers and so meet several entries at once. */
function tiersHeld(
  { world, ctx, player, owned, memo, inFlightUpgrades }: StatusRead,
  index: ContentIndex,
  tiers: ReadonlySet<number>,
  role: JoineryRole | undefined,
): number {
  if (role === undefined) {
    const tally = ownedTally(world, index, owned, memo);
    return countOfTypes(tally, tiers) + (inFlightUpgrades ? becomingCounted(tally, tiers) : 0);
  }
  const roleOf = memoRoles(world, ctx, player, memo);
  let have = 0;
  for (let i = 0; i < owned.length; i++) {
    const e = owned[i] as Entity;
    const becoming = inFlightUpgrades ? world.tryGet(e, Upgrading)?.target : undefined;
    const counts =
      tiers.has(world.get(e, Building).buildingType) || (becoming !== undefined && tiers.has(becoming));
    if (counts && roleOf(e) === role) have++;
  }
  return have;
}

/** How many of `type` a placement asks for: a seat short of grass raises one of each grass-bound building,
 *  the grass holding no more, and its ground plan cuts its homes. */
function placesWanted(
  { world, ctx, player, memo }: StatusRead,
  type: BuildingType,
  entry: PlaceEntry,
): number {
  if (
    entry.count > 1 &&
    grassBound(ctx.content, type, playerPlacementTribes(world, player)?.[0], entry) &&
    memoGrassScarce(world, ctx, player, memo)
  )
    return 1;
  return type.kind === 'home' ? seatHomesCap(world, player, entry.count) : entry.count;
}

/** Whether the seat needs what `entry` raises (its `onlyWhen`). */
function conditionMet(
  { world, ctx, player, memo }: StatusRead,
  entry: Extract<BuildOrderEntry, { kind: 'place' | 'upgrade' }>,
): boolean {
  if (entry.onlyWhen === 'needsShips') return memoNeedsShips(world, ctx, player, memo);
  if (entry.onlyWhen === undefined) return true;
  if (entry.onlyWhen === 'cloth' && seatLivesOffHuts(world, ctx, player)) return true;
  return !memoHerdless(world, ctx, player, memo);
}

/** The status of a short step raising a new `type`: skipped when the seat can never discover it. */
function unmetHouse({ world, ctx, player, memo }: StatusRead, type: BuildingType): EntryStatus {
  return technologyReach(world, ctx, player, memo)?.house(type.typeId) === false ? 'skip' : 'unmet';
}

/** Whether the map still holds a live resource of `goodType` the seat knows of, once per good per
 *  decision. */
function liveResourceOnMap(
  world: World,
  ctx: SystemContext,
  player: number,
  goodType: number,
  live: Map<number, boolean>,
): boolean {
  const held = live.get(goodType);
  if (held !== undefined) return held;
  const found = anyLiveResource(world, goodType, knownResourceTest(world, ctx, player));
  live.set(goodType, found);
  return found;
}

/** Every step's status of every line of `order`, one decision's {@link entryStatus} answers. */
export function lineStatuses(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  order: BuildOrder,
  memo: DecisionMemo = decisionMemo(),
): LineStatuses {
  const statuses = new Map<BuildLineId, readonly EntryStatus[]>();
  for (let i = 0; i < order.lines.length; i++) {
    const line = order.lines[i];
    if (line === undefined) continue;
    statuses.set(
      line.id,
      line.steps.map((entry) => entryStatus(world, ctx, player, owned, entry, memo)),
    );
  }
  const heldCollectors = new Set<BuildOrderEntry>();
  for (let i = 0; i < order.lines.length; i++) {
    const line = order.lines[i];
    if (line === undefined) continue;
    for (let step = 0; step < line.steps.length; step++) {
      const entry = line.steps[step] as BuildOrderEntry;
      if (entry.kind !== 'collector' || entry.holdUntil === undefined) continue;
      if (statuses.get(line.id)?.[step] !== 'unmet') continue;
      if (stepHeld(world, ctx, player, owned, order, statuses, entry, memo)) heldCollectors.add(entry);
    }
  }
  return heldCollectors.size === 0 ? statuses : Object.assign(statuses, { heldCollectors });
}

/** Whether the seat owns no building `accept` takes, built or a site, below `target` on its chain that its
 *  map and its ground let rise: an upgrade step asking for more of the tier than the seat has buildings of the chain has
 *  nothing left to lift. */
export function nothingToUpgrade(
  world: World,
  ctx: SystemContext,
  owned: readonly Entity[],
  target: BuildingType,
  accept?: (e: Entity) => boolean,
): boolean {
  const index = contentIndex(ctx.content);
  for (const e of owned) {
    if (accept !== undefined && !accept(e)) continue;
    const type = index.buildings.get(world.get(e, Building).buildingType);
    if (type !== undefined && upgradesInto(index, type, target) && !upgradeBarred(world, ctx, e))
      return false;
  }
  return true;
}

/** The lowest-id built building `accept` takes that the seat can upgrade toward `target`; a site,
 *  including an in-flight upgrade, has `built < ONE` and is skipped, and so is one its map holds to its
 *  tier or whose next tier has no room. `owned` is canonical ascending, so the first hit is deterministic. */
export function upgradeCandidate(
  world: World,
  ctx: SystemContext,
  owned: readonly Entity[],
  target: BuildingType,
  accept?: (e: Entity) => boolean,
): Entity | null {
  const index = contentIndex(ctx.content);
  for (let i = 0; i < owned.length; i++) {
    const e = owned[i] as Entity;
    if (accept !== undefined && !accept(e)) continue;
    const building = world.get(e, Building);
    if (building.built < ONE || world.has(e, UnderConstruction)) continue;
    const type = index.buildings.get(building.buildingType);
    if (type !== undefined && upgradesInto(index, type, target) && !upgradeBarred(world, ctx, e)) return e;
  }
  return null;
}

function collectorCount(entry: Extract<BuildOrderEntry, { kind: 'collector' }>): number {
  return entry.count ?? 1;
}

/** Whether the seat stores the collector entry's `stockedAt` units of its good, or, with fewer than the
 *  entry's gatherers on it, still half of them, so a released post is not hired back at the next unit drawn. */
function collectorStocked(
  world: World,
  ctx: SystemContext,
  player: number,
  entry: Extract<BuildOrderEntry, { kind: 'collector' }>,
  goodType: number,
  holders: number,
): boolean {
  if (entry.stockedAt === undefined) return false;
  const line = holders >= collectorCount(entry) ? entry.stockedAt : Math.floor(entry.stockedAt / 2);
  return homeStockOf(world, ctx, player).units(goodType) >= line;
}

/** Whether `order` names a collector step for `goodId` and every one passes over as stocked
 *  ({@link collectorStocked}), with `holders` gathering the good: then even the good's base post goes. */
export function collectorGoodStocked(
  world: World,
  ctx: SystemContext,
  player: number,
  order: BuildOrder,
  goodId: string,
  goodType: number,
  holders: number,
): boolean {
  let named = false;
  for (const entry of orderSteps(order)) {
    if (entry.kind !== 'collector' || entry.good !== goodId) continue;
    if (!collectorStocked(world, ctx, player, entry, goodType, holders)) return false;
    named = true;
  }
  return named;
}

/**
 * The collector goods the lines have reached by `tick`, in line priority order, each with the most
 * gatherers a reached step asks for: a step is reached while every step before it in its line is
 * satisfied or skipped, a lane running beside the lines never holding it, as the executor holds a line on
 * its first unmet step, a locked one included. An unmet collector step whose `fromTick` lies ahead, or
 * whose hold holds it (`heldCollectors`), holds its line unreached. Reached state is re-derived each
 * decision, so a regressing earlier step drops a later collector and returns its holder to the pool until its
 * line re-reaches the step.
 */
export function collectorGoodsWanted(
  order: BuildOrder,
  statuses: LineStatuses,
  tick: number,
): ReadonlyMap<string, number> {
  const wanted = new Map<string, number>();
  const lines = linesByPriority(order);
  for (let j = 0; j < lines.length; j++) {
    const line = lines[j];
    if (line === undefined) continue;
    const lineStatus = statuses.get(line.id) ?? [];
    for (let i = 0; i < line.steps.length; i++) {
      const entry = line.steps[i] as BuildOrderEntry;
      if (isLaneEntry(entry)) continue;
      const status = lineStatus[i];
      if (entry.kind === 'collector' && status !== 'skip') {
        if (status === 'unmet' && (tick < (entry.fromTick ?? 0) || statuses.heldCollectors?.has(entry)))
          break;
        wanted.set(entry.good, Math.max(wanted.get(entry.good) ?? 0, collectorCount(entry)));
      }
      if (status === 'unmet') break;
    }
  }
  return wanted;
}

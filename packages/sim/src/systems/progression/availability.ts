import type { ContentSet, HouseWorks, JobEnablesKind, Recipe, TribeType } from '@open-northland/data';
import {
  AiControl,
  Building,
  buildTribes,
  MAX_PLAYERS,
  MapPermissions,
  mapPermission,
  ownerOf,
  PlayerPlacementRules,
  ProgressionRules,
  professionProgressionEnabled,
  ScriptUnlocks,
  SeatTribeUnlocks,
  Settler,
  scriptAllows,
  scriptEnables,
  TechnologyDiscoveries,
  technologyDiscovered,
  tribeUnlockedFor,
  type UnlockKind,
} from '../../components/index.js';
import { isTradeThreshold } from '../../core/content-index/progression.js';
import { buildingLevelOf, contentIndex } from '../../core/content-index.js';
import type { Component, Entity, World } from '../../ecs/world.js';
import { ownedBuildings } from '../ai-shared/seat-roster.js';
import type { ContentContext } from '../context.js';
import { houseNationOf } from '../readviews/house.js';
import { isOwnLevelAbove } from '../readviews/nation-towers.js';
import { keptTypeFor, raisedTypeFor } from '../readviews/stand-ins.js';
import { assignedWorkers } from '../stores/assigned-workers.js';
import { aliveTribeJobs } from './alive-jobs.js';
import { type HouseWorksProgress, seatWorksProgress } from './house-works.js';

export function buildingEnabled(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  tribe: number,
  buildingType: number,
): boolean {
  if (!typeAllowed(world, ctx, owner, tribe, 'house', buildingType)) return false;
  return houseDiscovered(world, ctx, owner, tribe, buildingType);
}

/** The part of {@link buildingEnabled} past the permission: a script line for the type, or for the one it
 *  stands in for ({@link keptTypeFor}), or the technology opens it. */
function houseDiscovered(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  tribe: number,
  buildingType: number,
): boolean {
  if (!professionProgressionEnabled(world)) return true;
  const kept = keptTypeFor(ctx.content, tribe, buildingType);
  return (
    scriptEnables(world, owner, tribe, 'house', buildingType) ||
    (kept !== undefined && scriptEnables(world, owner, tribe, 'house', kept)) ||
    tribeUnlockEnabled(world, ctx, tribe, 'house', buildingType, owner)
  );
}

/** Whether `owner` holds as many `buildingType` houses, sites included, as the type allows one seat. */
export function seatAtHouseLimit(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  buildingType: number,
): boolean {
  const limit = contentIndex(ctx.content).buildings.get(buildingType)?.maxPerPlayer;
  if (limit === undefined || owner === undefined) return false;
  let held = 0;
  for (const e of ownedBuildings(world, owner)) {
    if (world.get(e, Building).buildingType === buildingType) held++;
  }
  return held >= limit;
}

/** {@link buildingEnabled} for a house of `nation` raised to `buildingType` (its own type, or a tier above
 *  for an upgrade). A house of a set every nation shares (a wall, a wonder) has no nation: it is enabled
 *  for any nation its owner builds, or for an unowned house any nation with a building set. A type its owner
 *  already holds the most of ({@link seatAtHouseLimit}) is not. */
export function houseBuildEnabled(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  nation: number | undefined,
  buildingType: number,
): boolean {
  if (seatAtHouseLimit(world, ctx, owner, buildingType)) return false;
  if (nation !== undefined) return buildingEnabled(world, ctx, owner, nation, buildingType);
  const nations =
    owner === undefined
      ? contentIndex(ctx.content).looks.currentSetOfTribe.keys()
      : buildTribes(world, owner);
  for (const each of nations) {
    if (buildingEnabled(world, ctx, owner, each, buildingType)) return true;
  }
  return false;
}

/** Whether `nation` only keeps the houses of `buildingType` it is given, raising another type instead
 *  ({@link raisedTypeFor}), and the map says nothing of the type. It starts none, but one that stands still
 *  rises to it, and the map's computer puts a lost one up again. */
function keepsHouse(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  nation: number,
  buildingType: number,
): boolean {
  return (
    raisedTypeFor(ctx.content, nation, buildingType) !== undefined &&
    mapPermission(world, owner, nation, 'house', buildingType) === undefined
  );
}

/** Whether a standing house of `nation` may ever rise to `buildingType`: {@link typeAllowed}, or a type the
 *  nation only keeps ({@link keepsHouse}). */
export function houseRaiseAllowed(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  nation: number,
  buildingType: number,
): boolean {
  return (
    typeAllowed(world, ctx, owner, nation, 'house', buildingType) ||
    keepsHouse(world, ctx, owner, nation, buildingType)
  );
}

/** {@link houseBuildEnabled} for a house that already had its place: the tier a standing one rises to, or a
 *  map's own put up again. A type `nation` only keeps ({@link keepsHouse}) passes here too. */
export function houseRaiseEnabled(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  nation: number | undefined,
  buildingType: number,
): boolean {
  if (houseBuildEnabled(world, ctx, owner, nation, buildingType)) return true;
  return (
    nation !== undefined &&
    keepsHouse(world, ctx, owner, nation, buildingType) &&
    !seatAtHouseLimit(world, ctx, owner, buildingType) &&
    houseDiscovered(world, ctx, owner, nation, buildingType)
  );
}

export function goodEnabled(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  tribe: number,
  goodType: number,
): boolean {
  if (!typeAllowed(world, ctx, owner, tribe, 'good', goodType)) return false;
  if (!professionProgressionEnabled(world)) return true;
  return (
    scriptEnables(world, owner, tribe, 'good', goodType) ||
    tribeUnlockEnabled(world, ctx, tribe, 'good', goodType, owner)
  );
}

/**
 * Whether a standing workplace of the type may take a worker. Under a technology table the trade
 * itself is gated, so the house needs no discovery of its own; without one the house's unlock decides
 * (`PROGRESSION.md`).
 */
export function workplaceStaffable(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  tribe: number,
  buildingType: number,
): boolean {
  if (contentIndex(ctx.content).tribes.get(tribe)?.technology !== undefined) return true;
  return buildingEnabled(world, ctx, owner, tribe, buildingType);
}

function recipeOutputsEnabled(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  tribe: number,
  recipe: Recipe,
): boolean {
  for (const output of recipe.outputs) {
    if (!goodEnabled(world, ctx, owner, tribe, output.goodType)) return false;
  }
  return true;
}

/** Whether the workplace's owner has `recipe`'s products enabled for the operator's own tribe. Original
 *  behavior (read from the original's logic, unconfirmed against the running game): a product is
 *  enabled per worker, by `(player, that worker's tribe)`, never by the house's tribe. It is also a yard
 *  turn's whole start gate, since a vehicle is never a cycle and `canStartCycle` refuses it outright. */
export function operatorRecipeEnabled(
  world: World,
  ctx: ContentContext,
  building: Entity,
  operator: Entity,
  recipe: Recipe,
): boolean {
  return recipeOutputsEnabled(
    world,
    ctx,
    ownerOf(world, building),
    world.get(operator, Settler).tribe,
    recipe,
  );
}

/**
 * {@link recipeOutputsEnabled} for a gate that reads a whole workplace rather than one worker: enabled
 * for the tribe of any worker bound to it, or for the house's nation while nobody is. A house of a set
 * every nation shares has no recipe, so it has no nation to ask. A gate that knows its worker asks
 * {@link operatorRecipeEnabled} instead.
 */
export function workplaceRecipeEnabled(
  world: World,
  ctx: ContentContext,
  workplace: Entity,
  recipe: Recipe,
): boolean {
  const owner = ownerOf(world, workplace);
  const workers = assignedWorkers(world, workplace);
  if (workers.length === 0) {
    const nation = houseNationOf(ctx.content, world.get(workplace, Building));
    return nation !== undefined && recipeOutputsEnabled(world, ctx, owner, nation, recipe);
  }
  let refused: number | undefined;
  for (const worker of workers) {
    const tribe = world.tryGet(worker, Settler)?.tribe;
    if (tribe === undefined || tribe === refused) continue;
    if (recipeOutputsEnabled(world, ctx, owner, tribe, recipe)) return true;
    refused = tribe;
  }
  return false;
}

/** Every store {@link recipeOutputsEnabled} reads for a tribe with a technology table. */
const TECHNOLOGY_UNLOCK_STORES: readonly Component<unknown>[] = [
  ScriptUnlocks,
  MapPermissions,
  ProgressionRules,
  TechnologyDiscoveries,
  AiControl,
  PlayerPlacementRules,
  SeatTribeUnlocks,
];

/**
 * A number that changes whenever an unlock {@link recipeOutputsEnabled} reads for a tribe with a
 * technology table may have changed: the sum of those stores' generations, each monotonic. A tribe
 * without a table is gated by its alive trades, which this does not cover.
 */
export function technologyUnlockGeneration(world: World): number {
  return storesGeneration(world, TECHNOLOGY_UNLOCK_STORES);
}

/** Every store {@link typeAllowed} reads. */
const PERMISSION_STORES: readonly Component<unknown>[] = [ScriptUnlocks, MapPermissions];

/** A number that changes whenever a verdict of {@link typeAllowed} may have changed. */
export function permissionGeneration(world: World): number {
  return storesGeneration(world, PERMISSION_STORES);
}

function storesGeneration(world: World, stores: readonly Component<unknown>[]): number {
  let generation = 0;
  for (const store of stores) {
    generation += world.componentGeneration(store) + world.componentValueGeneration(store);
  }
  return generation;
}

/** One world's memoized unlock verdicts, valid while the content and the read stores' generation hold.
 *  Derived read state, never hashed or saved. */
interface UnlockVerdicts {
  content: ContentSet | null;
  generation: number;
  readonly verdicts: Map<number, boolean>;
}

const allowedVerdicts = new WeakMap<World, UnlockVerdicts>();
const technologyVerdicts = new WeakMap<World, UnlockVerdicts>();

const VERDICT_KINDS: readonly JobEnablesKind[] = ['job', 'house', 'good', 'vehicle'];
/** Tribe ids a packed verdict key holds; a larger id is answered unmemoized. */
const VERDICT_TRIBE_SLOTS = 256;
/** Owner slots: every player plus "no owner". */
const VERDICT_OWNER_SLOTS = MAX_PLAYERS + 1;

/** One number per (owner, tribe, kind, type), or null when an id falls outside the packed ranges. */
function verdictKey(
  owner: number | undefined,
  tribe: number,
  kind: JobEnablesKind,
  typeId: number,
): number | null {
  const ownerSlot = owner === undefined ? 0 : owner + 1;
  if (!Number.isInteger(ownerSlot) || ownerSlot < 0 || ownerSlot >= VERDICT_OWNER_SLOTS) return null;
  if (!Number.isInteger(tribe) || tribe < 0 || tribe >= VERDICT_TRIBE_SLOTS) return null;
  if (!Number.isSafeInteger(typeId) || typeId < 0) return null;
  const packed =
    ((typeId * VERDICT_KINDS.length + VERDICT_KINDS.indexOf(kind)) * VERDICT_TRIBE_SLOTS + tribe) *
      VERDICT_OWNER_SLOTS +
    ownerSlot;
  return Number.isSafeInteger(packed) ? packed : null;
}

/** `memo`'s verdicts for `world`, emptied when the content or `generation` moved since they were taken. */
function currentVerdicts(
  memo: WeakMap<World, UnlockVerdicts>,
  world: World,
  content: ContentSet,
  generation: number,
): Map<number, boolean> {
  let held = memo.get(world);
  if (held === undefined) {
    held = { content, generation, verdicts: new Map() };
    memo.set(world, held);
  } else if (held.content !== content || held.generation !== generation) {
    held.verdicts.clear();
    held.content = content;
    held.generation = generation;
  }
  return held.verdicts;
}

export function jobEnabled(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  tribe: number,
  jobType: number,
): boolean {
  if (!typeAllowed(world, ctx, owner, tribe, 'job', jobType)) return false;
  if (scriptEnables(world, owner, tribe, 'job', jobType)) return true;
  if (isForeignTrade(ctx, tribe, jobType)) return false;
  return !professionProgressionEnabled(world) || tribeUnlockEnabled(world, ctx, tribe, 'job', jobType, owner);
}

/**
 * Whether the tribe's tech tree opens the target for the owner. A tribe the owner has not unlocked
 * ({@link tribeUnlockedFor}) opens nothing; only a script line enables one of its items. Original
 * behavior (unconfirmed against the running game): at init a player gets enabled flags for its own
 * tribe alone. Under a technology table the player's discoveries decide, which the discovery system
 * records at the end of every tick's commands, missions and work: a job with no `needforjob` row and a
 * good no job produces are open from the start (reading of the original's per-player init), for a
 * computer seat as for a human. Without the table the trades the tribe holds alive decide.
 */
function tribeUnlockEnabled(
  world: World,
  ctx: ContentContext,
  tribe: number,
  kind: JobEnablesKind,
  targetId: number,
  owner?: number,
): boolean {
  // A technology tribe's verdict reads only the stores technologyUnlockGeneration sums; a vehicle and a
  // tribe without a table read the alive trades, which that number does not cover.
  const key = verdictKey(owner, tribe, kind, targetId);
  if (
    key === null ||
    kind === 'vehicle' ||
    contentIndex(ctx.content).tribes.get(tribe)?.technology === undefined
  )
    return tribeUnlockVerdict(world, ctx, tribe, kind, targetId, owner);
  const verdicts = currentVerdicts(technologyVerdicts, world, ctx.content, technologyUnlockGeneration(world));
  let verdict = verdicts.get(key);
  if (verdict === undefined) {
    verdict = tribeUnlockVerdict(world, ctx, tribe, kind, targetId, owner);
    verdicts.set(key, verdict);
  }
  return verdict;
}

function tribeUnlockVerdict(
  world: World,
  ctx: ContentContext,
  tribe: number,
  kind: JobEnablesKind,
  targetId: number,
  owner?: number,
): boolean {
  if (!tribeUnlockedFor(world, owner, tribe)) return false;
  if (kind !== 'vehicle' && technologyDiscovered(world, owner, tribe, kind, targetId)) return true;
  const definition = contentIndex(ctx.content).tribes.get(tribe);
  if (definition?.technology !== undefined && kind !== 'vehicle') {
    if (kind === 'house') {
      const requirement = definition.technology.houses.find((r) => r.house === targetId);
      // Works belong to a person, so only their recorded discovery opens a house that waits for some.
      return (
        requirement === undefined ||
        openedByHouse(world, ctx, owner, tribe, requirement) ||
        (requirement.works.length === 0 &&
          requirement.jobs.every((id) => jobEnabled(world, ctx, owner, tribe, id)) &&
          requirement.goods.every((id) => goodEnabled(world, ctx, owner, tribe, id)))
      );
    }
    if (kind === 'job' && !needsExperienceForJob(definition, targetId)) return true;
    return kind === 'good' && !definition.jobEnables.some((e) => e.kind === kind && e.targetId === targetId);
  }
  const enablingJobs = contentIndex(ctx.content).enablingJobsByTribe.get(tribe)?.get(kind)?.get(targetId);
  if (enablingJobs === undefined) return true;

  const trades = aliveTribeJobs(world, owner).get(tribe);
  if (trades === undefined) return false; // the tribe holds no trade at all
  for (const jobType of enablingJobs) {
    if (trades.has(jobType)) return true;
  }
  return false;
}

/** One row of a tribe's technology table: what a house waits for. */
type HouseRequirement = NonNullable<TribeType['technology']>['houses'][number];

/** Whether a house that opens `requirement`'s house with it (`openedBy`) is itself discovered for `owner`. */
export function openedByHouse(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  tribe: number,
  requirement: HouseRequirement,
): boolean {
  if (requirement.openedBy === undefined) return false;
  for (const opener of requirement.openedBy)
    if (buildingEnabled(world, ctx, owner, tribe, opener)) return true;
  return false;
}

function needsExperienceForJob(definition: TribeType, jobType: number): boolean {
  return definition.jobRequirements.some((row) => row.targetId === jobType && isTradeThreshold(row));
}

/**
 * Whether other nations discover `jobType` while the technology table of `tribe` has no row for it: its own
 * people take such a trade up only where a map's script enables it. The `allowjob` line stays for the ones a
 * map places, as the brewers of the nations that dry spices. Our rule.
 */
export function isForeignTrade(ctx: ContentContext, tribe: number, jobType: number): boolean {
  const index = contentIndex(ctx.content);
  if (!index.discoveredTrades.has(jobType)) return false;
  const definition = index.tribes.get(tribe);
  return definition?.technology !== undefined && !needsExperienceForJob(definition, jobType);
}

/**
 * Whether the tribe's tech tree keeps a job closed until someone discovers it: under a technology table
 * a job with a `needforjob` threshold, otherwise one a `jobEnablesJob` edge opens. Every other job, the
 * life stages and the civilian among them, is open from the start, so discovering it is no news.
 */
export function jobAwaitsDiscovery(ctx: ContentContext, tribe: number, jobType: number): boolean {
  const index = contentIndex(ctx.content);
  const definition = index.tribes.get(tribe);
  if (definition === undefined) return false;
  if (definition.technology !== undefined) return needsExperienceForJob(definition, jobType);
  return index.enablingJobsByTribe.get(tribe)?.get('job')?.has(jobType) ?? false;
}

/** A script's `Allow*` overrides authored bans; otherwise the map's permission table, then the tribe's
 *  initial allow table, is authoritative. `Enable*` never lifts a ban (reading: the original
 *  requires the allowed flag beside the enabled one). A type a nation raises instead of one it only keeps
 *  follows the lines for that one where the map names none for it ({@link keptTypeFor}, our rule), and a
 *  level it alone has a ban of the level under it ({@link isOwnLevelAbove}, our rule). */
export function typeAllowed(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  tribe: number,
  kind: UnlockKind,
  typeId: number,
): boolean {
  const key = verdictKey(owner, tribe, kind, typeId);
  if (key === null) return typeVerdict(world, ctx, owner, tribe, kind, typeId);
  const verdicts = currentVerdicts(allowedVerdicts, world, ctx.content, permissionGeneration(world));
  let verdict = verdicts.get(key);
  if (verdict === undefined) {
    verdict = typeVerdict(world, ctx, owner, tribe, kind, typeId);
    verdicts.set(key, verdict);
  }
  return verdict;
}

/** What the map says of the type for the seat, a script's line over the map's own; undefined for nothing. */
function mapLine(
  world: World,
  owner: number | undefined,
  tribe: number,
  kind: UnlockKind,
  typeId: number,
): boolean | undefined {
  return scriptAllows(world, owner, tribe, kind, typeId)
    ? true
    : mapPermission(world, owner, tribe, kind, typeId);
}

function typeVerdict(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  tribe: number,
  kind: UnlockKind,
  typeId: number,
): boolean {
  const own = mapLine(world, owner, tribe, kind, typeId);
  if (own !== undefined) return own;
  const kept = kind === 'house' ? keptTypeFor(ctx.content, tribe, typeId) : undefined;
  const below = kind === 'house' ? contentIndex(ctx.content).buildingLevelBelow.get(typeId) : undefined;
  // The ban first: few maps have one, and the other test reads every look.
  if (
    below !== undefined &&
    mapLine(world, owner, tribe, kind, below) === false &&
    isOwnLevelAbove(ctx.content, tribe, typeId, below)
  )
    return false;
  return (
    (kept === undefined ? undefined : mapLine(world, owner, tribe, kind, kept)) ??
    contentIndex(ctx.content).tribes.get(tribe)?.permissions?.[kind].includes(typeId) ??
    true
  );
}

/** Whether a tribe may have a job, house or good at all, and whether `owner` has unlocked it yet. */
export interface UnlockStatus {
  allowed: boolean;
  enabled: boolean;
  /** A house the seat already owns the most of ({@link seatAtHouseLimit}), enabled or not. */
  atLimit?: true;
  /** An upgrade tier `allowed` refuses that a standing house still rises to ({@link keepsHouse}); `enabled`
   *  then says whether it may by now. */
  upgradeOnly?: true;
  /** A trade only other nations take up ({@link isForeignTrade}): nothing the seat discovers opens it, though a
   *  script's line may. */
  foreign?: true;
  enablingJobs: number[];
  requiredJobs: number[];
  /** Each good the house still waits on, with the jobs whose work discovers it. */
  requiredGoods: { good: number; jobs: number[] }[];
  /** The works the house still waits on: the trades they are done in and how far the seat's best person is. */
  requiredWorks: (HouseWorksProgress & { jobs: number[] })[];
  /** The houses the seat may have whose discovery opens this one too, whatever it still waits on. */
  openedBy?: number[];
}

export function unlockStatus(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  tribe: number,
  kind: UnlockKind,
  typeId: number,
): UnlockStatus {
  const allowed = typeAllowed(world, ctx, owner, tribe, kind, typeId);
  const upgradeOnly =
    kind === 'house' &&
    !allowed &&
    buildingLevelOf(contentIndex(ctx.content), typeId) > 0 &&
    keepsHouse(world, ctx, owner, tribe, typeId);
  const enabled = upgradeOnly
    ? houseDiscovered(world, ctx, owner, tribe, typeId)
    : kind === 'house'
      ? buildingEnabled(world, ctx, owner, tribe, typeId)
      : kind === 'good'
        ? goodEnabled(world, ctx, owner, tribe, typeId)
        : jobEnabled(world, ctx, owner, tribe, typeId);
  const house =
    kind === 'house'
      ? contentIndex(ctx.content)
          .tribes.get(tribe)
          ?.technology?.houses.find((r) => r.house === typeId)
      : undefined;
  const enablers = contentIndex(ctx.content).enablingJobsByTribe.get(tribe);
  const openers = house?.openedBy?.filter((id) => typeAllowed(world, ctx, owner, tribe, 'house', id)) ?? [];
  return {
    requiredJobs: house?.jobs.filter((id) => !jobEnabled(world, ctx, owner, tribe, id)) ?? [],
    requiredGoods:
      house?.goods
        .filter((id) => !goodEnabled(world, ctx, owner, tribe, id))
        .map((good) => ({ good, jobs: [...(enablers?.get('good')?.get(good) ?? [])] })) ?? [],
    requiredWorks: enabled
      ? []
      : (house?.works ?? []).flatMap((works) => worksLeft(world, ctx, owner, tribe, works)),
    allowed,
    enabled,
    ...(openers.length > 0 ? { openedBy: openers } : {}),
    ...(kind === 'house' && seatAtHouseLimit(world, ctx, owner, typeId) ? { atLimit: true as const } : {}),
    ...(upgradeOnly ? { upgradeOnly } : {}),
    ...(kind === 'job' && isForeignTrade(ctx, tribe, typeId) ? { foreign: true as const } : {}),
    enablingJobs: [...(enablers?.get(kind)?.get(typeId) ?? [])],
  };
}

/** `works` as {@link UnlockStatus.requiredWorks} lists them, empty once one person has done them all. */
function worksLeft(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  tribe: number,
  works: HouseWorks,
): UnlockStatus['requiredWorks'] {
  const { current, required } = seatWorksProgress(world, ctx, owner, tribe, works);
  if (current >= required) return [];
  const tracks = contentIndex(ctx.content).jobExperience;
  const jobs = works.experienceTypes.flatMap((track) => tracks.get(track)?.jobType ?? []);
  return [{ jobs: [...new Set(jobs)], current, required }];
}

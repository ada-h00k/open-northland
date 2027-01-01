import {
  BUILDING_KIND,
  type BuildingType,
  type ContentSet,
  footprintCellDx,
  hexDistanceBetween,
} from '@open-northland/data';
import { Building } from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import type { HalfCellNode } from '../../../../nav/halfcell.js';
import { HALF_ROW_PX, NODE_STEP_PX } from '../../../../nav/node-circle.js';
import { NO_COMPONENT, type NodeId, type TerrainGraph } from '../../../../nav/terrain/index.js';
import type { SpotAcceptor } from '../../../ai-shared/building-spot.js';
import { buildingTypeByContentId, tiersAtOrAbove } from '../../../ai-shared/content-lookup.js';
import { colonyOverflow, everyBuildingOf } from '../../../ai-shared/home-roster.js';
import { anchorCentroid, anchorNodeOf, bestRingNode, towardNode } from '../../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../../context.js';
import { houseFootprintOf } from '../../../footprint/geometry.js';
import { placementBlockerGrid } from '../../../footprint/placement/blocker-grid.js';
import { typeAllowed } from '../../../progression/index.js';
import { placingHouse } from '../../../readviews/index.js';
import { SectorGrid } from '../../../wildlife/building-sectors.js';
import { wildGround } from '../../../wildlife/trail-survey.js';
import { seatBaseLand } from '../../base.js';
import { rememberedBuildings } from '../../knowledge/intel/index.js';
import { technologyReach } from '../../technology/reach.js';
import type { SiteSearch } from '../decision.js';
import { FIRST_BAKERY } from '../order/default-order.js';
import type { PlaceEntry } from '../order/entries.js';
import { overflowBuildReachNodes } from '../order/limits.js';
import { seatNationPlay, seatTuning } from '../order/seat-order.js';
import { type SpotBound, searchCentre } from './affinity.js';
import { scriptedFrontLine } from './front.js';
import { grassBound, grassBoundEntry } from './grass-reserve.js';
import { hasPlot, offNodes, seatSpotAcceptor, zoneNodes } from './plots.js';
import { type BuildReach, buildReach } from './reach.js';
import { baseWalkTest } from './spot-walk.js';

/** A placement that exists to serve something beside it, a workshop an `unlessWithin` entry supplies or
 *  the ships a `shore` workshop launches, a {@link grassBoundEntry} the list can go on without, or one a
 *  seat short of ground lets go (`yieldsRoom`): its line passes it over when no spot is found. */
export function placementPassesOver(
  ctx: SystemContext,
  entry: PlaceEntry,
  tribe: number | undefined,
): boolean {
  if (entry.yieldsRoom === true || entry.unlessWithin !== undefined) return true;
  if (entry.near?.some((a) => a.kind === 'shore') ?? false) return true;
  return entry.essential !== true && grassBoundEntry(ctx, entry, tribe);
}

/** How far past a field farm's field radius a home keeps off the farm's anchor, in Manhattan nodes
 *  (authored, owner ruling: room beside the grain farm stays for the mill and the animal farm that use its
 *  grain, and beside the mill for the bakery): about one workshop's footprint beyond the fields. */
export const HOME_FARM_MARGIN_NODES = 6;

/** How far a home's search centre moves off the base anchor, away from the seat's field farms, in
 *  Manhattan nodes (authored, owner ruling: the homes go up on the other side of the base from the farm
 *  and need to stand beside nothing): a little over a third of the build reach, so the homes stay close. */
export const HOME_FAR_SIDE_PUSH_NODES = 12;

const fieldRadiusCache = new WeakMap<ContentSet, ReadonlyMap<number, number>>();

/** The building types that sow fields (a `produces` good with a `farming` block: the grain farm, the herb
 *  hut), with their widest field radius. */
function fieldRadiusByType(content: ContentSet): ReadonlyMap<number, number> {
  let radii = fieldRadiusCache.get(content);
  if (radii === undefined) {
    const index = contentIndex(content);
    const built = new Map<number, number>();
    for (const type of content.buildings) {
      for (const good of type.produces) {
        const radius = index.goods.get(good)?.farming?.fieldRadius;
        if (radius !== undefined) built.set(type.typeId, Math.max(radius, built.get(type.typeId) ?? 0));
      }
    }
    radii = built;
    fieldRadiusCache.set(content, radii);
  }
  return radii;
}

/** The seat's field farms, sites included, with their anchors and field radii. */
function fieldFarms(
  world: World,
  ctx: SystemContext,
  owned: readonly Entity[],
): { readonly e: Entity; readonly node: HalfCellNode; readonly radius: number }[] {
  const radii = fieldRadiusByType(ctx.content);
  const farms: { e: Entity; node: HalfCellNode; radius: number }[] = [];
  if (radii.size === 0) return farms;
  for (const e of owned) {
    const radius = radii.get(world.get(e, Building).buildingType);
    const node = radius === undefined ? null : anchorNodeOf(world, e);
    if (radius !== undefined && node !== null) farms.push({ e, node, radius });
  }
  return farms;
}

/** Where a home without affinities, or an `amongHomes` entry, looks (owner ruling): its search centre
 *  pushed {@link HOME_FAR_SIDE_PUSH_NODES} from `anchor` away from the centroid of the seat's field farms,
 *  and `nearFarm`, which says whether a node lies within a farm's field radius plus
 *  {@link HOME_FARM_MARGIN_NODES}. Null while the seat has no field farm. */
function homeFarSide(
  world: World,
  farms: ReturnType<typeof fieldFarms>,
  anchor: HalfCellNode,
): { readonly centre: HalfCellNode; readonly nearFarm: (x: number, y: number) => boolean } | null {
  const farm = anchorCentroid(
    world,
    farms.map((f) => f.e),
  );
  if (farm === null) return null;
  const away = { hx: 2 * anchor.hx - farm.hx, hy: 2 * anchor.hy - farm.hy };
  return {
    centre: towardNode(anchor, away, HOME_FAR_SIDE_PUSH_NODES),
    nearFarm: (x, y) => {
      for (let i = 0; i < farms.length; i++) {
        const f = farms[i];
        if (f === undefined) continue;
        const distance = Math.abs(f.node.hx - x) + Math.abs(f.node.hy - y);
        if (distance <= f.radius + HOME_FARM_MARGIN_NODES) return true;
      }
      return false;
    },
  };
}

/** How far around a `room` placement the buildings it names land, in Manhattan nodes (authored): the
 *  mill, bakery and well searches grow outward from the farm, and this diamond of 545 nodes holds the
 *  reserved zones of the farm and its chain (443 nodes on the default content) with the gaps between. */
export const CHAIN_ROOM_RADIUS_NODES = 16;

/** How many nodes of free ground a `room` spot lacks per ring of distance it costs (authored): about a
 *  well's reserved zone, so a spot a few rings farther out with room for one more workshop wins. */
export const ROOM_SHORTFALL_NODES_PER_RING = 16;

/** The most rings a `room` spot's shortfall costs (authored): a crowded seat still keeps its farm within
 *  about one chain's radius of the nearest roomy spot rather than across the map. */
export const ROOM_SHORTFALL_MAX_RINGS = 12;

/** How many rings a spot pulled toward a deposit pays for standing within {@link CHAIN_ROOM_RADIUS_NODES}
 *  of a field farm (authored, owner ruling: a mason or potter beside the farm leaves no room for its
 *  chain): a deposit spot a few rings off still beats taking that ground. */
export const FARM_ROOM_RESOURCE_PENALTY_RINGS = 6;

/** The rings a spot costs on top of its distance from the walk's centre. */
type SpotCost = (x: number, y: number) => number;

/** The reserved nodes of the type's footprint, the anchor alone for a type with none. */
function reservedNodes(ctx: SystemContext, typeId: number, tribe: number): number {
  return Math.max(
    1,
    houseFootprintOf(ctx.content, placingHouse(ctx.content, typeId, tribe))?.reserved.length ?? 0,
  );
}

/**
 * The cost in rings of a `room` entry's spot: the free ground within {@link CHAIN_ROOM_RADIUS_NODES}
 * (buildable, no obstacle or building zone on it) short of the reserved zones of the building and every
 * one its `room` names, per {@link ROOM_SHORTFALL_NODES_PER_RING}, at most
 * {@link ROOM_SHORTFALL_MAX_RINGS}. Null for an entry with no `room`. Free nodes are summed by row
 * prefixes built on first use, so a spot costs one span per row of the diamond. Read only on accepted
 * spots and within one search, since the placement grid is live.
 */
function roomPenalty(
  { world, ctx, terrain, tribe }: SiteSearch,
  type: BuildingType,
  entry: PlaceEntry,
): SpotCost | null {
  if (entry.room === undefined) return null;
  let need = reservedNodes(ctx, type.typeId, tribe);
  for (const id of entry.room) {
    const named = buildingTypeByContentId(ctx.content, id);
    if (named !== undefined) need += reservedNodes(ctx, named.typeId, tribe);
  }
  const grid = placementBlockerGrid(world, ctx.content, terrain);
  const { width, height } = terrain;
  const rows = new Map<number, Int32Array>();
  const freeRow = (y: number): Int32Array => {
    let prefix = rows.get(y);
    if (prefix !== undefined) return prefix;
    prefix = new Int32Array(width + 1);
    for (let x = 0; x < width; x++) {
      const slot = y * width + x;
      const free =
        terrain.isBuildable(terrain.nodeAt(x, y)) &&
        (grid.obstacle[slot] ?? 0) === 0 &&
        (grid.buildingZone[slot] ?? 0) === 0;
      prefix[x + 1] = (prefix[x] ?? 0) + (free ? 1 : 0);
    }
    rows.set(y, prefix);
    return prefix;
  };
  const radius = CHAIN_ROOM_RADIUS_NODES;
  return (x, y) => {
    let free = 0;
    for (let dy = -radius; dy <= radius; dy++) {
      const cy = y + dy;
      if (cy < 0 || cy >= height) continue;
      const span = radius - Math.abs(dy);
      const lo = Math.max(0, x - span);
      const hi = Math.min(width - 1, x + span);
      if (lo > hi) continue;
      const prefix = freeRow(cy);
      free += (prefix[hi + 1] ?? 0) - (prefix[lo] ?? 0);
    }
    const short = need - free;
    return short <= 0
      ? 0
      : Math.min(ROOM_SHORTFALL_MAX_RINGS, Math.ceil(short / ROOM_SHORTFALL_NODES_PER_RING));
  };
}

/** How far (map points, between anchors) an `outskirts` building keeps from every other (authored): well off
 *  the town, some two houses' width of open ground between them. */
export const OUTSKIRTS_GAP_NODES = 24;
/** How far the seat's later buildings keep from its hunters' houses (authored). */
export const HUNTERS_GROUND_NODES = 20;
/** The rings an `outskirts` spot pays for each map point it lacks of that gap (authored): several times the way
 *  that one point farther out costs it. */
const OUTSKIRTS_SHORTFALL_RINGS = 8;
/** The rings any other building's spot pays inside {@link HUNTERS_GROUND_NODES} of one of the seat's hunters' houses (authored): the
 *  town grows to its other sides first, and round the house when they are full. */
const HUNTERS_GROUND_PENALTY_RINGS = 16;
/** The share of the ground round an `outskirts` spot, in percent, that is wild where its hunters have all the
 *  room they need, and the rings a spot with none of it pays (authored). */
const ENOUGH_WILD_PCT = 30;
const TOWN_ROUND_MAX_RINGS = 60;

/** The buildings the seat knows of: its own, and those of others it has seen. */
function knownBuildings({ world, terrain, player }: SiteSearch): SectorGrid {
  const known = new SectorGrid(terrain);
  for (const e of everyBuildingOf(world, player)) {
    const node = anchorNodeOf(world, e);
    if (node !== null) known.put(e, node.hx, node.hy);
  }
  for (const seen of rememberedBuildings(world, player)) known.put(seen.entity, seen.hx, seen.hy);
  return known;
}

/** The cost in rings of an `outskirts` entry's spot in the `known` town: what it lacks of {@link OUTSKIRTS_GAP_NODES}, and
 *  {@link TOWN_ROUND_MAX_RINGS} by what it lacks of {@link ENOUGH_WILD_PCT}. More wild ground than that earns
 *  nothing, or a small town's middle, wild all round, would beat its edge. */
function townPenalty(terrain: TerrainGraph, known: SectorGrid): SpotCost {
  const wildPct = wildGround(terrain, known);
  return (x, y) => {
    const gap = known.nearestWithin(x, y, OUTSKIRTS_GAP_NODES) ?? OUTSKIRTS_GAP_NODES;
    const lacks = Math.max(0, ENOUGH_WILD_PCT - wildPct(x, y));
    return (
      OUTSKIRTS_SHORTFALL_RINGS * (OUTSKIRTS_GAP_NODES - gap) +
      Math.ceil((TOWN_ROUND_MAX_RINGS * lacks) / ENOUGH_WILD_PCT)
    );
  };
}

/** The cost in rings of building on the ground beside the seat's hunters' houses. Null for a seat with none
 *  and for a hunters' house itself, which pays for every building beside it. */
function huntersGroundPenalty({ world, ctx, owned }: SiteSearch, type: BuildingType): SpotCost | null {
  if (type.game !== undefined) return null;
  const { buildings } = contentIndex(ctx.content);
  const houses: HalfCellNode[] = [];
  for (const e of owned) {
    if (buildings.get(world.get(e, Building).buildingType)?.game === undefined) continue;
    const node = anchorNodeOf(world, e);
    if (node !== null) houses.push(node);
  }
  if (houses.length === 0) return null;
  return (x, y) =>
    houses.some((h) => hexDistanceBetween(h.hx, h.hy, x, y) < HUNTERS_GROUND_NODES)
      ? HUNTERS_GROUND_PENALTY_RINGS
      : 0;
}

/** What a spot's ground must be: anything, sowable under the whole footprint, or with free sowable ground
 *  within {@link GRASS_BESIDE_NODES} on its own land. */
type GroundRule = 'any' | 'on' | 'beside';

/** Every reserved footprint cell must be sowable ground. Approximation: "the farm stands on grass" is
 *  encoded as the reserved zone on `plantable` terrain (the original's `biocanplanton` class); the
 *  surrounding field ring is not pre-checked, since sowing already skips barren nodes. */
export function footprintOnGrass(
  ctx: SystemContext,
  terrain: TerrainGraph,
  type: BuildingType,
  tribe: number,
  x: number,
  y: number,
): boolean {
  const footprint = houseFootprintOf(ctx.content, placingHouse(ctx.content, type.typeId, tribe));
  if (footprint === undefined) return terrain.isPlantable(terrain.nodeAt(x, y));
  for (const c of footprint.reserved) {
    const cx = x + footprintCellDx(y, c);
    const cy = y + c.dy;
    if (!terrain.inBounds(cx, cy) || !terrain.isPlantable(terrain.nodeAt(cx, cy))) return false;
  }
  return true;
}

/**
 * The legal node inside the seat's {@link BuildReach} nearest over the ground to {@link searchCentre} (of least
 * mean distance to its affinities where it has several, {@link pullDistance}) plus the pull toward `anchor`, or
 * null to stall the entry. The reach radius and the pull are the seat's
 * archetype's ({@link seatTuning}), `BUILD_SEARCH_MAX_RADIUS_NODES` and `HQ_PULL_DIVISOR_NODES` on the
 * standard one, and an archetype keeping to its own land bounds every search to the base's land
 * component. The ring budget is twice the reach radius, so a centre inside one building's disc reaches every
 * node of that disc. An `unlessWithin` entry's spot must lie within that radius of the building it serves, or
 * a well would go up that serves nothing, and a `shore` entry's close enough to its ship water for the ship
 * yard. A home with no affinity, and an `amongHomes` entry, searches from the far side of the base from the
 * seat's field farms and takes a spot near one only when nothing else is left ({@link homeFarSide}); a
 * deposit-pulled spot pays {@link FARM_ROOM_RESOURCE_PENALTY_RINGS} beside a farm. A `room` entry's spot
 * pays for the free ground it lacks around it ({@link roomPenalty}), an `outskirts` entry's for the buildings
 * near it and on the ground around it ({@link townPenalty}), any other's for the ground beside a hunters' house
 * ({@link huntersGroundPenalty}).
 *
 * An affinity pull that finds nothing yields to the same search from `anchor` (authored): a
 * settlement wider than the fan keeps room on its far side that the pulled centre never reaches, and a
 * barracks or a mint anywhere in it beats a list stalled for half an hour. While `reserveGrass`
 * (`grassReserved`) both searches run off the grass first for a building that does not need it, so
 * the grass stays for the list's grass buildings, and take grass only when no other ground is left in
 * reach. When nothing in reach takes an entry with no spot bound, the pulled search runs once more
 * over the wider {@link overflowBuildReachNodes}, on the base's own
 * land component only, since the wider reach can
 * span a strait the builders cannot walk. Every search takes only a spot a fair walk from the base door
 * ({@link baseWalkTest}), never one across a river that is near only as the crow flies.
 *
 * On a seat with forecast scripted attacks every search first keeps behind its tower line
 * ({@link scriptedFrontLine}, owner ruling: the town's buildings go behind the towers, never in front of
 * them toward the attacks), and only a seat with no room left behind it places beyond.
 *
 * A nation keeping its first bakery's ground ({@link keptBakeryGround}) spares it in each of those searches
 * and takes it only when they find no other.
 */
export function placementSpot(
  search: SiteSearch,
  type: BuildingType,
  entry: PlaceEntry,
): HalfCellNode | null {
  const { world, ctx, terrain, player, owned, tribe } = search;
  const line = scriptedFrontLine(world, ctx, player, owned);
  // One acceptor for every pass: a later one re-walks the nodes an earlier one judged.
  const acceptor = seatSpotAcceptor(world, ctx, terrain, player, type.typeId, tribe);
  const kept = keptBakeryGround(search, type);
  const spot = (front: SpotBound, ground: KeptGround | null) => {
    const legal =
      ground === null
        ? acceptor
        : offNodes(ctx, terrain, acceptor, placingHouse(ctx.content, type.typeId, tribe), ground.nodes);
    return boundedSpot(search, type, entry, legal, front, ground);
  };
  const sparing = (front: SpotBound) => (kept === null ? null : spot(front, kept)) ?? spot(front, null);
  if (line === null) return sparing(null);
  return sparing((x, y) => !line.beyond(x, y)) ?? sparing(null);
}

/** What every ring walk of one placement keeps to. */
interface SpotRules {
  readonly type: BuildingType;
  readonly acceptor: SpotAcceptor;
  /** The pull toward the anchor and off the ground beside a farm ({@link anchorPull}), toward the affinities
   *  ({@link pullDistance}) and off the hunters' ground ({@link huntersGroundPenalty}). */
  readonly pull: SpotCost;
  /** The {@link roomPenalty} or {@link townPenalty}, which only an accepted spot may be asked for. */
  readonly room: SpotCost | null;
  readonly walkable: SpotBound;
}

/** One ring walk of a placement: where it fans from, how far, and the ground it takes. */
interface SpotWalk {
  readonly reach: BuildReach;
  readonly centre: HalfCellNode;
  readonly fan: number;
  readonly within: SpotBound;
  readonly land: SpotBound;
  readonly ground: GroundRule;
  readonly spareGrass: boolean;
}

/** {@link placementSpot} with every spot also inside `front`, or anywhere for null, `acceptor` keeping it
 *  off the `kept` ground if any. */
function boundedSpot(
  search: SiteSearch,
  type: BuildingType,
  entry: PlaceEntry,
  acceptor: SpotAcceptor,
  front: SpotBound,
  kept: KeptGround | null,
): HalfCellNode | null {
  const { world, ctx, terrain, player, owned, anchor, tribe } = search;
  const tuning = seatTuning(world, player);
  const settlement = buildReach(world, owned, anchor, tuning.reachNodes);
  const target = searchCentre(search, type, entry, settlement, acceptor);
  if (target === null) return null;
  const { within } = target;
  const home = seatBaseLand(world, ctx, terrain, player);
  if (tuning.homeLandOnly && home === NO_COMPONENT) return null;
  // A home stays off the field farms' ground and leans to the far side of the base from them: each
  // search first runs without the ground near a farm and takes it only when nothing else is left. A spot
  // pulled toward a deposit pays a few rings for the ground beside a farm that its chain will want.
  const affinities = entry.near ?? [];
  const amongHomes =
    entry.amongHomes === true || (type.kind === BUILDING_KIND.home && affinities.length === 0);
  const deposit = affinities.some((a) => a.kind === 'resource');
  const farms = amongHomes || deposit ? fieldFarms(world, ctx, owned) : [];
  const farSide = amongHomes ? homeFarSide(world, farms, anchor) : null;
  let centre = farSide === null ? target.centre : settlement.clamp(farSide.centre);
  // The mill stands halfway between its farm and the bakery's ground, so neither haul is long.
  if (kept !== null && type.id === BAKERY_MILL)
    centre = { hx: (centre.hx + kept.spot.hx) >> 1, hy: (centre.hy + kept.spot.hy) >> 1 };
  const offAnchor = anchorPull(anchor, tuning.hqPullDivisorNodes, deposit ? farms : []);
  const costs = [offAnchor, pullDistance(centre, target.pulls), huntersGroundPenalty(search, type)].filter(
    (cost) => cost !== null,
  );
  const known = entry.outskirts === true ? knownBuildings(search) : null;
  const rules: SpotRules = {
    type,
    acceptor,
    pull: summed(costs),
    room: roomPenalty(search, type, entry) ?? (known === null ? null : townPenalty(terrain, known)),
    walkable: baseWalkTest(world, ctx, terrain, player),
  };
  const onHomeLand = (x: number, y: number) => terrain.componentOf(terrain.nodeAt(x, y)) === home;
  const anyLand = bothBounds(tuning.homeLandOnly ? onHomeLand : null, front);
  const offFarms = farSide === null ? null : bothBounds(anyLand, (x, y) => !farSide.nearFarm(x, y));
  const farFirst = (walk: (land: SpotBound) => HalfCellNode | null) =>
    offFarms === null ? walk(anyLand) : (walk(offFarms) ?? walk(anyLand));
  // A `plantable` entry stands on the grass where it fits, else beside it.
  const ground: GroundRule = entry.ground === 'plantable' ? 'on' : 'any';
  const onOrBeside = (walk: (rule: GroundRule) => HalfCellNode | null) =>
    walk(ground) ?? (ground === 'on' ? walk('beside') : null);
  const fan = 2 * tuning.reachNodes;
  const inReach = (land: SpotBound, rule: GroundRule, spareGrass: boolean) => {
    const from = (at: HalfCellNode) =>
      spotAround(search, rules, {
        reach: settlement,
        centre: at,
        fan,
        within,
        land,
        ground: rule,
        spareGrass,
      });
    return from(centre) ?? (centre.hx === anchor.hx && centre.hy === anchor.hy ? null : from(anchor));
  };
  // Ground off the grass amid the houses is worth less to an `outskirts` entry than grass out of the town.
  const outOfTown: SpotBound =
    known === null ? null : (x, y) => !known.anyWithin(x, y, OUTSKIRTS_GAP_NODES - 1);
  const offGrass =
    search.reserveGrass && !grassBound(ctx.content, type, tribe, entry)
      ? farFirst((land) => inReach(bothBounds(land, outOfTown), ground, true))
      : null;
  if (offGrass !== null) return offGrass;
  const found = farFirst((land) => onOrBeside((rule) => inReach(land, rule, false)));
  // A bounded entry's disc already lies in the usual reach, so only an unbounded one overflows.
  if (found !== null || within !== null) return found;
  if (home === NO_COMPONENT) return null;
  const overflowNodes = overflowBuildReachNodes(tuning.reachNodes);
  const overflow = buildReach(world, owned, anchor, overflowNodes);
  return farFirst((land) =>
    onOrBeside((rule) =>
      spotAround(search, rules, {
        reach: overflow,
        centre,
        fan: 2 * overflowNodes,
        within: onHomeLand,
        land,
        ground: rule,
        spareGrass: false,
      }),
    ),
  );
}

const BAKERY = 'work_bakery_00';
const BAKERY_FARM = 'work_farm_00';
const BAKERY_MILL = 'work_mill_00';

/** Ground left free for a building still to come: the spot it would take and its zone there. */
interface KeptGround {
  readonly spot: HalfCellNode;
  readonly nodes: ReadonlySet<NodeId>;
}

/** One seat's bakery ground as a decision found it: `owned` is that decision's own list. */
interface SearchedGround {
  readonly tick: number;
  readonly owned: readonly Entity[];
  readonly kept: KeptGround | null;
}

/** The bakery ground each seat searched last, by player, held for the rest of that decision. */
const lastBakeryGround = new WeakMap<World, Map<number, SearchedGround>>();

/**
 * The ground a seat keeping it (`keepsBakeryGround`) leaves its first bakery while it owns a farm and no
 * bakery: what {@link FIRST_BAKERY} would take now, or the same beside the farm before a mill is placed. Null
 * for any other seat, for the bakery itself, while no spot takes it, where the seat's ground plan plots
 * the bakery already, and for a seat that can never raise it or has handed it to its colony.
 */
function keptBakeryGround(search: SiteSearch, type: BuildingType): KeptGround | null {
  const { world, ctx, terrain, player, owned, tribe } = search;
  if (seatNationPlay(world, ctx, player)?.keepsBakeryGround !== true) return null;
  const bakery = buildingTypeByContentId(ctx.content, BAKERY);
  if (bakery === undefined || tiersAtOrAbove(contentIndex(ctx.content), bakery).has(type.typeId)) return null;
  // Read past the decision's search: the ground plan may draw the plot within the same decision.
  if (hasPlot(world, player, BAKERY)) return null;
  const bySeat = lastBakeryGround.get(world) ?? new Map<number, SearchedGround>();
  lastBakeryGround.set(world, bySeat);
  const last = bySeat.get(player);
  if (last !== undefined && last.tick === ctx.tick && last.owned === owned) return last.kept;
  const owns = (id: string): boolean => {
    const kind = buildingTypeByContentId(ctx.content, id);
    if (kind === undefined) return false;
    const tiers = tiersAtOrAbove(contentIndex(ctx.content), kind);
    return owned.some((e) => tiers.has(world.get(e, Building).buildingType));
  };
  let kept: KeptGround | null = null;
  const raisable =
    typeAllowed(world, ctx, player, tribe, 'house', bakery.typeId) &&
    technologyReach(world, ctx, player, {})?.house(bakery.typeId) !== false &&
    !colonyOverflow(world, player).some(({ building }) => building === BAKERY);
  if (owns(BAKERY_FARM) && !owns(BAKERY) && raisable) {
    const entry = owns(BAKERY_MILL)
      ? FIRST_BAKERY
      : { ...FIRST_BAKERY, near: [{ kind: 'building', id: BAKERY_FARM } as const] };
    const spot = placementSpot(search, bakery, entry);
    if (spot !== null) kept = { spot, nodes: new Set(zoneNodes(ctx, terrain, bakery.typeId, tribe, spot)) };
  }
  bySeat.set(player, { tick: ctx.tick, owned, kept });
  return kept;
}

function summed(costs: readonly SpotCost[]): SpotCost {
  return (x, y) => {
    let sum = 0;
    for (let i = 0; i < costs.length; i++) sum += costs[i]?.(x, y) ?? 0;
    return sum;
  };
}

function bothBounds(a: SpotBound, b: SpotBound): SpotBound {
  if (a === null) return b;
  if (b === null) return a;
  return (x, y) => a(x, y) && b(x, y);
}

/** The way over the ground across `dx` columns and `dy` rows, in rows: a column is nearly two rows long, so a
 *  search counting both alike raises a town about twice as long as it is wide. */
function groundRows(dx: number, dy: number): number {
  return Math.floor((Math.abs(dx) * NODE_STEP_PX) / HALF_ROW_PX) + Math.abs(dy);
}

/** A ring a spot costs per `divisorNodes` rows of ground it stands off `anchor`, and
 *  {@link FARM_ROOM_RESOURCE_PENALTY_RINGS} more beside one of `farms`. */
function anchorPull(
  anchor: HalfCellNode,
  divisorNodes: number,
  farms: ReturnType<typeof fieldFarms>,
): SpotCost {
  const offAnchor: SpotCost = (x, y) => Math.floor(groundRows(x - anchor.hx, y - anchor.hy) / divisorNodes);
  if (farms.length === 0) return offAnchor;
  return (x, y) => {
    const besideFarm = farms.some(
      (f) => Math.abs(f.node.hx - x) + Math.abs(f.node.hy - y) <= CHAIN_ROOM_RADIUS_NODES,
    );
    return offAnchor(x, y) + (besideFarm ? FARM_ROOM_RESOURCE_PENALTY_RINGS : 0);
  };
}

/** The rings a spot costs on top of the walk's own, so that the walk ranks spots by the ground between them and
 *  `centre`, and between several `pulls`, whose mean node it is, by their mean distance: a spot out to the side
 *  of two goods is as near to their middle as one between them, but a longer walk from both. */
function pullDistance(centre: HalfCellNode, pulls: readonly HalfCellNode[]): SpotCost {
  return (x, y) => {
    let sum = 0;
    if (pulls.length > 1) for (const pull of pulls) sum += groundRows(x - pull.hx, y - pull.hy);
    const offCentre = groundRows(x - centre.hx, y - centre.hy);
    const ring = Math.abs(x - centre.hx) + Math.abs(y - centre.hy);
    return Math.max(offCentre, Math.floor(sum / Math.max(1, pulls.length))) - ring;
  };
}

function spotAround(search: SiteSearch, rules: SpotRules, walk: SpotWalk): HalfCellNode | null {
  const { ctx, terrain, tribe } = search;
  const { type, acceptor, room, walkable } = rules;
  const { centre, fan, within, land, ground } = walk;
  const accept = acceptor.around(search.underFire(), centre, fan, walk.spareGrass);
  const inReach = walk.reach.around(centre, fan).boxTest(centre, fan);
  return bestRingNode(
    centre.hx,
    centre.hy,
    fan,
    rules.pull,
    (x, y) => {
      // The reach first: an affinity-pulled centre puts much of every ring outside it, and a stalled
      // entry re-walks the whole fan on every retry.
      if (!terrain.inBounds(x, y)) return false; // the bound and the ground test resolve nodes
      // A node an earlier walk of this search found unplaceable goes before the reach and the bounds.
      if (acceptor.refused(x, y)) return false;
      if (!inReach(x, y)) return false;
      if (within !== null && !within(x, y)) return false;
      if (land !== null && !land(x, y)) return false;
      if (ground === 'on' && !footprintOnGrass(ctx, terrain, type, tribe, x, y)) return false;
      // The beside scan walks a diamond and the walk test floods, so they run last, on spots legal otherwise.
      return (
        accept(x, y) &&
        (ground !== 'beside' || acceptor.grassBeside(x, y)) &&
        (walkable === null || walkable(x, y))
      );
    },
    room ?? undefined,
  );
}

export type PlaceCommand = Extract<PlayerCommand, { kind: 'placeBuilding' }>;

/** The seat's order to lay out a site of `type` at `spot`, standing as the look `tribe` builds it as. */
export function siteCommand(
  ctx: SystemContext,
  type: BuildingType,
  spot: HalfCellNode,
  tribe: number,
  player: number,
): PlaceCommand {
  return {
    kind: 'placeBuilding',
    ...placingHouse(ctx.content, type.typeId, tribe),
    x: spot.hx,
    y: spot.hy,
    owner: player,
    underConstruction: true,
  };
}

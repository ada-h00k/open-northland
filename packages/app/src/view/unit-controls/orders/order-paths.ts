import type { ContentSet } from '@open-northland/data';
import {
  halfCellToScreen,
  type OrderPath,
  type OrderStop,
  type OrderStopKind,
  TILE_HALF_H,
  TILE_HALF_W,
  tileToScreen,
} from '@open-northland/render';
import {
  type Command,
  type components,
  entityById,
  type HalfCellNode,
  ONE,
  systems,
  type WorldSnapshot,
} from '@open-northland/sim';
import { nodeOfId } from '@open-northland/world/game/node-id';
import {
  hiddenFromSeat,
  isSettler,
  isVehicle,
  ownerPlayerOf,
  positionOf,
  type SnapshotEntity,
  standingEntity,
} from '@open-northland/world/game/snapshot/index';
import { ownedByAnotherSeat } from '@open-northland/world/game/viewer-seat';
import { drivenVehicle } from '../right-click/vehicles.js';
import { formationSpacingOf } from './vehicle.js';

/** Paths drawn at once; a selection scattered over more separate queues shows the first ones. */
const MAX_PATHS = 16;
/** A formation of n fills a square of √n places a side; obstacles push it wider by about this much (a
 *  guess). */
const FORMATION_SLACK = 1.5;
/** The points of a patrol between two places, whose lone leg draws no line. */
const PLAIN_PATROL_POINTS = 2;
/** Nodes a walk's goal may lie from the ordered one when others stand on it (a guess). */
const STAND_IN_REACH = 4;

export interface OrderPathDeps {
  readonly content: ContentSet;
  /** The half-cell lattice's row length. */
  readonly nodeWidth: number;
  /** Whether the viewer sees the ground at a tile now; absent, the whole map. */
  readonly visibleTile?: ((tileX: number, tileY: number) => boolean) | undefined;
}

/** What an order leads to, wherever that stands now and whether or not the viewer sees it. An errand is an
 *  order that names no place, a meal, a fetched sword or a sweep; `at` is where it has the settler walk
 *  just now. */
type Aim =
  | { readonly to: 'node'; readonly kind: OrderStopKind; readonly at: HalfCellNode }
  | { readonly to: 'entity'; readonly kind: OrderStopKind; readonly target: number }
  | { readonly to: 'errand'; readonly at?: HalfCellNode | undefined };

/** An aim placed on the map, and the entity it follows when the order names one. */
interface Stop extends OrderStop {
  readonly target?: number;
}

interface Route {
  readonly unit: SnapshotEntity;
  readonly stops: readonly Stop[];
  readonly round: boolean;
  /** World px between two places of the unit's formation. */
  readonly place: { readonly x: number; readonly y: number };
}

/** Units walking one queue. `stops` are the longest member's; the others walk a part of it, the ones further
 *  along its tail, and civilians who took no attack its head. */
interface Band {
  readonly stops: readonly Stop[];
  readonly round: boolean;
  readonly members: BandMember[];
}

interface BandMember {
  readonly route: Route;
  /** Where in the band's stops the member's own begin. */
  readonly start: number;
}

/**
 * The queued orders of the selected units as paths: from the unit to the order it is on, then stop by stop
 * down its queue. The path stands until the last order is done, though the queue is empty by then. Only what
 * the player queued is on it: a settler who goes off to eat keeps the path of his orders, while a lone order
 * he takes up again after shows none, and neither does one a computer decision left waiting. A patrol under
 * way of three points or more shows its whole round, though nothing is queued; one between two points shows
 * none. Units sent by the same clicks share one path
 * through the middle of their formations. Another seat's units show none, and a target the viewer cannot
 * see now is passed over.
 */
export type OrderPathsOf = (
  snapshot: WorldSnapshot,
  selection: ReadonlySet<number>,
  seat: number | null,
) => readonly OrderPath[];

export function createOrderPaths(deps: OrderPathDeps): OrderPathsOf {
  /** What each unit's queue last ended with, which tells its last order from a lone one. */
  const ends = new Map<number, Aim>();
  const aimsOf = (unit: SnapshotEntity): readonly Aim[] => {
    const queue = (queueOf(unit) ?? []).filter((order) => order.aiOrder === undefined);
    // An order broken off for a meal or a drink is still the one under way, queued by nobody.
    const suspended = queue.find(isResumed);
    const waiting = queue.filter((order) => order !== suspended).map(aimOf);
    const last = waiting[waiting.length - 1];
    if (last !== undefined) ends.set(unit.id, last);
    const end = ends.get(unit.id);
    if (end === undefined) return [];
    const current = suspended === undefined ? currentAim(unit, deps.nodeWidth) : aimOf(suspended);
    if (last === undefined && (current === undefined || !isEnd(current, end, unit))) {
      ends.delete(unit.id);
      return [];
    }
    return current === undefined ? waiting : [current, ...waiting];
  };
  return (snapshot, selection, seat) => {
    const routes: Route[] = [];
    const seen = new Set<number>();
    for (const id of selection) {
      const unit = orderedUnit(snapshot, id);
      if (unit === undefined || seen.has(unit.id) || ownedByAnotherSeat(ownerPlayerOf(unit), seat)) continue;
      seen.add(unit.id);
      const round = patrolRound(unit);
      if (round !== undefined) ends.delete(unit.id);
      if (round !== undefined && round.length <= PLAIN_PATROL_POINTS) continue;
      const stops = (round ?? aimsOf(unit))
        .map((aim) => stopOf(snapshot, aim, deps, seat))
        .filter((stop) => stop !== undefined);
      if (stops.length === 0) continue;
      routes.push({ unit, stops, round: round !== undefined, place: placeOf(deps.content, unit) });
    }
    // A queue that ran out while its unit was not selected ends here, or a later lone order could pass for
    // its last one.
    for (const id of ends.keys()) {
      if (seen.has(id)) continue;
      const unit = entityById(snapshot, id);
      if (unit === undefined) ends.delete(id);
      else aimsOf(unit);
    }
    return bandsOf(routes)
      .map((band) => pathOf(snapshot, band))
      .filter((path) => path !== undefined);
  };
}

/** The unit whose orders a selected one shows: a commander aboard stands for its vehicle, as in a click. */
function orderedUnit(snapshot: WorldSnapshot, id: number): SnapshotEntity | undefined {
  const e = entityById(snapshot, id);
  const vehicle = e === undefined ? undefined : drivenVehicle(snapshot, e);
  return vehicle === undefined ? e : entityById(snapshot, vehicle);
}

/** Whether a unit's order under way is the one that ended its queue. A walk may end beside its spot, at
 *  the nearest free node, and a drive further off, where the vehicle fits. */
function isEnd(current: Aim, end: Aim, unit: SnapshotEntity): boolean {
  if (current.to === 'errand' || end.to === 'errand') return current.to === end.to;
  if (current.kind !== end.kind) return false;
  if (current.to === 'entity') return end.to === 'entity' && current.target === end.target;
  if (end.to === 'entity') return false;
  const reach = isVehicle(unit) ? systems.VEHICLE_TARGET_SNAP_RADIUS : STAND_IN_REACH;
  return Math.abs(current.at.hx - end.at.hx) <= reach && Math.abs(current.at.hy - end.at.hy) <= reach;
}

const isResumed = (order: QueuedOrder): boolean => 'resumed' in order && order.resumed === true;

type PatrolView = Pick<components.RouteLegs, 'points' | 'patrol'>;
type QueuedOrder = components.QueuedUnitOrder | components.QueuedVehicleOrder;

function queueOf(e: SnapshotEntity): readonly QueuedOrder[] | undefined {
  const queue = (e.components.OrderQueue ?? e.components.VehicleOrderQueue) as
    | { readonly orders: readonly QueuedOrder[] }
    | undefined;
  return queue?.orders;
}

/** The points of the patrol `unit` walks, in the order they were given; undefined off a patrol, and for one
 *  that ends with the leg under way because orders wait behind it. */
function patrolRound(unit: SnapshotEntity): readonly Aim[] | undefined {
  const c = unit.components as {
    readonly RouteMarch?: PatrolView;
    readonly VehicleRouteMarch?: PatrolView;
  };
  const march = c.RouteMarch ?? c.VehicleRouteMarch;
  if (march?.patrol !== true || (queueOf(unit) ?? []).length > 0) return undefined;
  return march.points.map(({ hx, hy }) => toNode('patrol', hx, hy));
}

const toNode = (kind: OrderStopKind, hx: number, hy: number): Aim => ({ to: 'node', kind, at: { hx, hy } });
const toEntity = (kind: OrderStopKind, target: number): Aim => ({ to: 'entity', kind, target });

function aimOf(order: Command): Aim {
  switch (order.kind) {
    case 'moveUnit':
    case 'dockVehicle':
      return toNode('move', order.x, order.y);
    case 'placeSignpost':
      return toNode('task', order.x, order.y);
    case 'moveVehicle':
      if (order.patrol === true) return toNode('patrol', order.x, order.y);
      return toNode(order.attackMove === true ? 'attack' : 'move', order.x, order.y);
    case 'attackMoveUnit':
      return toNode(order.patrol === true ? 'patrol' : 'attack', order.x, order.y);
    case 'attackUnit':
      return toEntity('attack', order.target);
    case 'attackWithVehicle':
      return aimOfAttack(order.target);
    case 'openChest':
      return toEntity('task', order.chest);
    case 'claimAnimal':
      return toEntity('task', order.animal);
    case 'assignBuilder':
      return toEntity('task', order.site);
    case 'trainSoldier':
      return toEntity('task', order.house);
    case 'attachToVehicle':
      return toEntity('task', order.vehicle);
    case 'loadIntoVehicle':
      return toEntity('task', order.carrier);
    default:
      return { to: 'errand' };
  }
}

function aimOfAttack(target: components.VehicleAttackTarget): Aim {
  return target.kind === 'ground'
    ? toNode('attack', target.hx, target.hy)
    : toEntity('attack', target.entity);
}

/** What the order `unit` carries out now leads to; undefined while it carries out none. */
function currentAim(unit: SnapshotEntity, nodeWidth: number): Aim | undefined {
  return isVehicle(unit) ? currentVehicleAim(unit) : currentSettlerAim(unit, nodeWidth);
}

function currentSettlerAim(unit: SnapshotEntity, nodeWidth: number): Aim | undefined {
  const c = unit.components as {
    readonly DeferredOrder?: { readonly command: Command };
    readonly AttackOrder?: {
      readonly target: number;
      readonly breach?: { readonly resume: number | null };
    };
    readonly ErectSignpostOrder?: { readonly goal: number };
    readonly OpenChestOrder?: { readonly chest: number };
    readonly ClaimAnimalOrder?: { readonly animal: number };
    readonly TrainingOrder?: { readonly house: number };
    readonly CoinDrillOrder?: {
      readonly house: number;
      readonly stage: 'drill' | 'return';
      readonly returnTo: number;
    };
    readonly Rider?: { readonly vehicle: number };
    readonly HaulingCart?: { readonly vehicle: number; readonly taken: boolean; readonly parked: boolean };
    readonly PlayerOrder?: { readonly pendingGoal?: number; readonly attackMove?: { readonly goal: number } };
    readonly MoveGoal?: { readonly cell: number };
    readonly EquipOrder?: { readonly issuer: string };
    readonly NeedOrder?: unknown;
    readonly MealBreak?: unknown;
    readonly ExploreOrder?: unknown;
    readonly SiteAssignment?: { readonly site: number; readonly pinned: boolean };
  };
  const at = (kind: OrderStopKind, node: number): Aim => {
    const { hx, hy } = nodeOfId(node, nodeWidth);
    return toNode(kind, hx, hy);
  };
  if (c.DeferredOrder !== undefined) return aimOf(c.DeferredOrder.command);
  const { AttackOrder: attack, PlayerOrder: walk, CoinDrillOrder: drill, HaulingCart: cart } = c;
  // A fighter breaking a wall in its way still heads for the target or the march it was sent on.
  const target = attack?.breach === undefined ? attack?.target : attack.breach.resume;
  if (typeof target === 'number') return toEntity('attack', target);
  if (c.ErectSignpostOrder !== undefined) return at('task', c.ErectSignpostOrder.goal);
  if (c.OpenChestOrder !== undefined) return toEntity('task', c.OpenChestOrder.chest);
  if (c.ClaimAnimalOrder !== undefined) return toEntity('task', c.ClaimAnimalOrder.animal);
  if (c.TrainingOrder !== undefined) return toEntity('task', c.TrainingOrder.house);
  if (drill !== undefined)
    return drill.stage === 'drill' ? toEntity('task', drill.house) : at('task', drill.returnTo);
  // A settler walks to the vehicle it was put aboard or the cart it is to pull as on a plain walk.
  if (walk !== undefined && c.Rider !== undefined) return toEntity('task', c.Rider.vehicle);
  if (cart !== undefined && !cart.taken && !cart.parked) return toEntity('task', cart.vehicle);
  if (walk?.attackMove !== undefined) return at('attack', walk.attackMove.goal);
  const goal = walk?.pendingGoal ?? c.MoveGoal?.cell;
  // Hunger took him off his orders, so his way to the food is none of the player's.
  if (c.MealBreak) return { to: 'errand' };
  // Before the plain walk, since a sweep walks its legs as one.
  if (c.EquipOrder?.issuer === 'player' || c.NeedOrder || c.ExploreOrder)
    return { to: 'errand', at: goal === undefined ? undefined : nodeOfId(goal, nodeWidth) };
  if (walk !== undefined && goal !== undefined) return at('move', goal);
  return c.SiteAssignment?.pinned === true ? toEntity('task', c.SiteAssignment.site) : undefined;
}

function currentVehicleAim(unit: SnapshotEntity): Aim | undefined {
  const c = unit.components as {
    readonly Vehicle?: components.VehicleStateView;
    readonly VehicleDrive?: unknown;
    readonly VehicleRoute?: { readonly nodes: readonly HalfCellNode[] };
  };
  const state = c.Vehicle;
  if (state === undefined) return undefined;
  if (state.attack?.ordered === true) return aimOfAttack(state.attack.target);
  if (state.march !== null) return toNode('attack', state.march.goal.hx, state.march.goal.hy);
  if (state.task === 'boardsShip' && state.carrier !== null) return toEntity('task', state.carrier);
  // A docking ship drives to a node off the shore; the shore point is what the player named.
  const shore = state.task === 'docks' ? state.mooring : null;
  // A drive after a target the vehicle picked itself is no order.
  const nodes = c.VehicleDrive === undefined || state.attack !== null ? undefined : c.VehicleRoute?.nodes;
  const goal = state.heldGoal ?? shore ?? nodes?.[nodes.length - 1];
  return goal === undefined ? undefined : toNode('move', goal.hx, goal.hy);
}

/** Where `aim` stands on the map now; undefined for an errand going nowhere yet and for a target that is
 *  gone or that the viewer cannot see. */
function stopOf(
  snapshot: WorldSnapshot,
  aim: Aim,
  deps: OrderPathDeps,
  seat: number | null,
): Stop | undefined {
  if (aim.to === 'errand')
    return aim.at === undefined ? undefined : { ...halfCellToScreen(aim.at.hx, aim.at.hy), kind: 'task' };
  if (aim.to === 'node') return { ...halfCellToScreen(aim.at.hx, aim.at.hy), kind: aim.kind };
  const e = entityById(snapshot, aim.target);
  const position = e === undefined ? undefined : positionOf(e, snapshot.tick);
  if (e === undefined || position === undefined || hiddenFromSeat(e, seat)) return undefined;
  const col = position.x / ONE;
  const row = position.y / ONE;
  // What stands still was seen when it was ordered; what moves would give its way away through the fog.
  if ((isSettler(e) || isVehicle(e)) && deps.visibleTile?.(col, row) === false) return undefined;
  return { ...tileToScreen(col, row), kind: aim.kind, target: aim.target };
}

/** Settlers stand a node apart, soldiers on every other row; vehicles as far apart as their orders space
 *  them, on both axes. */
function placeOf(content: ContentSet, unit: SnapshotEntity): Route['place'] {
  if (!isVehicle(unit)) return { x: TILE_HALF_W, y: TILE_HALF_H };
  const nodes = formationSpacingOf(content, unit);
  return { x: nodes * TILE_HALF_W, y: (nodes * TILE_HALF_H) / 2 };
}

function bandsOf(routes: readonly Route[]): readonly Band[] {
  const side = Math.ceil(Math.sqrt(routes.length)) * FORMATION_SLACK;
  const bands: Band[] = [];
  const longestFirst = [...routes].sort((a, b) => b.stops.length - a.stops.length);
  for (const route of longestFirst) {
    const { x, y } = route.place;
    const together = (a: Stop, b: Stop): boolean =>
      a.kind === b.kind &&
      a.target === b.target &&
      (a.target !== undefined || (Math.abs(a.x - b.x) <= side * x && Math.abs(a.y - b.y) <= side * y));
    const joined = bands.some((band) => {
      if (band.round !== route.round) return false;
      const start = startWithin(band.stops, route.stops, together);
      if (start !== undefined) band.members.push({ route, start });
      return start !== undefined;
    });
    if (!joined && bands.length < MAX_PATHS)
      bands.push({ stops: route.stops, round: route.round, members: [{ route, start: 0 }] });
  }
  return bands;
}

/** Where in `whole` the run `part` lies, the latest such place; undefined when it is no part of it. */
function startWithin(
  whole: readonly Stop[],
  part: readonly Stop[],
  together: (a: Stop, b: Stop) => boolean,
): number | undefined {
  for (let start = whole.length - part.length; start >= 0; start--) {
    const fits = part.every((stop, i) => {
      const other = whole[start + i];
      return other !== undefined && together(other, stop);
    });
    if (fits) return start;
  }
  return undefined;
}

/** The band's stops, each the middle of its members' own, led by the member whose first stop lies nearest
 *  that middle: the line keeps to one walker instead of a drifting average. */
function pathOf(snapshot: WorldSnapshot, band: Band): OrderPath | undefined {
  const middles = band.stops.map(({ kind }, i) => {
    let x = 0;
    let y = 0;
    let count = 0;
    for (const { route, start } of band.members) {
      const own = route.stops[i - start];
      if (own === undefined) continue;
      x += own.x;
      y += own.y;
      count++;
    }
    return { x: x / count, y: y / count, kind };
  });
  const first = middles[0];
  let lead: SnapshotEntity | undefined;
  let nearest = Number.POSITIVE_INFINITY;
  for (const { route, start } of band.members) {
    const own = route.stops[0];
    if (first === undefined || own === undefined || start > 0) continue;
    const distance = Math.hypot(own.x - first.x, own.y - first.y);
    if (distance >= nearest) continue;
    nearest = distance;
    lead = route.unit;
  }
  const standing = lead === undefined ? undefined : standingEntity(snapshot, lead.id);
  const at = standing === undefined ? undefined : positionOf(standing, snapshot.tick);
  if (standing === undefined || at === undefined) return undefined;
  return { unit: standing.id, at, stops: middles, round: band.round };
}

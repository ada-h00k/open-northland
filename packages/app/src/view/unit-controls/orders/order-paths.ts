import {
  halfCellToScreen,
  type OrderPath,
  type OrderStop,
  type OrderStopKind,
  TILE_HALF_H,
  TILE_HALF_W,
  tileToScreen,
} from '@open-northland/render';
import { type Command, type components, entityById, ONE, type WorldSnapshot } from '@open-northland/sim';
import { nodeOfId } from '@open-northland/world/game/node-id';
import {
  isSettler,
  isVehicle,
  num,
  ownerPlayerOf,
  positionOf,
  type SnapshotEntity,
  standingEntity,
} from '@open-northland/world/game/snapshot/index';
import { ownedByAnotherSeat } from '@open-northland/world/game/viewer-seat';

/** Paths drawn at once; a selection scattered over more separate queues shows the first ones. */
const MAX_PATHS = 16;
/** A formation of n fills a square of √n nodes a side, on every other row for soldiers; obstacles push it
 *  wider by about this much (a guess). */
const FORMATION_SLACK = 1.5;
/** World px a walk's goal may lie from the ordered node when others stand on it (a guess). */
const STAND_IN_REACH = 4 * TILE_HALF_W;

export interface OrderPathDeps {
  /** The half-cell lattice's row length. */
  readonly nodeWidth: number;
  /** Whether the viewer sees the ground at a tile now; absent, the whole map. */
  readonly visibleTile?: ((tileX: number, tileY: number) => boolean) | undefined;
}

/** A stop, and the entity it follows when the order names one. An `errand` is where an order without a place
 *  of its own, a meal, a fetched sword or a sweep, has the settler walk just now. */
interface Stop extends OrderStop {
  readonly target?: number;
  readonly errand?: true;
}

interface Route {
  readonly unit: SnapshotEntity;
  readonly stops: readonly Stop[];
}

/** Units walking one queue. `stops` are the longest member's; the others walk a part of it, the ones further
 *  along its tail, and civilians who took no attack its head. */
interface Band {
  readonly stops: readonly Stop[];
  readonly members: BandMember[];
}

interface BandMember {
  readonly route: Route;
  /** Where in the band's stops the member's own begin. */
  readonly start: number;
}

/**
 * The queued orders of the selected units as paths: from the unit to the order it is on, then stop by stop
 * down its queue. The path stands until the last order is done, though the queue is empty by then. Units
 * sent by the same clicks share one path through the middle of their formations. Another seat's units show
 * none, and a target the viewer cannot see now is passed over.
 */
export type OrderPathsOf = (
  snapshot: WorldSnapshot,
  selection: ReadonlySet<number>,
  seat: number | null,
) => readonly OrderPath[];

export function createOrderPaths(deps: OrderPathDeps): OrderPathsOf {
  /** Where each unit's queue last ended, which tells its last order from a lone one; null for an order
   *  that names no place. */
  const ends = new Map<number, Stop | null>();
  const stopsOf = (snapshot: WorldSnapshot, unit: SnapshotEntity): readonly Stop[] => {
    const queue = queueOf(unit) ?? [];
    if (queue.length > 0) {
      const waiting = queue.map((order) => stopOf(snapshot, order, deps));
      ends.set(unit.id, waiting[waiting.length - 1] ?? null);
      return [currentStop(snapshot, unit, queue, deps), ...waiting].filter((stop) => stop !== undefined);
    }
    const end = ends.get(unit.id);
    const current = end === undefined ? undefined : currentStop(snapshot, unit, queue, deps);
    if (end === undefined || current === undefined) return [];
    if (endsAt(current, end)) return [current];
    ends.delete(unit.id);
    return [];
  };
  return (snapshot, selection, seat) => {
    const routes: Route[] = [];
    for (const id of selection) {
      const unit = entityById(snapshot, id);
      if (unit === undefined || ownedByAnotherSeat(ownerPlayerOf(unit), seat)) continue;
      const stops = stopsOf(snapshot, unit);
      if (stops.length > 0) routes.push({ unit, stops });
    }
    return bandsOf(routes)
      .map((band) => pathOf(snapshot, band))
      .filter((path) => path !== undefined);
  };
}

/** Whether a unit's order under way is the one that ended its queue. A walk may end beside its spot, at
 *  the nearest free node. */
function endsAt(current: Stop, end: Stop | null): boolean {
  if (end === null) return current.errand === true;
  return (
    current.kind === end.kind &&
    current.target === end.target &&
    (current.target !== undefined || Math.hypot(current.x - end.x, current.y - end.y) <= STAND_IN_REACH)
  );
}

type QueuedOrder = components.QueuedUnitOrder | components.QueuedVehicleOrder;

function queueOf(e: SnapshotEntity): readonly QueuedOrder[] | undefined {
  const queue = (e.components.OrderQueue ?? e.components.VehicleOrderQueue) as
    | { readonly orders: readonly QueuedOrder[] }
    | undefined;
  return queue?.orders;
}

/** Where `order` sends its unit; undefined for one that names no place, such as a meal or a sweep. */
function stopOf(snapshot: WorldSnapshot, order: Command, deps: OrderPathDeps): Stop | undefined {
  switch (order.kind) {
    case 'moveUnit':
    case 'dockVehicle':
      return nodeStop(order.x, order.y, 'move');
    case 'placeSignpost':
      return nodeStop(order.x, order.y, 'task');
    case 'moveVehicle':
      return nodeStop(order.x, order.y, order.attackMove === true ? 'attack' : 'move');
    case 'attackMoveUnit':
      return nodeStop(order.x, order.y, 'attack');
    case 'attackUnit':
      return entityStop(snapshot, order.target, 'attack', deps);
    case 'attackWithVehicle':
      return aimStop(snapshot, order.target, deps);
    case 'openChest':
      return entityStop(snapshot, order.chest, 'task', deps);
    case 'claimAnimal':
      return entityStop(snapshot, order.animal, 'task', deps);
    case 'assignBuilder':
      return entityStop(snapshot, order.site, 'task', deps);
    case 'trainSoldier':
      return entityStop(snapshot, order.house, 'task', deps);
    case 'attachToVehicle':
      return entityStop(snapshot, order.vehicle, 'task', deps);
    case 'loadIntoVehicle':
      return entityStop(snapshot, order.carrier, 'task', deps);
    default:
      return undefined;
  }
}

/** Where the order `unit` carries out now leads, the one its `queue` waits behind. */
function currentStop(
  snapshot: WorldSnapshot,
  unit: SnapshotEntity,
  queue: readonly QueuedOrder[],
  deps: OrderPathDeps,
): Stop | undefined {
  return isVehicle(unit)
    ? currentVehicleStop(snapshot, unit, deps)
    : currentSettlerStop(snapshot, unit, queue, deps);
}

function currentSettlerStop(
  snapshot: WorldSnapshot,
  unit: SnapshotEntity,
  queue: readonly QueuedOrder[],
  deps: OrderPathDeps,
): Stop | undefined {
  const c = unit.components as {
    readonly DeferredOrder?: { readonly command: Command };
    readonly AttackOrder?: {
      readonly target: number;
      readonly breach?: { readonly resume: number | null; readonly enemy?: number };
    };
    readonly ErectSignpostOrder?: { readonly goal: number };
    readonly OpenChestOrder?: { readonly chest: number };
    readonly ClaimAnimalOrder?: { readonly animal: number };
    readonly TrainingOrder?: { readonly house: number };
    readonly PlayerOrder?: { readonly pendingGoal?: number; readonly attackMove?: { readonly goal: number } };
    readonly MoveGoal?: { readonly cell: number };
    readonly EquipOrder?: { readonly issuer: string };
    readonly NeedOrder?: unknown;
    readonly MealBreak?: unknown;
    readonly ExploreOrder?: unknown;
  };
  const at = (node: number, kind: OrderStopKind): Stop => {
    const { hx, hy } = nodeOfId(node, deps.nodeWidth);
    return nodeStop(hx, hy, kind);
  };
  if (c.DeferredOrder !== undefined) return stopOf(snapshot, c.DeferredOrder.command, deps);
  const { AttackOrder: attack, PlayerOrder: walk } = c;
  // A fighter breaking a wall in its way still heads for the target or the march it was sent on.
  const target = attack?.breach === undefined ? attack?.target : attack.breach.resume;
  if (typeof target === 'number') return entityStop(snapshot, target, 'attack', deps);
  if (c.ErectSignpostOrder !== undefined) return at(c.ErectSignpostOrder.goal, 'task');
  if (c.OpenChestOrder !== undefined) return entityStop(snapshot, c.OpenChestOrder.chest, 'task', deps);
  if (c.ClaimAnimalOrder !== undefined) return entityStop(snapshot, c.ClaimAnimalOrder.animal, 'task', deps);
  if (c.TrainingOrder !== undefined) return entityStop(snapshot, c.TrainingOrder.house, 'task', deps);
  if (walk?.attackMove !== undefined) return at(walk.attackMove.goal, 'attack');
  const goal = walk?.pendingGoal ?? c.MoveGoal?.cell;
  // Before the plain walk, since a sweep walks its legs as one.
  const errand = c.EquipOrder?.issuer === 'player' || c.NeedOrder || c.MealBreak || c.ExploreOrder;
  if (goal !== undefined && errand) return { ...at(goal, 'task'), errand: true };
  if (goal !== undefined && walk !== undefined) return at(goal, 'move');
  const next = queue[0];
  const site = next !== undefined && 'afterSite' in next ? num(next.afterSite) : undefined;
  return site === undefined ? undefined : entityStop(snapshot, site, 'task', deps);
}

function currentVehicleStop(
  snapshot: WorldSnapshot,
  unit: SnapshotEntity,
  deps: OrderPathDeps,
): Stop | undefined {
  type Node = { readonly hx: number; readonly hy: number };
  const state = unit.components.Vehicle as {
    readonly attack?: { readonly target: components.VehicleAttackTarget; readonly ordered: boolean } | null;
    readonly march?: { readonly goal: Node } | null;
    readonly heldGoal?: Node | null;
    readonly task?: components.VehicleTask;
    readonly mooring?: Node | null;
  };
  if (state.attack?.ordered === true) return aimStop(snapshot, state.attack.target, deps);
  if (state.march) return nodeStop(state.march.goal.hx, state.march.goal.hy, 'attack');
  // A docking ship drives to a node off the shore; the shore point is what the player named.
  const shore = state.task === 'docks' ? state.mooring : null;
  const drive = unit.components.VehicleDrive as { readonly goal: Node } | undefined;
  const goal = state.heldGoal ?? shore ?? drive?.goal;
  return goal === undefined ? undefined : nodeStop(goal.hx, goal.hy, 'move');
}

function aimStop(
  snapshot: WorldSnapshot,
  target: components.VehicleAttackTarget,
  deps: OrderPathDeps,
): Stop | undefined {
  return target.kind === 'ground'
    ? nodeStop(target.hx, target.hy, 'attack')
    : entityStop(snapshot, target.entity, 'attack', deps);
}

function nodeStop(hx: number, hy: number, kind: OrderStopKind): Stop {
  return { ...halfCellToScreen(hx, hy), kind };
}

function entityStop(
  snapshot: WorldSnapshot,
  target: number,
  kind: OrderStopKind,
  deps: OrderPathDeps,
): Stop | undefined {
  const e = entityById(snapshot, target);
  const position = e === undefined ? undefined : positionOf(e, snapshot.tick);
  if (e === undefined || position === undefined) return undefined;
  const col = position.x / ONE;
  const row = position.y / ONE;
  // What stands still was seen when it was ordered; what moves would give its way away through the fog.
  if ((isSettler(e) || isVehicle(e)) && deps.visibleTile?.(col, row) === false) return undefined;
  return { ...tileToScreen(col, row), kind, target };
}

function bandsOf(routes: readonly Route[]): readonly Band[] {
  const side = Math.ceil(Math.sqrt(routes.length)) * FORMATION_SLACK;
  const spreadX = side * TILE_HALF_W;
  const spreadY = side * TILE_HALF_H;
  const together = (a: Stop, b: Stop): boolean =>
    a.kind === b.kind &&
    a.target === b.target &&
    (a.target !== undefined || (Math.abs(a.x - b.x) <= spreadX && Math.abs(a.y - b.y) <= spreadY));
  const bands: Band[] = [];
  const longestFirst = [...routes].sort((a, b) => b.stops.length - a.stops.length);
  for (const route of longestFirst) {
    const joined = bands.some((band) => {
      const start = startWithin(band.stops, route.stops, together);
      if (start !== undefined) band.members.push({ route, start });
      return start !== undefined;
    });
    if (!joined && bands.length < MAX_PATHS)
      bands.push({ stops: route.stops, members: [{ route, start: 0 }] });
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
  return standing === undefined || at === undefined ? undefined : { unit: standing.id, at, stops: middles };
}

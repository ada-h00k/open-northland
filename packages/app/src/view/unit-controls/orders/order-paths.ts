import {
  halfCellToScreen,
  type OrderMarkerKind,
  type OrderPath,
  type OrderStop,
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

export interface OrderPathDeps {
  /** The half-cell lattice's row length. */
  readonly nodeWidth: number;
  /** Whether the viewer sees the ground at a tile now; absent, the whole map. */
  readonly visibleTile?: ((tileX: number, tileY: number) => boolean) | undefined;
}

/** A stop, and the entity it follows when the order names one. */
interface Stop extends OrderStop {
  readonly target?: number;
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
 * down its queue. Units sent by the same clicks share one path through the middle of their formations.
 * Another seat's units show none, and a target the viewer cannot see now is passed over.
 */
export function orderPathsOf(
  snapshot: WorldSnapshot,
  selection: ReadonlySet<number>,
  seat: number | null,
  deps: OrderPathDeps,
): readonly OrderPath[] {
  const routes: Route[] = [];
  for (const id of selection) {
    const unit = entityById(snapshot, id);
    if (unit === undefined || ownedByAnotherSeat(ownerPlayerOf(unit), seat)) continue;
    const queue = queueOf(unit);
    if (queue === undefined) continue;
    const stops = [currentStop(snapshot, unit, queue, deps), ...queue.map((o) => stopOf(snapshot, o, deps))];
    const placed = stops.filter((stop) => stop !== undefined);
    if (placed.length > 0) routes.push({ unit, stops: placed });
  }
  const paths: OrderPath[] = [];
  for (const band of bandsOf(routes)) {
    const path = pathOf(snapshot, band);
    if (path !== undefined) paths.push(path);
  }
  return paths;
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
    case 'placeSignpost':
    case 'dockVehicle':
      return nodeStop(order.x, order.y, 'move');
    case 'moveVehicle':
      return nodeStop(order.x, order.y, order.attackMove === true ? 'attack' : 'move');
    case 'attackMoveUnit':
      return nodeStop(order.x, order.y, 'attack');
    case 'attackUnit':
      return entityStop(snapshot, order.target, 'attack', deps);
    case 'attackWithVehicle':
      return aimStop(snapshot, order.target, deps);
    case 'openChest':
      return entityStop(snapshot, order.chest, 'move', deps);
    case 'claimAnimal':
      return entityStop(snapshot, order.animal, 'move', deps);
    case 'assignBuilder':
      return entityStop(snapshot, order.site, 'move', deps);
    case 'trainSoldier':
      return entityStop(snapshot, order.house, 'move', deps);
    case 'attachToVehicle':
      return entityStop(snapshot, order.vehicle, 'move', deps);
    case 'loadIntoVehicle':
      return entityStop(snapshot, order.carrier, 'move', deps);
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
  };
  const at = (node: number, kind: OrderMarkerKind): Stop => {
    const { hx, hy } = nodeOfId(node, deps.nodeWidth);
    return nodeStop(hx, hy, kind);
  };
  if (c.DeferredOrder !== undefined) return stopOf(snapshot, c.DeferredOrder.command, deps);
  const { AttackOrder: attack, PlayerOrder: walk } = c;
  // A fighter breaking a wall in its way still heads for the target or the march it was sent on.
  const target = attack?.breach === undefined ? attack?.target : attack.breach.resume;
  if (typeof target === 'number') return entityStop(snapshot, target, 'attack', deps);
  if (c.ErectSignpostOrder !== undefined) return at(c.ErectSignpostOrder.goal, 'move');
  if (c.OpenChestOrder !== undefined) return entityStop(snapshot, c.OpenChestOrder.chest, 'move', deps);
  if (c.ClaimAnimalOrder !== undefined) return entityStop(snapshot, c.ClaimAnimalOrder.animal, 'move', deps);
  if (c.TrainingOrder !== undefined) return entityStop(snapshot, c.TrainingOrder.house, 'move', deps);
  if (walk?.attackMove !== undefined) return at(walk.attackMove.goal, 'attack');
  const goal = walk === undefined ? undefined : (walk.pendingGoal ?? c.MoveGoal?.cell);
  if (goal !== undefined) return at(goal, 'move');
  const next = queue[0];
  const site = next !== undefined && 'afterSite' in next ? num(next.afterSite) : undefined;
  return site === undefined ? undefined : entityStop(snapshot, site, 'move', deps);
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

function nodeStop(hx: number, hy: number, kind: OrderMarkerKind): Stop {
  return { ...halfCellToScreen(hx, hy), kind };
}

function entityStop(
  snapshot: WorldSnapshot,
  target: number,
  kind: OrderMarkerKind,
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

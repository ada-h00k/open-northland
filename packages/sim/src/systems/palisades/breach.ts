import {
  AttackOrder,
  type BandPlace,
  Engagement,
  engagementRecord,
  isMachinePlayer,
  Owner,
  PalisadeBlocking,
  PlayerOrder,
} from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import { armedWith } from '../conflict/weapons.js';
import type { SystemContext } from '../context.js';
import { attackMoveBlocks, routeStructureBlocks } from '../movement/attack-move-blocks.js';
import { bandOf } from '../movement/march/marching.js';
import { clearNavState } from '../movement/nav-state.js';
import { structureRouteSealed, structureSameRegion } from '../movement/structure-route.js';
import {
  ARMOR_MATERIAL,
  isWallBuilding,
  trySettlerIdentity,
  weaponDamageVsMaterial,
} from '../readviews/index.js';
import { type Breach, joinedWalls } from './breach-line.js';
import { type BreachableWalls, breachWalls, standingWallAt, wallCellsOf } from './breach-walls.js';

/** Who a breach opens the way for: the player's order, which returns to `resume` once the wall falls, or the
 *  march when that is null; or a fighter's own chase after `enemy`, which its stance keeps governing. */
type BreachOpener =
  | { readonly kind: 'order'; readonly resume: Entity | null }
  | { readonly kind: 'own'; readonly enemy: Entity };

/** A refused route. `sealed` says the block overlay was already proved to refuse it, so it is not searched
 *  again. */
interface BarredRoute {
  readonly start: NodeId;
  readonly goal: NodeId;
  readonly sealed?: boolean;
}

/**
 * Turn a walk that walls block into an attack on the wall barring it, reporting whether it did. A further
 * wall behind is found the same way. Project rule: soldiers walled off from their enemy break through
 * rather than give up.
 */
export function breakThroughWall(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  e: Entity,
  route: BarredRoute,
  opener: BreachOpener,
): boolean {
  const walls = opener.kind === 'own' ? 'enemy' : 'attackable';
  const breach = palisadeBarring(world, ctx, terrain, e, route, walls);
  if (breach === null) return false;
  clearNavState(world, e);
  if (opener.kind === 'own') {
    world.add(e, AttackOrder, {
      target: breach.wall,
      breach: { resume: null, stand: breach.stand, enemy: opener.enemy },
    });
  } else {
    const attackMove = world.tryGet(e, PlayerOrder)?.attackMove;
    if (opener.resume === null && attackMove !== undefined)
      world.mut(e, PlayerOrder).attackMove = { ...attackMove, resume: true };
    const order = world.tryGet(e, AttackOrder);
    world.add(e, AttackOrder, {
      target: breach.wall,
      breach: { resume: opener.resume, stand: breach.stand },
      // An assault breaking through to its target stays an assault, and a band a band.
      assault: order?.assault,
      band: order?.band,
    });
  }
  world.add(e, Engagement, engagementRecord(ctx.tick));
  return true;
}

/** A man breaking a wall under an order, and the band he was ordered off with. */
interface Breaker {
  readonly e: Entity;
  readonly wall: Entity;
  readonly resume: Entity | null;
  readonly assault: true | undefined;
  readonly band: BandPlace | undefined;
  readonly bandName: number | undefined;
}

/**
 * Wall `fallen` is coming down: the breaches its gap may open let go, so a squad chopping several posts
 * walks through the first gap instead of felling the rest. Those are the breaches on the walls joined to it
 * within the joints one squad spreads along ({@link joinedWalls}), and those of the bands with a man among
 * them, whose wider front met the line further off; a siege further along the line or elsewhere chops on,
 * and a fallen wall that blocked nothing releases none. An ordered attack returns to
 * its target; a march resumes and finds the next wall itself if the gap does not open the way; a fighter's
 * own breach picks its enemy again. Costs the standing attack orders, plus the standing walls and buildings
 * when a breach is among them, once per fallen wall. Machine seats' marches resting after a refused chase
 * pick their fights again.
 */
export function releaseWallBreaches(world: World, ctx: SystemContext, fallen: Entity): void {
  const terrain = ctx.terrain;
  if (terrain === undefined || !(world.has(fallen, PalisadeBlocking) || isWallBuilding(world, ctx, fallen)))
    return;
  endMachineMarchRests(world, ctx.tick);
  const breaches: Breaker[] = [];
  for (const e of world.query(AttackOrder)) {
    const { target: wall, breach, assault, band } = world.get(e, AttackOrder);
    if (breach === undefined) continue;
    breaches.push({ e, wall, resume: breach.resume, assault, band, bandName: bandOf(world, e)?.band });
  }
  if (breaches.length === 0) return;
  // Marching breakers treat open gates as part of the wall. Their passage must join the run
  // when either the gate itself or a neighbouring segment falls, including retained outer posts.
  const wallAt = standingWallAt(world, ctx, terrain, () => true, { includeGatePassages: true });
  const line = joinedWalls({ terrain, wallAt, cellsOf: wallCellsOf(wallAt) }, fallen);
  const atTheGap = new Set<number>();
  for (const { wall, bandName } of breaches)
    if (bandName !== undefined && line.has(wall)) atTheGap.add(bandName);
  for (const { e, wall, resume, assault, band, bandName } of breaches) {
    if (!line.has(wall) && (bandName === undefined || !atTheGap.has(bandName))) continue;
    if (resume !== null && world.isAlive(resume)) {
      world.add(e, AttackOrder, { target: resume, assault, band });
      world.add(e, Engagement, engagementRecord(ctx.tick));
    } else {
      world.remove(e, AttackOrder);
    }
  }
}

/** A machine seat's attack-move resting after a refused chase picks its fights again: the fallen wall may
 *  be what sealed its enemy off. A human's march keeps its own short rest. */
function endMachineMarchRests(world: World, tick: number): void {
  for (const e of world.query(PlayerOrder)) {
    const attackMove = world.get(e, PlayerOrder).attackMove;
    if (attackMove === undefined || attackMove.blockedUntil <= tick) continue;
    const player = world.tryGet(e, Owner)?.player;
    if (player === undefined || !isMachinePlayer(world, player)) continue;
    const resting = world.mut(e, PlayerOrder).attackMove;
    if (resting !== undefined) resting.blockedUntil = tick;
  }
}

/**
 * The wall segment `e` must break to get along `route`, and where to stand: the first wall it may attack on
 * the route that treats every such wall as open ground, or a joined segment further along the line when the
 * first one's near-side nodes are all taken. Null when walls are not what blocks the way: the goal is
 * reachable as it is, out of reach for another reason, or barred only by walls `e` may not attack or whose
 * weapon has no house column to dent them with. The cheap refusals come first; past them an army shares the
 * walls, the refusals, the way to the line and the line itself ({@link breachWalls}).
 */
export function palisadeBarring(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  e: Entity,
  route: BarredRoute,
  walls: BreachableWalls = 'attackable',
): Breach | null {
  const player = world.tryGet(e, Owner)?.player;
  if (player === undefined || trySettlerIdentity(world, ctx.content, e) === undefined) return null;
  const arms = armedWith(world, ctx, e);
  if (arms === null || weaponDamageVsMaterial(arms.weapon, ARMOR_MATERIAL.HOUSE) <= 0) {
    return null;
  }
  const attackMove =
    world.tryGet(e, PlayerOrder)?.attackMove === undefined
      ? undefined
      : attackMoveBlocks(world, ctx, terrain, player);
  const blocked = attackMove?.blocked ?? routeStructureBlocks(world, ctx, terrain, e);
  const breakable = breachWalls(world, ctx, terrain, player, walls, blocked, attackMove?.gates);
  const { wallAt } = breakable;
  const { start, goal } = route;
  if (wallAt.size === 0) return null;
  // A route refused over a crowd or a far-off chase target is not a wall's doing.
  if (route.sealed !== true && !structureRouteSealed(world, ctx, terrain, start, goal, blocked)) return null;
  if (structureRouteSealed(world, ctx, terrain, start, goal, breakable.opened)) return null;
  const path = breakable.routeTowards(start, goal, ctx.tick, (a, b) =>
    structureSameRegion(world, ctx, terrain, a, b, blocked),
  );
  const hit = path === null ? null : firstWallOn(wallAt, path);
  if (hit === null) return null;
  // Only a breaker that strikes from beside the wall needs a node of its own; a shooter keeps its range.
  // One standing on a post has no near side to be dealt.
  if (arms.minRange > 1 || wallAt.has(hit.approach)) return { wall: hit.wall, stand: null };
  return breakable.lineAt(hit.wall, hit.approach).deal(heldStands(world, e));
}

/** The nodes breakers other than `breaker` were dealt. */
function heldStands(world: World, breaker: Entity): Set<NodeId> {
  const held = new Set<NodeId>();
  for (const e of world.query(AttackOrder)) {
    const stand = world.get(e, AttackOrder).breach?.stand;
    if (e !== breaker && stand !== undefined && stand !== null) held.add(stand);
  }
  return held;
}

/** Where `path` first meets a wall: the wall and the node it arrives from. */
function firstWallOn(
  wallAt: ReadonlyMap<NodeId, Entity>,
  path: readonly NodeId[],
): { readonly wall: Entity; readonly approach: NodeId } | null {
  for (let at = 0; at < path.length; at++) {
    const node = path[at];
    if (node === undefined) continue;
    const wall = wallAt.get(node);
    if (wall !== undefined) return { wall, approach: path[at - 1] ?? node };
  }
  return null;
}

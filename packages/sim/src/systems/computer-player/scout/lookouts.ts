import { hexDistanceBetween } from '@open-northland/data';
import { deathRecords, MoveGoal, PlayerOrder } from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../nav/halfcell.js';
import { HALF_ROW_PX, NODE_STEP_PX } from '../../../nav/node-circle.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import { homeBuildings, homeSettlers } from '../../ai-shared/home-roster.js';
import { type EnemyRoad, enemyRoads } from '../../ai-shared/military/approach/enemy-roads.js';
import { NODE_UNITS, UNREACHED } from '../../ai-shared/military/approach/start-ground.js';
import { type Raider, seatRaiders } from '../../ai-shared/military/defence/threat.js';
import { seatPlaysForGround } from '../../ai-shared/military/settlement-defence.js';
import { anchorNodeOf, firstRingNode } from '../../ai-shared/node-geometry.js';
import { fleeDestination } from '../../conflict/flee.js';
import type { SystemContext } from '../../context.js';
import { dynamicBlockOverlay } from '../../footprint/index.js';
import { isScoutJob } from '../../readviews/index.js';
import { fogHides, playerSeesNode } from '../../vision/gates.js';
import { BUILDING_VISION_NODES } from '../../vision/system.js';
import { seatBaseOf } from '../base.js';
import { TOWN_EDGE_SHARE_PCT, townEdgeOn } from '../build-order/towers/ways-in.js';
import { computerProfileOf } from '../difficulty.js';
import { minutesToTicks } from '../game-phase.js';
import { enemyHouseNodes } from '../military/march/route.js';
import { type ScoutDanger, scoutDanger } from './danger.js';

// Scouts who stand watch (owner ruling: one or a few of a large seat stand at key places of the map and give
// sight, so its towers, its army and its waves answer an attack while it is still on its way). Each stands beside
// one of the roads its enemies come by, out where a wave gathers before it goes in, and off the road by more
// than a fighter sees. Everything follows from the map, the town and where the men stand now.

/** The people of a seat that posts its first lookout, and how many more each further one takes (authored): one
 *  man in forty is not missed. */
const FIRST_LOOKOUT_PEOPLE = 60;
const PEOPLE_PER_LOOKOUT = 30;
/** The most lookouts of a seat (owner ruling: one or a few). */
const MOST_LOOKOUTS = 4;
/** How many people a seat may lose before it takes a lookout back (authored). */
const LOOKOUT_PEOPLE_MARGIN = 10;

/** Every house on a road, in percent: a wave gathers off the outermost. */
const EVERY_HOUSE_PCT = 100;

/** How far past the outermost house on the road a lookout stands, how near the town's edge he still serves, and the
 *  steps between the depths looked at (authored). A wave gathers 48 nodes off the houses, the town sees 20, and his 30
 *  nodes of sight join the two. */
const AHEAD_OF_HOUSES = 50 * NODE_UNITS;
const LEAST_AHEAD = 12 * NODE_UNITS;
const DEPTH_STEP = 8 * NODE_UNITS;

/** A lookout stands no farther than this share of the way to the enemy's start, in percent (authored), so he is
 *  never at the rival's door. */
const MOST_OF_ROAD_PCT = 50;

/** How far off the road he stands, in hex nodes, the first the ground allows (authored): an army walks some ten
 *  nodes either side of it, and a fighter sees 18. */
const OFF_ROAD_NODES: readonly number[] = [32, 27, 22];
/** How far from him the road runs at most, in world-metric nodes (authored): well inside his sight of 30. */
const SEES_ROAD_NODES = 24;
/** How much of the road either side of his place counts as passing him, in nodes of it (authored). */
const ROAD_BESIDE_NODES = 60;

/** How far off every known house of an enemy he stands, in hex nodes (authored): a town sends a man out at a
 *  stranger within its bows' watch of some 32. */
const OFF_ENEMY_HOUSE_NODES = 35;

/** How near his place he counts as standing on it, and how near one another two places are one, in hex nodes
 *  (authored). */
const AT_POST_NODES = 6;
const ONE_POST_NODES = 30;

/** How near an enemy fighter in sight comes before a lookout steps aside, and how clear of enemies the ground round
 *  him is before he turns back, in hex nodes (authored: a long bow shoots 23). An army that keeps to its road passes
 *  him by. */
const LEAVE_NODES = 24;
const CLEAR_NODES = 28;
/** How far one step aside takes him, in hex nodes, the first the ground allows (authored): no more than the enemy
 *  gains before he looks again, so he keeps what comes in sight. */
const ASIDE_NODES: readonly number[] = [7, 14, 24];

/** How long no lookout is sent where one was cut down (authored). */
const LOST_POST_TICKS = minutesToTicks(12);

/** The road from the enemy's start to the base, node by node, at the shortest. */
function roadNodes(terrain: TerrainGraph, { fromBase, fromEnemy }: EnemyRoad): NodeId[] {
  const nodes: NodeId[] = [];
  const neighbours: NodeId[] = [];
  let at: NodeId | null = fromEnemy.seed;
  while (at !== null) {
    nodes.push(at);
    let next: NodeId | null = null;
    let length = fromBase.lengthAt(at);
    const count = terrain.walkableNeighboursInto(at, neighbours);
    for (let i = 0; i < count; i++) {
      const to = neighbours[i] as NodeId;
      if (fromBase.lengthAt(to) >= length) continue;
      next = to;
      length = fromBase.lengthAt(to);
    }
    at = next;
  }
  return nodes;
}

function within(a: HalfCellNode, b: HalfCellNode, nodes: number): boolean {
  const x = (a.hx - b.hx) * NODE_STEP_PX;
  const y = (a.hy - b.hy) * HALF_ROW_PX;
  const reach = nodes * NODE_STEP_PX;
  return x * x + y * y <= reach * reach;
}

/** Where a lookout stands and the place on the road he watches. */
interface Lookout {
  readonly post: HalfCellNode;
  readonly place: HalfCellNode;
}

/** The posts worked out so far, by the road's two ends and the depth: a pure function of the terrain. */
const postsByTerrain = new WeakMap<TerrainGraph, Map<string, Lookout | null>>();

/** Where a lookout stands who watches `road` at `depth` march from the base: the open node nearest that place of
 *  it clear of the road by {@link OFF_ROAD_NODES}, or the place itself where the ground is too narrow to stand aside. */
function postBeside(terrain: TerrainGraph, road: EnemyRoad, depth: number): Lookout | null {
  let held = postsByTerrain.get(terrain);
  if (held === undefined) {
    held = new Map();
    postsByTerrain.set(terrain, held);
  }
  const key = `${road.fromBase.seed}:${road.fromEnemy.seed}:${depth}`;
  let post = held.get(key);
  if (post === undefined) {
    post = findPost(terrain, road, depth);
    held.set(key, post);
  }
  return post;
}

function findPost(terrain: TerrainGraph, road: EnemyRoad, depth: number): Lookout | null {
  const nodes = roadNodes(terrain, road);
  const at = nodes.findIndex((node) => road.fromBase.lengthAt(node) <= depth);
  if (at < 0) return null;
  const nodeOf = (node: NodeId): HalfCellNode => ({ hx: terrain.xOf(node), hy: terrain.yOf(node) });
  const place = nodeOf(nodes[at] as NodeId);
  const beside = nodes.slice(Math.max(0, at - ROAD_BESIDE_NODES), at + ROAD_BESIDE_NODES).map(nodeOf);
  for (const clear of OFF_ROAD_NODES) {
    const post = firstRingNode(place.hx, place.hy, 2 * SEES_ROAD_NODES, (hx, hy) => {
      if (!terrain.inBounds(hx, hy) || road.fromBase.lengthAt(terrain.nodeAt(hx, hy)) === UNREACHED)
        return false;
      const spot = { hx, hy };
      return within(spot, place, SEES_ROAD_NODES) && beside.every((node) => hexDistance(node, spot) >= clear);
    });
    if (post !== null) return { post, place };
  }
  return { post: place, place };
}

/** How many lookouts a seat of `people` posts, or keeps when it has posted them. */
function lookoutsFor(people: number): number {
  if (people < FIRST_LOOKOUT_PEOPLE) return 0;
  return Math.min(MOST_LOOKOUTS, 1 + Math.floor((people - FIRST_LOOKOUT_PEOPLE) / PEOPLE_PER_LOOKOUT));
}

/**
 * The places `player`'s lookouts stand at, the nearest enemy's road first: one beside each road its living enemies
 * come by, {@link AHEAD_OF_HOUSES} past the outermost house, or nearer where an enemy's houses or bows, or a scout
 * who fell there lately, forbid it. A road a house sees there already, or somebody else of the seat's side with none
 * of the `scouts` near, needs no man. Costs the seat's houses and the enemies' it knows.
 */
export function lookoutPosts(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  scouts: readonly Entity[],
  danger: ScoutDanger = scoutDanger(world, ctx, player),
): HalfCellNode[] {
  const base = seatBaseOf(world, ctx, player);
  const anchor = base === null ? null : anchorNodeOf(world, base);
  if (anchor === null) return [];
  const roads = enemyRoads(world, ctx, terrain, player, anchor);
  if (roads.length === 0) return [];
  const houses = homeBuildings(world, ctx, player).flatMap((e) => anchorNodeOf(world, e) ?? []);
  const theirs = enemyHouseNodes(world, ctx, player);
  const fallen = fallenScouts(world, ctx, player);
  const forbidden = (post: HalfCellNode): boolean =>
    danger.covers(post.hx, post.hy) ||
    theirs.some((house) => hexDistance(house, post) <= OFF_ENEMY_HOUSE_NODES) ||
    fallen.some((at) => hexDistance(at, post) <= ONE_POST_NODES);
  const watched = ({ post, place }: Lookout): boolean =>
    houses.some((house) => within(house, place, BUILDING_VISION_NODES)) ||
    (playerSeesNode(ctx.fog, player, place.hx, place.hy) &&
      !scouts.some((e) => {
        const at = anchorNodeOf(world, e);
        return at !== null && hexDistance(at, post) <= ONE_POST_NODES;
      }));
  const posts: HalfCellNode[] = [];
  for (const road of roads) {
    const outermost = townEdgeOn(terrain, road, houses, EVERY_HOUSE_PCT);
    const edge = townEdgeOn(terrain, road, houses, TOWN_EDGE_SHARE_PCT);
    const farthest = Math.min(
      outermost + AHEAD_OF_HOUSES,
      Math.floor((road.length * MOST_OF_ROAD_PCT) / 100),
    );
    for (
      let depth = Math.floor(farthest / DEPTH_STEP) * DEPTH_STEP;
      depth >= edge + LEAST_AHEAD;
      depth -= DEPTH_STEP
    ) {
      const lookout = postBeside(terrain, road, depth);
      if (lookout === null || forbidden(lookout.post)) continue;
      const { post } = lookout;
      if (!posts.some((other) => hexDistance(other, post) <= ONE_POST_NODES) && !watched(lookout))
        posts.push(post);
      break;
    }
  }
  return posts;
}

/** Where the seat's scouts were cut down within {@link LOST_POST_TICKS}. */
function fallenScouts(world: World, ctx: SystemContext, player: number): HalfCellNode[] {
  return deathRecords(world, player).flatMap(({ tick, cause, at, jobType }) =>
    at === undefined ||
    cause !== 'combat' ||
    !isScoutJob(ctx.content, jobType) ||
    ctx.tick - tick > LOST_POST_TICKS
      ? []
      : [at],
  );
}

/** Whether `player`'s seat has the people for a lookout, its level posts any, and the fog hides something. A seat that
 *  plays for ground posts none: its own men there see the armies pass, and a lone man between so many of them falls
 *  (measured). */
function postsLookouts(world: World, ctx: SystemContext, player: number): boolean {
  if (!fogHides(ctx.fog) || !computerProfileOf(world, player).lookouts) return false;
  if (seatPlaysForGround(world, player)) return false;
  return lookoutsFor(homeSettlers(world, ctx, player).length + LOOKOUT_PEOPLE_MARGIN) > 0;
}

/** How many of `player`'s `scouts` stand watch beside the one who runs its errands: as many as its people allow and
 *  its enemies' roads ask for, none where it posts none ({@link postsLookouts}). */
export function lookoutsWanted(
  world: World,
  ctx: SystemContext,
  player: number,
  scouts: readonly Entity[],
): number {
  const terrain = ctx.terrain;
  if (terrain === undefined || !postsLookouts(world, ctx, player)) return 0;
  const people = homeSettlers(world, ctx, player).length;
  const held = Math.max(0, scouts.length - 1);
  const wanted = Math.max(lookoutsFor(people), Math.min(held, lookoutsFor(people + LOOKOUT_PEOPLE_MARGIN)));
  return wanted === 0 ? 0 : Math.min(wanted, lookoutPosts(world, ctx, terrain, player, scouts).length);
}

/** Which scout runs the seat's errands, undefined for none, and the orders of the others. */
export interface Watch {
  readonly errands: Entity | undefined;
  readonly commands: readonly PlayerCommand[];
}

/**
 * The watch `player`'s `scouts` keep. Of those who hold no post the one farthest from `home` runs the errands, so he
 * who is out goes on. Each of the others goes to the place nearest him ({@link lookoutPosts}), unless an enemy in
 * sight stands on the way, and stands there with no further order; he steps aside before a fighter who comes near and
 * turns back once he sees none. One without a place goes `home`. Those not `free` are left to what they do.
 */
export function keepWatch(
  world: World,
  ctx: SystemContext,
  player: number,
  scouts: readonly Entity[],
  home: HalfCellNode | null,
  free: (scout: Entity) => boolean,
): Watch {
  const terrain = ctx.terrain;
  const [first] = scouts;
  if (terrain === undefined || !postsLookouts(world, ctx, player)) return { errands: first, commands: [] };
  const posts = lookoutPosts(world, ctx, terrain, player, scouts);
  const spare = scouts.filter((e) => !posts.some((post) => holdsPost(world, terrain, e, post)));
  const errands = farthestFrom(world, spare, home);
  const commands: PlayerCommand[] = [];
  const raiders = seatRaiders(world, ctx, terrain, player);
  const waiting: { readonly scout: Entity; readonly at: HalfCellNode }[] = [];
  for (const scout of scouts) {
    const at = anchorNodeOf(world, scout);
    if (scout === errands || at === null || !free(scout)) continue;
    const near = raidersWithin(raiders, at, CLEAR_NODES);
    if (near.some((r) => hexDistanceBetween(r.x, r.y, at.hx, at.hy) <= LEAVE_NODES)) {
      const away = stepAside(world, ctx, terrain, at, near);
      if (away !== null && !headsAway(world, terrain, scout, near)) {
        commands.push({ kind: 'moveUnit', entity: scout, x: away.hx, y: away.hy });
      }
    } else if (near.length === 0) waiting.push({ scout, at });
  }
  for (const post of posts) {
    let best = -1;
    for (const [i, { at }] of waiting.entries())
      if (best < 0 || hexDistance(at, post) < hexDistance(waiting[best]?.at ?? at, post)) best = i;
    const [man] = best < 0 ? [] : waiting.splice(best, 1);
    if (man === undefined) break;
    const { goal } = headingOf(world, terrain, man.scout);
    if (hexDistance(goal ?? man.at, post) <= AT_POST_NODES || barred(raiders, man.at, post)) continue;
    commands.push({ kind: 'moveUnit', entity: man.scout, x: post.hx, y: post.hy });
  }
  if (home === null) return { errands, commands };
  for (const { scout, at } of waiting) {
    if (world.has(scout, PlayerOrder) || hexDistance(at, home) <= ONE_POST_NODES) continue;
    commands.push({ kind: 'moveUnit', entity: scout, x: home.hx, y: home.hy });
  }
  return { errands, commands };
}

/** Where `scout` stands and where an order takes him, null while none does. */
function headingOf(
  world: World,
  terrain: TerrainGraph,
  scout: Entity,
): { readonly at: HalfCellNode | null; readonly goal: HalfCellNode | null } {
  const goal = world.has(scout, PlayerOrder) ? world.tryGet(scout, MoveGoal)?.cell : undefined;
  return {
    at: anchorNodeOf(world, scout),
    goal: goal === undefined ? null : { hx: terrain.xOf(goal), hy: terrain.yOf(goal) },
  };
}

/** Whether `scout` stands about `post` or walks to it. */
function holdsPost(world: World, terrain: TerrainGraph, scout: Entity, post: HalfCellNode): boolean {
  const { at, goal } = headingOf(world, terrain, scout);
  const place = goal ?? at;
  return place !== null && hexDistance(place, post) <= ONE_POST_NODES;
}

/** The one of `scouts` who stands farthest from `home`, the first of those as far. */
function farthestFrom(
  world: World,
  scouts: readonly Entity[],
  home: HalfCellNode | null,
): Entity | undefined {
  let farthest = scouts[0];
  let most = -1;
  for (const scout of scouts) {
    const at = anchorNodeOf(world, scout);
    const distance = at === null || home === null ? 0 : hexDistance(at, home);
    if (distance <= most) continue;
    farthest = scout;
    most = distance;
  }
  return farthest;
}

function raidersWithin(raiders: readonly Raider[], at: HalfCellNode, nodes: number): Raider[] {
  return raiders.filter((r) => hexDistanceBetween(r.x, r.y, at.hx, at.hy) <= nodes);
}

/** Whether one of the `raiders` in sight stands about the way from `from` to `to`. */
function barred(raiders: readonly Raider[], from: HalfCellNode, to: HalfCellNode): boolean {
  const way = hexDistance(from, to) + LEAVE_NODES;
  return raiders.some(
    ({ x, y }) => hexDistanceBetween(x, y, from.hx, from.hy) + hexDistanceBetween(x, y, to.hx, to.hy) <= way,
  );
}

/** Where a lookout at `at` steps from the fighters `near` him, null when they have him boxed in. */
function stepAside(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  at: HalfCellNode,
  near: readonly Raider[],
): HalfCellNode | null {
  const here = terrain.nodeAtClamped(at.hx, at.hy);
  const cells = near.map((r) => terrain.nodeAt(r.x, r.y));
  const blocked = dynamicBlockOverlay(world, ctx, terrain);
  for (const step of ASIDE_NODES) {
    const to = fleeDestination(terrain, blocked, here, cells, step);
    if (to !== here) return { hx: terrain.xOf(to), hy: terrain.yOf(to) };
  }
  return null;
}

/** Whether `scout` already walks to a place clear of the fighters `near` him. */
function headsAway(world: World, terrain: TerrainGraph, scout: Entity, near: readonly Raider[]): boolean {
  const { goal } = headingOf(world, terrain, scout);
  return goal !== null && raidersWithin(near, goal, LEAVE_NODES).length === 0;
}

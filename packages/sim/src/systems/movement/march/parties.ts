import type { ContentSet } from '@open-northland/data';
import {
  AttackOrder,
  Engagement,
  Owner,
  PathFollow,
  PathRequest,
  PathRoute,
  PlayerOrder,
  Position,
  RouteMarch,
} from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { BlockOverlay } from '../../../nav/block-overlay.js';
import { nodeHxOfPosition, nodeHyOfPosition } from '../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { isValidNodeId } from '../../spatial/nodes.js';
import { hasBodyCollision } from '../collision/owned-fighters.js';
import { NO_PLAYER, type PathDrain } from '../path-drain.js';
import { freePlace, type RouteAsk, routeAskOf } from '../route-ask.js';
import { gathered, START_SQUARE_NODES } from './bands.js';
import type { Marcher } from './files.js';
import { bandOf, isMarching } from './marching.js';
import { type MateWalk, marchEnds } from './plan.js';

/** A man's part in his band's march: the place dealt to him, the ordered node it stands for, and his route
 *  there, null when he has to find one himself. */
export interface MarchWay {
  readonly goal: NodeId;
  readonly asked: NodeId;
  readonly path: NodeId[] | null;
}

/** Men ordered in one tick who walk side by side. */
interface MarchParty {
  readonly asks: readonly RouteAsk[];
  /** Whether they may take one another's places: one order dealt them out, or they were all sent to one. */
  readonly interchangeable: boolean;
}

/**
 * Ways side by side for the men ordered off together: those of one band, those sent to one node, and those
 * sent to places near one another. A man missing from the answer is routed alone.
 */
export function layMarches(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  drain: PathDrain,
  requests: readonly Entity[],
): ReadonlyMap<Entity, MarchWay> {
  const ways = new Map<Entity, MarchWay>();
  const asks: RouteAsk[] = [];
  for (let i = 0; i < requests.length; i++) {
    const e = requests[i] as Entity;
    const walks = world.has(e, PlayerOrder) && !world.has(e, Engagement);
    if (!walks && !world.has(e, AttackOrder)) continue;
    const req = world.get(e, PathRequest);
    if (req.failed || req.grind || req.retainRoute) continue;
    const ask = routeAskOf(world, ctx, terrain, drain, e, req);
    if (ask.traversal !== 'land' || ask.player === undefined || ask.chases === walks) continue;
    if (!isValidNodeId(terrain, ask.start) || !isValidNodeId(terrain, ask.goal)) continue;
    asks.push(ask);
  }
  for (const party of marchParties(world, terrain, asks)) layMarch(world, ctx, terrain, drain, party, ways);
  return ways;
}

/** Places nearer one another than this, in nodes, are marched to side by side. Authored. */
const PLACE_SQUARE_NODES = 12;

function marchParties(world: World, terrain: TerrainGraph, asks: readonly RouteAsk[]): MarchParty[] {
  const parties: MarchParty[] = [];
  const split = <Key>(among: readonly RouteAsk[], keyOf: (ask: RouteAsk) => Key): Map<Key, RouteAsk[]> => {
    const groups = new Map<Key, RouteAsk[]>();
    for (const ask of among) {
      const key = keyOf(ask);
      const group = groups.get(key);
      if (group === undefined) groups.set(key, [ask]);
      else group.push(ask);
    }
    return groups;
  };
  for (const underOne of split(asks, (ask) => ask.searched ?? ask.structures).values()) {
    for (const [band, men] of split(underOne, (ask) => bandOf(world, ask.e)?.band)) {
      if (band !== undefined) {
        parties.push({ asks: men, interchangeable: men[0]?.chases === false });
        continue;
      }
      const scattered: RouteAsk[] = [];
      for (const sent of split(men, (ask) => ask.goal).values()) {
        if (sent.length === 1 || sent[0]?.chases === true) scattered.push(...sent);
        else for (const asks of near(terrain, sent, 'start')) parties.push({ asks, interchangeable: true });
      }
      for (const toOnePlace of near(terrain, scattered, 'goal'))
        for (const asks of near(terrain, toOnePlace, 'start')) parties.push({ asks, interchangeable: false });
    }
  }
  return parties.filter((party) => party.asks.length > 1);
}

/** `asks` whose starts or goals lie near one another, group by group. */
function near(terrain: TerrainGraph, asks: readonly RouteAsk[], end: 'start' | 'goal'): RouteAsk[][] {
  const edge = end === 'start' ? START_SQUARE_NODES : PLACE_SQUARE_NODES;
  const nodes = asks.map((ask) => ask[end]);
  return gathered(terrain, nodes, edge).map((group) => group.map((i) => asks[i] as RouteAsk));
}

/** Deal `party` places apart from one another and lay their ways into `ways`. */
function layMarch(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  drain: PathDrain,
  party: MarchParty,
  ways: Map<Entity, MarchWay>,
): void {
  const { asks, interchangeable } = party;
  const first = asks[0];
  if (first === undefined) return;
  const { structures, bodies, marching, player = NO_PLAYER } = first;
  const { claimedStandIns, spent } = drain;
  const taken = new Set(claimedStandIns);
  const askedAt = new Map<NodeId, NodeId>();
  const men: Marcher<Entity>[] = asks.map((ask) => {
    // A chase ends beside its target, and a man on a route of points turns off before he comes to one.
    const place =
      ask.chases || world.has(ask.e, RouteMarch)
        ? ask.goal
        : freePlace(world, ctx, terrain, drain, ask, taken, asks.length);
    taken.add(place);
    askedAt.set(place, ask.goal);
    return { key: ask.e, start: ask.start, goal: place };
  });
  drain.refreshGroup();
  const ends = marchEnds(terrain, men);
  let blocked: BlockOverlay = first.searched ?? structures;
  const guideUnder = (overlay: BlockOverlay): NodeId[] | null =>
    drain.routeUnder(overlay, ends.start, ends.goal, true, player, marching, 'land', false);
  let guide = guideUnder(blocked);
  if (guide === null && marching && bodies !== null) {
    // An attack-move goes for the bodies it fights when they seal its goal off.
    const through = drain.besideTargetsFor(player, structures, marching);
    if (through.posts < bodies.posts) {
      blocked = through;
      guide = guideUnder(through);
    }
  }
  if (guide === null) return;
  const occupied = bodies === null ? undefined : drain.occupied(structures);
  const plans = drain.marchPlanner().plan(guide, blocked, occupied, men, interchangeable, spent);
  for (const [e, { path, goal }] of plans) {
    const asked = askedAt.get(goal) ?? goal;
    ways.set(e, { path, goal, asked });
    if (goal !== asked) claimedStandIns.add(goal);
  }
}

/** How far off, in nodes either way, a mate may be and still come to walk beside a man setting out. Authored:
 *  a cost guard past the depth of a large band. */
const MATE_REACH_NODES = 48;

/** The walks of `player`'s other soldiers marching near `e`, in no particular order. */
export function matesOf(world: World, content: ContentSet, e: Entity, player: number): MateWalk[] {
  const mates: MateWalk[] = [];
  const here = world.get(e, Position);
  const hx = nodeHxOfPosition(here.x, here.y);
  const hy = nodeHyOfPosition(here.x, here.y);
  for (const mate of world.query(PlayerOrder, PathFollow, PathRoute, Position)) {
    if (mate === e || world.tryGet(mate, Owner)?.player !== player) continue;
    const p = world.get(mate, Position);
    if (Math.abs(nodeHxOfPosition(p.x, p.y) - hx) > MATE_REACH_NODES) continue;
    if (Math.abs(nodeHyOfPosition(p.x, p.y) - hy) > MATE_REACH_NODES) continue;
    if (!isMarching(world, mate) || !hasBodyCollision(world, content, mate)) continue;
    mates.push({ stops: world.get(mate, PathRoute).nodes, next: world.get(mate, PathFollow).index });
  }
  return mates;
}

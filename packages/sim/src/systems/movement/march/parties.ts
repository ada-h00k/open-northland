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
import { type Crowd, freePlace, type RouteAsk, routeAskOf } from '../route-ask.js';
import { gathered, START_SQUARE_NODES } from './bands.js';
import type { Marcher } from './files.js';
import { bandOf, isMarching } from './marching.js';
import { type MateWalk, middleMan, type PlannedMarch } from './plan.js';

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
    // One the structures cut off is refused alone; an attack-move breaks through them.
    if (!ask.attackMoves && drain.sealedApart(ask.start, ask.goal)) continue;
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
  const { claimedStandIns } = drain;
  const taken = new Set(claimedStandIns);
  const crowd: Crowd = { size: asks.length, round: new Map() };
  const askedAt = new Map<NodeId, NodeId>();
  const men: Marcher<Entity>[] = asks.map((ask) => {
    // A chase ends beside its target, and a man on a route of points turns off before he comes to one.
    const place =
      ask.chases || world.has(ask.e, RouteMarch)
        ? ask.goal
        : freePlace(world, ctx, terrain, drain, ask, taken, crowd);
    taken.add(place);
    askedAt.set(place, ask.goal);
    return { key: ask.e, start: ask.start, goal: place };
  });
  drain.refreshGroup();
  // The men a guide leaves behind, on the far bank of a river say, set out on a guide of their own.
  for (let left = men; left.length > 1; left = left.filter((man) => !ways.has(man.key))) {
    const plans = planAlongGuide(terrain, drain, first, left, interchangeable);
    if (plans === null || plans.size === 0) return;
    for (const [e, { path, goal }] of plans) {
      const asked = askedAt.get(goal) ?? goal;
      ways.set(e, { path, goal, asked });
      if (goal !== asked) claimedStandIns.add(goal);
    }
  }
}

/** Ways for `men`, who route over the ground of `ask`, along the way of their middle man; null when he has
 *  none. */
function planAlongGuide(
  terrain: TerrainGraph,
  drain: PathDrain,
  ask: RouteAsk,
  men: readonly Marcher<Entity>[],
  interchangeable: boolean,
): ReadonlyMap<Entity, PlannedMarch> | null {
  const { structures, bodies, searched, attackMoves, player = NO_PLAYER } = ask;
  const middle = middleMan(terrain, men);
  if (middle === undefined) return null;
  let blocked: BlockOverlay = searched ?? structures;
  const guideUnder = (overlay: BlockOverlay): NodeId[] | null =>
    drain.routeUnder(overlay, middle.start, middle.goal, true, player, attackMoves, 'land', false);
  let guide = guideUnder(blocked);
  if (guide === null && attackMoves && bodies !== null) {
    // An attack-move goes for the bodies it fights when they seal its goal off.
    const through = drain.besideTargetsFor(player, structures, attackMoves);
    if (through.posts < bodies.posts) {
      blocked = through;
      guide = guideUnder(through);
    }
  }
  if (guide === null) return null;
  const occupied = bodies === null ? undefined : drain.occupied(structures);
  return drain.marchPlanner().plan(guide, blocked, occupied, men, interchangeable, drain.spent);
}

/** How far off, in nodes either way, a mate may be and still come to walk beside a man setting out. Authored:
 *  a cost guard past the depth of a large band. */
const MATE_REACH_NODES = 48;

interface MarchingMate extends MateWalk {
  readonly hx: number;
  readonly hy: number;
}

/**
 * The soldiers already on the march when a routing pass begins, whom a man setting out in it walks beside. The
 * men routed in the pass itself are left out: they have their lanes, and a crowd routed one by one would
 * otherwise weigh every pair of its men. Each player's are gathered once a pass.
 */
export class MarchingMates {
  private readonly asking: ReadonlySet<Entity>;
  private readonly byPlayer = new Map<number, readonly MarchingMate[]>();

  constructor(
    private readonly world: World,
    private readonly content: ContentSet,
    requests: readonly Entity[],
  ) {
    this.asking = new Set(requests);
  }

  /** The walks of `player`'s soldiers attackMoves near `e`, in no particular order. */
  near(e: Entity, player: number): MateWalk[] {
    const here = this.world.get(e, Position);
    const hx = nodeHxOfPosition(here.x, here.y);
    const hy = nodeHyOfPosition(here.x, here.y);
    return this.of(player).filter(
      (mate) => Math.abs(mate.hx - hx) <= MATE_REACH_NODES && Math.abs(mate.hy - hy) <= MATE_REACH_NODES,
    );
  }

  private of(player: number): readonly MarchingMate[] {
    const held = this.byPlayer.get(player);
    if (held !== undefined) return held;
    const { world, content } = this;
    const mates: MarchingMate[] = [];
    for (const e of world.query(PlayerOrder, PathFollow, PathRoute, Position)) {
      if (this.asking.has(e) || world.tryGet(e, Owner)?.player !== player) continue;
      if (!isMarching(world, e) || !hasBodyCollision(world, content, e)) continue;
      const p = world.get(e, Position);
      mates.push({
        hx: nodeHxOfPosition(p.x, p.y),
        hy: nodeHyOfPosition(p.x, p.y),
        stops: world.get(e, PathRoute).nodes,
        next: world.get(e, PathFollow).index,
      });
    }
    this.byPlayer.set(player, mates);
    return mates;
  }
}

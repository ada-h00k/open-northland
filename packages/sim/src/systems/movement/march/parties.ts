import { AttackOrder, Engagement, PathRequest, PlayerOrder, RouteMarch } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { BlockOverlay } from '../../../nav/block-overlay.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { isValidNodeId } from '../../spatial/nodes.js';
import { NO_PLAYER, type PathDrain } from '../path-drain.js';
import { type Crowd, freePlace, type RouteAsk, routeAskOf } from '../route-ask.js';
import { nearGroups, START_SQUARE_NODES } from './bands.js';
import type { Marcher } from './files.js';
import { bandOf } from './marching.js';
import { MARCH_MIN_NODES, middleMan, type PlannedMarch } from './plan.js';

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
    // Soldiers alone march: a civilian walks through others and needs no lane. A chase kept from an ordered walk
    // asks for itself.
    if (ask.bodies === null || ask.player === undefined || ask.chases === walks) continue;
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
  return nearGroups(terrain, nodes, edge).map((group) => group.map((i) => asks[i] as RouteAsk));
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
  const deal = (e: Entity, goal: NodeId, path: NodeId[] | null): void => {
    ways.set(e, { path, goal, asked: askedAt.get(goal) ?? goal });
    // Chasers meet at one node and find their own places round it.
    if (!first.chases) claimedStandIns.add(goal);
  };
  drain.refreshGroup();
  // The men a guide leaves behind, on the far bank of a river say, set out on a guide of their own.
  let unshared = 0;
  let left = men;
  while (left.length > 1) {
    const way = planAlongGuide(terrain, drain, first, left, interchangeable);
    if (way === null) return;
    const { middle, guide, plans } = way;
    for (const [e, { path, goal }] of plans) deal(e, goal, path);
    if (plans.size === 0) {
      if ((guide !== null && guide.length < MARCH_MIN_NODES) || ++unshared > UNSHARED_GUIDES_MAX) {
        // Everybody finds his own way to the place dealt to him.
        for (const { key, goal } of left) deal(key, goal, null);
        return;
      }
      if (guide !== null) deal(middle.key, middle.goal, guide);
    }
    left = left.filter((man) => man !== middle && !ways.has(man.key));
  }
  for (const { key, goal } of left) deal(key, goal, null);
}

/** Middle men a party tries whose way is theirs alone or who have none, after which the men left find their
 *  own ways. Authored: a cost guard. */
const UNSHARED_GUIDES_MAX = 3;

/** The way of a party's middle man, null when he is cut off, and the ways planned along it. */
interface GuidedMarch {
  readonly middle: Marcher<Entity>;
  readonly guide: NodeId[] | null;
  readonly plans: ReadonlyMap<Entity, PlannedMarch>;
}

/** Ways for `men`, who route over the ground of `ask`, along the way of their middle man; null when they have
 *  no middle man. */
function planAlongGuide(
  terrain: TerrainGraph,
  drain: PathDrain,
  ask: RouteAsk,
  men: readonly Marcher<Entity>[],
  interchangeable: boolean,
): GuidedMarch | null {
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
  if (guide === null) return { middle, guide, plans: new Map() };
  const occupied = bodies === null ? undefined : drain.occupied(structures);
  const plans = drain.marchPlanner().plan(guide, blocked, occupied, men, interchangeable, drain.spent);
  return { middle, guide, plans };
}

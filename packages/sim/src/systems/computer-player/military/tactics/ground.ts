import { MoveGoal, PlayerOrder } from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { hexDistance } from '../../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../../nav/terrain/index.js';
import type { EnemyArmy } from '../../../ai-shared/military/defence/index.js';
import type { SystemContext } from '../../../context.js';
import { entityNode } from '../../../spatial/nodes.js';
import { nodeOf } from '../march/geometry.js';
import type { CoverFire } from './cover-fire.js';
import type { Stands } from './stands.js';
import { type Strength, standing, strengthOf, sumOf } from './strength.js';

// Where the men called in before an enemy army gather. Shares are in permille of `standing` (`strength.ts`).

/** How much the front stand and the ground the men hold already count over another, in percent (authored). */
const FRONT_FAVOUR_PCT = 130;
const HELD_FAVOUR_PCT = 150;

/** How near a ground, in map points, a man counts as there whoever is nearer (authored): a band's width. */
const GROUND_REACH_NODES = 16;

/** How far from the ground they hold the men gather while they stand even there, in map points (authored): half a
 *  minute's walk. */
const NEAR_HELD_NODES = 50;
/** From what standing the men hold near where they are (authored): an even fight. */
const HOLD_FROM = 1000;

const PERCENT = 100;

/**
 * Where the men gather: near the ground most of them hold already while they stand even with the enemy there, for
 * men walked to the far end of their town leave him the houses in between; else, the weaker, wherever they stand
 * best, which is under the towers of their base. A ground's worth counts who comes there ahead of the enemy and the
 * houses' help; the stand under the towers on his way is favoured ({@link FRONT_FAVOUR_PCT}), and more so the ground
 * held already ({@link HELD_FAVOUR_PCT}), which keeps men from being walked from stand to stand.
 */
export function groundFor(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  stands: Stands,
  armies: readonly EnemyArmy[],
  foes: Strength,
  fire: CoverFire,
  theirFire: CoverFire,
  onHomeGround: (x: number, y: number) => boolean,
  men: readonly Entity[],
): NodeId {
  const places = men.map((e) => ({
    at: nodeOf(terrain, entityNode(world, terrain, e)),
    strength: strengthOf(world, ctx, [e]),
  }));
  const worth = (node: NodeId): number => {
    const ground = nodeOf(terrain, node);
    let enemyWalk = Number.POSITIVE_INFINITY;
    for (const { centre } of armies) enemyWalk = Math.min(enemyWalk, hexDistance(centre, ground));
    const reach = Math.max(enemyWalk, GROUND_REACH_NODES);
    const there = places.filter(({ at }) => hexDistance(at, ground) <= reach).map((p) => p.strength);
    return standing(sumOf(there), foes, fire.at(ground), theirFire.at(ground));
  };
  const held = heldGround(world, terrain, men);
  const heldAt = nodeOf(terrain, held);
  const [first] = armies;
  const front = first === undefined ? null : stands.toward(first.centre);
  const grounds = stands.behind.map((node) => ({ node, worth: worth(node), favour: PERCENT }));
  if (front !== null) grounds.push({ node: front, worth: worth(front), favour: FRONT_FAVOUR_PCT });
  if (onHomeGround(heldAt.hx, heldAt.hy) && theirFire.at(heldAt) === 0)
    grounds.push({ node: held, worth: worth(held), favour: HELD_FAVOUR_PCT });
  const bestOf = (among: typeof grounds) =>
    among.reduce<(typeof grounds)[number] | null>(
      (best, g) => (best === null || g.worth * g.favour > best.worth * best.favour ? g : best),
      null,
    );
  const near = bestOf(
    grounds.filter(({ node }) => hexDistance(nodeOf(terrain, node), heldAt) <= NEAR_HELD_NODES),
  );
  if (near !== null && near.worth >= HOLD_FROM) return near.node;
  return (bestOf(grounds) ?? near)?.node ?? held;
}

/** The edge of the squares {@link heldGround} counts men in (authored): a formed band's width. */
const HELD_SQUARE_NODES = 16;

/** The place most of `men` stand at or walk to: the node of the lowest of them in the fullest square. */
function heldGround(world: World, terrain: TerrainGraph, men: readonly Entity[]): NodeId {
  const squares = new Map<string, { count: number; node: NodeId }>();
  let best: { count: number; node: NodeId } | null = null;
  for (const e of men) {
    const node = headingOf(world, terrain, e);
    const key = `${Math.floor(terrain.xOf(node) / HELD_SQUARE_NODES)},${Math.floor(terrain.yOf(node) / HELD_SQUARE_NODES)}`;
    const held = squares.get(key) ?? { count: 0, node };
    held.count++;
    squares.set(key, held);
    if (best === null || held.count > best.count) best = held;
  }
  return best?.node ?? (0 as NodeId);
}

/** Where `e` walks on an order, else where he stands. */
export function headingOf(world: World, terrain: TerrainGraph, e: Entity): NodeId {
  const order = world.tryGet(e, PlayerOrder);
  const goal = order?.attackMove?.goal ?? order?.pendingGoal;
  return goal ?? (order && world.tryGet(e, MoveGoal)?.cell) ?? entityNode(world, terrain, e);
}

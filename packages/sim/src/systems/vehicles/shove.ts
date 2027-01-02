import { Chat } from '../../components/index.js';
import type { World } from '../../ecs/world.js';
import type { BlockOverlay } from '../../nav/block-overlay.js';
import type { HalfCellNode } from '../../nav/halfcell.js';
import { hasOpenSide } from '../../nav/nearest.js';
import { ringSearch, STAND_SEARCH_CAP } from '../../nav/ring-search.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import type { SystemContext } from '../context.js';
import { buildingDoorwayNodes, discOffsets, dynamicBlockOverlay } from '../footprint/index.js';
import { isTravelling, redirectRoute } from '../movement/nav-state.js';
import { atomicHoldsSettler } from '../settlers/atomics/busy.js';
import { endChat } from '../social/gossip/drive.js';
import type { NodeBuckets } from '../spatial/nodes.js';

/** Each route's nodes by their index, so a shove asks whether a node lies ahead in a few lookups. Keyed
 *  by the route array, which a drive replaces and never edits; derived, so it cannot change a result. */
const routeIndexes = new WeakMap<readonly HalfCellNode[], Map<NodeId, number>>();

function routeIndexOf(terrain: TerrainGraph, route: readonly HalfCellNode[]): Map<NodeId, number> {
  let index = routeIndexes.get(route);
  if (index === undefined) {
    index = new Map();
    for (const [i, { hx, hy }] of route.entries()) {
      if (terrain.inBounds(hx, hy)) index.set(terrain.nodeAt(hx, hy), i);
    }
    routeIndexes.set(route, index);
  }
  return index;
}

/** Whether `node` lies under the footprint of `entered` or of a route node from index `step` on: some
 *  footprint centre lies within `logicSize` of it. */
function underRouteFootprint(
  terrain: TerrainGraph,
  node: NodeId,
  entered: NodeId,
  index: ReadonlyMap<NodeId, number>,
  step: number,
  logicSize: number,
): boolean {
  const x = terrain.xOf(node);
  const y = terrain.yOf(node);
  const offsets = discOffsets(logicSize, y);
  for (let i = 0; i < offsets.length; i++) {
    const offset = offsets[i] as HalfCellNode;
    const hx = x + offset.hx;
    const hy = y + offset.hy;
    if (!terrain.inBounds(hx, hy)) continue;
    const centre = terrain.nodeAt(hx, hy);
    if (centre === entered || (index.get(centre) ?? -1) >= step) return true;
  }
  return false;
}

/**
 * Send every owned settler standing inside the footprint arriving at `entered` to the nearest open node
 * outside the footprints of the whole remaining route, so one shove clears the way. `standing` holds the
 * stationary owned settlers by node; a settler mid-walk, or sent off by a shove earlier this tick, leaves
 * on its own and one held by an atomic finishes it first; a standing settler's own goal and chat give
 * way. An unowned animal is not shoved: its next wander leg steps off the disc. Approximation: how the
 * original picks the spot it sends a settler to is unconfirmed.
 */
export function shoveSettlers(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  standing: NodeBuckets,
  entered: HalfCellNode,
  route: readonly HalfCellNode[],
  step: number,
  logicSize: number,
): void {
  let blocked: BlockOverlay | undefined;
  let doorways: ReadonlySet<NodeId> | undefined;
  const enteredNode = terrain.nodeAtClamped(entered.hx, entered.hy);
  const claimed = new Set<NodeId>();
  // The disc in ring order from the anchor outward, which decides who claims a landing first.
  const offsets = discOffsets(logicSize, entered.hy);
  for (let i = 0; i < offsets.length; i++) {
    const offset = offsets[i] as HalfCellNode;
    const hx = entered.hx + offset.hx;
    const hy = entered.hy + offset.hy;
    for (const settler of standing.at(hx, hy)) {
      if (isTravelling(world, settler) || atomicHoldsSettler(world, settler)) continue;
      const from = terrain.nodeAtClamped(hx, hy);
      blocked ??= dynamicBlockOverlay(world, ctx, terrain);
      const walls = blocked;
      const index = routeIndexOf(terrain, route);
      doorways ??= buildingDoorwayNodes(world, ctx, terrain);
      const avoid = doorways;
      const free = (n: NodeId): boolean =>
        !walls.has(n) &&
        !claimed.has(n) &&
        !avoid.has(n) &&
        !underRouteFootprint(terrain, n, enteredNode, index, step, logicSize);
      // A settler shoved off the route is better off on a sealed node than left under the vehicle.
      const landing =
        ringSearch(terrain, from, STAND_SEARCH_CAP, {
          accept: (n) => free(n) && hasOpenSide(terrain, n, walls),
        }) ?? ringSearch(terrain, from, STAND_SEARCH_CAP, { accept: free });
      if (landing === null) continue; // boxed in - the settler stays
      claimed.add(landing);
      if (world.has(settler, Chat)) endChat(world, ctx.tick, settler); // a chat would drop the walk
      redirectRoute(world, settler, landing);
    }
  }
}

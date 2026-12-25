import type { VehicleType } from '@open-northland/data';
import type { Entity, World } from '../../ecs/world.js';
import type { BlockOverlay } from '../../nav/block-overlay.js';
import { type HalfCellNode, hexagonRing } from '../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import type { ContentContext } from '../context.js';
import { nearHulls } from './resting-hulls.js';
import { seaRegions } from './sea-regions.js';

/** The nodes a ship may dock at for a point: those clear of the other ships' resting hulls, and the rest. */
export interface DockRing {
  readonly clear: readonly NodeId[];
  readonly crowded: readonly NodeId[];
}

/**
 * The nodes a ship may dock at for a point, in the original's ring order: the map points at exactly the
 * door distance from the point that lie in a part of the sea the ship can sail into, however far
 * (deviation: the original holds the dock to the goto's walk range), and are open under `blocked`, its
 * walk-block, which is the free-size class test plus the other vehicles' cells. The ship's own node
 * qualifies as an in-place mooring, whoever lies beside it. The sea and the hulls are read once, for every
 * point asked about.
 */
export function dockRing(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  type: VehicleType,
  anchor: HalfCellNode,
  blocked: BlockOverlay,
): (point: HalfCellNode) => DockRing {
  const vector = type.passengerVector;
  if (vector === undefined) return () => ({ clear: [], crowded: [] });
  const regions = seaRegions(world, ctx, terrain, type.logicSize);
  const here = terrain.nodeAt(anchor.hx, anchor.hy);
  const reach = regions.regionsFrom(here);
  const near = nearHulls(world, ctx, terrain, vehicle, type, 'docking');
  return (point) => {
    const clear: NodeId[] = [];
    const crowded: NodeId[] = [];
    for (const { point: ring } of hexagonRing(point, vector.distance)) {
      if (!terrain.inBounds(ring.hx, ring.hy)) continue;
      const node = terrain.nodeAt(ring.hx, ring.hy);
      if (!reach.includes(regions.regionOf(node)) || blocked.has(node)) continue;
      (node === here || !near(node) ? clear : crowded).push(node);
    }
    return { clear, crowded };
  };
}

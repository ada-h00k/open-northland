import type { SpatialGate } from '../../nav/node-circle.js';
import type { NodeId } from '../../nav/terrain/index.js';
import type { ForbiddenZoneView } from './view.js';

/** `gate` without the ground `zone` keeps a walk from `here` off; `gate` itself with no zone. */
export function outsideZone<G extends SpatialGate | null | undefined>(
  gate: G,
  zone: ForbiddenZoneView | null,
  here: NodeId,
): G | SpatialGate {
  if (zone === null) return gate;
  if (gate === null || gate === undefined) return wholeMapOutside(zone, here);
  return {
    bounds: gate.bounds,
    allowsNode: (node) => zone.mayWalk(here, node) && gate.allowsNode(node),
    mayAllowNear: (x, y, radius) => gate.mayAllowNear?.(x, y, radius) ?? true,
  };
}

/** Every node of `here`'s land a walk from it reaches outside `zone`. */
function wholeMapOutside(zone: ForbiddenZoneView, here: NodeId): SpatialGate {
  const { terrain } = zone;
  const land = terrain.componentOf(here);
  return {
    bounds: { minX: 0, maxX: terrain.width - 1, minY: 0, maxY: terrain.height - 1 },
    allowsNode: (node) =>
      zone.mayWalk(here, node) && (!terrain.isWalkable(node) || terrain.componentOf(node) === land),
  };
}

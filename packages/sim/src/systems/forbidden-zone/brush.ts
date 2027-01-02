import type { ForbiddenZoneShape } from '../../components/index.js';

/** A brush as a stamp lays it down. */
export interface ZoneBrush {
  /** In half-cell nodes. */
  readonly radius: number;
  readonly shape: ForbiddenZoneShape;
}

/**
 * Set the nodes `brush` covers round node `at` to `value` in `nodes`, one byte per node of a `wide` by `high`
 * lattice. False when every one held it, or `at` is off the map. The zone command and the app's preview of a
 * stroke share it.
 */
export function stampBrush(
  nodes: Uint8Array,
  wide: number,
  high: number,
  at: { readonly x: number; readonly y: number },
  brush: ZoneBrush,
  value: 0 | 1,
): boolean {
  const { x, y } = at;
  if (!(x >= 0 && y >= 0 && x < wide && y < high)) return false;
  const { radius, shape } = brush;
  let changed = false;
  for (let hy = Math.max(0, y - radius); hy <= Math.min(high - 1, y + radius); hy++) {
    // One node past the radius each way: the rows of the other parity lie half a node aside.
    for (let hx = Math.max(0, x - radius - 1); hx <= Math.min(wide - 1, x + radius + 1); hx++) {
      // In half nodes of the ground plane, where a node is as deep as it is wide.
      const across = 2 * (hx - x) + (hy & 1) - (y & 1);
      const deep = 2 * (hy - y);
      const covered =
        shape === 'square'
          ? Math.abs(across) <= 2 * radius
          : across * across + deep * deep <= (2 * radius + 1) * (2 * radius + 1);
      const node = hy * wide + hx;
      if (!covered || nodes[node] === value) continue;
      nodes[node] = value;
      changed = true;
    }
  }
  return changed;
}

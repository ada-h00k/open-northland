import { FORBIDDEN_ZONE_SHAPES, type ForbiddenZoneShape } from '../../components/index.js';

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
  const { radius } = brush;
  const reaches = rowReaches(brush);
  let changed = false;
  for (let hy = Math.max(0, y - radius); hy <= Math.min(high - 1, y + radius); hy++) {
    const reach = reaches[Math.abs(hy - y)] ?? 0;
    // The rows of the other parity lie half a node aside.
    const aside = (hy & 1) - (y & 1);
    let node = hy * wide + Math.max(0, x + Math.ceil((-reach - aside) / 2));
    const end = hy * wide + Math.min(wide - 1, x + Math.floor((reach - aside) / 2)) + 1;
    while (node < end && nodes[node] === value) node++;
    if (node >= end) continue;
    nodes.fill(value, node, end);
    changed = true;
  }
  return changed;
}

/** Each brush's {@link rowReaches}, by shape and radius. */
const reachesByBrush = new Map<number, readonly number[]>();

/** How far the brush reaches to either side of its middle in the row each count of rows away from it, in half
 *  nodes of the ground plane, where a node is as deep as it is wide. */
function rowReaches({ radius, shape }: ZoneBrush): readonly number[] {
  const key = radius * FORBIDDEN_ZONE_SHAPES.length + FORBIDDEN_ZONE_SHAPES.indexOf(shape);
  let reaches = reachesByBrush.get(key);
  if (reaches === undefined) {
    const edge = 2 * radius + 1;
    reaches = Array.from({ length: radius + 1 }, (_, row) => {
      if (shape === 'square') return 2 * radius;
      let reach = edge;
      while (reach * reach + 4 * row * row > edge * edge) reach--;
      return reach;
    });
    reachesByBrush.set(key, reaches);
  }
  return reaches;
}

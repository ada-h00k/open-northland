import { hexDistanceBetween } from '@open-northland/data';
import { cellAnchorNode, cellOfNode } from '../../nav/halfcell.js';

/** Nodes across one cell, for a brush measured in cells. */
const NODES_PER_CELL = 2;

/**
 * Set the cells a brush of `radius` cells covers at node `(x, y)` to `value` in `cells`, one byte per cell of
 * a `wide` by `high` map. False when every one held it, or the node is off the map. The zone command and the
 * app's preview of a stroke share it.
 */
export function stampBrush(
  cells: Uint8Array,
  wide: number,
  high: number,
  x: number,
  y: number,
  radius: number,
  value: 0 | 1,
): boolean {
  // Before the cell: its shifts would wrap a coordinate past 32 bits onto the map.
  if (!(x >= 0 && y >= 0 && x < wide * NODES_PER_CELL && y < high * NODES_PER_CELL)) return false;
  const { cx, cy } = cellOfNode(x, y);
  if (cx < 0 || cy < 0 || cx >= wide || cy >= high) return false;
  const at = cellAnchorNode(cx, cy);
  let changed = false;
  for (let row = Math.max(0, cy - radius); row <= Math.min(high - 1, cy + radius); row++) {
    for (let column = Math.max(0, cx - radius); column <= Math.min(wide - 1, cx + radius); column++) {
      const node = cellAnchorNode(column, row);
      if (hexDistanceBetween(at.hx, at.hy, node.hx, node.hy) > radius * NODES_PER_CELL) continue;
      const cell = row * wide + column;
      if (cells[cell] === value) continue;
      cells[cell] = value;
      changed = true;
    }
  }
  return changed;
}

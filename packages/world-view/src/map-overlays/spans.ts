import { halfCellToScreenX, halfCellToScreenY, TILE_HALF_H, TILE_HALF_W } from '@open-northland/render';
import type { Graphics } from 'pixi.js';
import type { PatchField } from './patches.js';

/** The widest step between two rows' ends that a slanted side joins, in nodes; a wider one is a ledge. */
const MAX_SLANT_NODES = 3;

/** One row's unbroken stretch of the field, its ends in unlifted px, and where its sides meet the row joints. */
interface Span {
  readonly left: number;
  readonly right: number;
  topLeft: number;
  topRight: number;
  bottomLeft: number;
  bottomRight: number;
  leftAbove?: Span;
  leftBelow?: Span;
  rightAbove?: Span;
  rightBelow?: Span;
}

interface Row {
  readonly top: number;
  readonly bottom: number;
  readonly spans: readonly Span[];
}

/**
 * Fill a field of nodes into `area` and draw a line along its edge into `edge`, as `drawPatches` does, with the
 * sides run smoothly from row to row: every other node row lies half a node aside, so a straight side would show
 * as teeth. A patch shows when any node under it belongs to the field, so nothing closed vanishes at a distance.
 */
export function drawSpans(area: Graphics, edge: Graphics, field: PatchField): void {
  const { lift, step } = field;
  const rows = rowsOf(field);
  for (let i = 1; i < rows.length; i++) joinRows(rows[i - 1]?.spans ?? [], rows[i]?.spans ?? [], step);
  const spans = rows.flatMap((row) => row.spans);
  if (spans.length === 0) return;
  for (const span of spans) straightenEnds(span);

  const at = (x: number, y: number): [number, number] => [x, y - lift(x, y)];
  for (const { top, bottom, spans: inRow } of rows) {
    for (const s of inRow) {
      const points = along(s.topLeft, s.topRight, step).flatMap((x) => at(x, top));
      for (const x of along(s.bottomLeft, s.bottomRight, step).reverse()) points.push(...at(x, bottom));
      area.poly(points);
    }
  }
  area.fill(field.fill);

  for (let i = 0; i <= rows.length; i++) {
    const above = rows[i - 1];
    const below = rows[i];
    const y = below?.top ?? above?.bottom ?? 0;
    for (const [from, to] of ledges(above?.spans ?? [], below?.spans ?? [])) {
      const [first = from, ...rest] = along(from, to, step);
      edge.moveTo(...at(first, y));
      for (const x of rest) edge.lineTo(...at(x, y));
    }
    if (below === undefined) continue;
    for (const s of below.spans) {
      edge.moveTo(...at(s.topLeft, below.top)).lineTo(...at(s.bottomLeft, below.bottom));
      edge.moveTo(...at(s.topRight, below.top)).lineTo(...at(s.bottomRight, below.bottom));
    }
  }
  edge.stroke(field.stroke);
}

function rowsOf({ bounds, step, mapSize, covered }: PatchField): Row[] {
  const lastX = mapSize.width * 2 - 1;
  const lastY = mapSize.height * 2 - 1;
  // A patch stands for the `step` by `step` nodes round its own, each node under one patch.
  const before = Math.floor((step - 1) / 2);
  const patchCovered = (hx: number, hy: number): boolean => {
    for (let y = hy - before; y < hy - before + step; y++)
      for (let x = hx - before; x < hx - before + step; x++) if (covered(x, y)) return true;
    return false;
  };
  const maxX = bounds.maxX + before;
  const rows: Row[] = [];
  for (let hy = Math.floor(bounds.minY / step) * step; hy <= bounds.maxY + before; hy += step) {
    const spans: Span[] = [];
    let start: number | null = null;
    for (let hx = Math.floor(bounds.minX / step) * step; hx <= maxX + step; hx += step) {
      const inside = hx <= maxX && patchCovered(hx, hy);
      if (inside) start ??= hx;
      if (inside || start === null) continue;
      const half = (step * TILE_HALF_W) / 2;
      const left = Math.max(0, halfCellToScreenX(start, hy) - half);
      const right = Math.min(halfCellToScreenX(lastX, hy), halfCellToScreenX(hx - step, hy) + half);
      spans.push({ left, right, topLeft: left, topRight: right, bottomLeft: left, bottomRight: right });
      start = null;
    }
    const half = (step * TILE_HALF_H) / 4;
    rows.push({
      top: Math.max(0, halfCellToScreenY(hy) - half),
      bottom: Math.min(halfCellToScreenY(lastY), halfCellToScreenY(hy) + half),
      spans,
    });
  }
  return rows;
}

/** Meet the sides of two neighbouring rows halfway, where each is the other's outermost neighbour. */
function joinRows(above: readonly Span[], below: readonly Span[], step: number): void {
  const reach = MAX_SLANT_NODES * step * TILE_HALF_W;
  const beside = (a: Span, b: Span): boolean => a.left < b.right && b.left < a.right;
  for (const a of above) {
    const first = below.find((b) => beside(a, b));
    if (first !== undefined && above.find((s) => beside(s, first)) === a) {
      if (Math.abs(a.left - first.left) <= reach) {
        a.bottomLeft = first.topLeft = (a.left + first.left) / 2;
        a.leftBelow = first;
        first.leftAbove = a;
      }
    }
    const last = below.filter((b) => beside(a, b)).at(-1);
    if (last !== undefined && above.filter((s) => beside(s, last)).at(-1) === a) {
      if (Math.abs(a.right - last.right) <= reach) {
        a.bottomRight = last.topRight = (a.right + last.right) / 2;
        a.rightBelow = last;
        last.rightAbove = a;
      }
    }
  }
}

/** Carry a straight side on to its end: there the last row has no neighbour to meet halfway. */
function straightenEnds(s: Span): void {
  if (s.leftAbove === undefined && s.leftBelow?.leftBelow?.left === s.left) s.topLeft = s.bottomLeft;
  if (s.leftBelow === undefined && s.leftAbove?.leftAbove?.left === s.left) s.bottomLeft = s.topLeft;
  if (s.rightAbove === undefined && s.rightBelow?.rightBelow?.right === s.right) s.topRight = s.bottomRight;
  if (s.rightBelow === undefined && s.rightAbove?.rightAbove?.right === s.right) s.bottomRight = s.topRight;
}

/** The stretches of a row joint that only one of its two rows reaches. */
function ledges(above: readonly Span[], below: readonly Span[]): [number, number][] {
  const stops = [
    ...above.flatMap((s) => [s.bottomLeft, s.bottomRight]),
    ...below.flatMap((s) => [s.topLeft, s.topRight]),
  ].sort((a, b) => a - b);
  const found: [number, number][] = [];
  for (let i = 1; i < stops.length; i++) {
    const from = stops[i - 1] ?? 0;
    const to = stops[i] ?? 0;
    if (from === to) continue;
    const middle = (from + to) / 2;
    const over = above.some((s) => s.bottomLeft < middle && middle < s.bottomRight);
    const under = below.some((s) => s.topLeft < middle && middle < s.topRight);
    if (over !== under) found.push([from, to]);
  }
  return found;
}

/** The points of a level line that follow the ground: its ends and, between them, the columns every line shares,
 *  so two rows that meet on a slope leave no crack. */
function along(from: number, to: number, step: number): number[] {
  const width = step * TILE_HALF_W;
  const points = [from];
  for (let x = (Math.floor(from / width) + 1) * width; x < to; x += width) points.push(x);
  points.push(to);
  return points;
}

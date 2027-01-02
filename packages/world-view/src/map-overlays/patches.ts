import {
  type ElevationField,
  halfCellToScreenX,
  halfCellToScreenY,
  rowStagger,
  TILE_HALF_H,
  TILE_HALF_W,
  terrainLiftAt,
} from '@open-northland/render';
import type { Graphics } from 'pixi.js';

/** The map in cells. */
interface MapSize {
  readonly width: number;
  readonly height: number;
}

interface NodeBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/** The terrain lift at an unlifted screen point. */
export type PatchLift = (x: number, y: number) => number;

export function patchLift(elevation: ElevationField | undefined): PatchLift {
  return (x, y) => {
    const row = y / TILE_HALF_H;
    return terrainLiftAt(elevation, (x / TILE_HALF_W - rowStagger(row)) / 2, row);
  };
}

/** Nodes per side of the world-aligned blocks a retained drawing is padded to. */
const RETAINED_BLOCK_NODES = 16;
/** The least height of a drawn patch, in screen px. */
const PATCH_MIN_PX = 8;

/** The nodes of a world viewport, padded and world-aligned so a drawing outlasts small camera moves. */
export function paddedNodeBox(view: NodeBounds, mapSize: MapSize): NodeBounds {
  const block = RETAINED_BLOCK_NODES;
  return {
    minX: Math.max(0, (Math.floor(view.minX / TILE_HALF_W / block) - 1) * block),
    maxX: Math.min(mapSize.width * 2 - 1, (Math.ceil(view.maxX / TILE_HALF_W / block) + 1) * block),
    minY: Math.max(0, (Math.floor(view.minY / (TILE_HALF_H / 2) / block) - 1) * block),
    maxY: Math.min(mapSize.height * 2 - 1, (Math.ceil(view.maxY / (TILE_HALF_H / 2) / block) + 1) * block),
  };
}

/** Nodes per side of a drawn patch: one up close, more at distant zooms. Sampling is visual only. */
export function patchStep(zoom: number): number {
  return Math.max(1, Math.ceil(PATCH_MIN_PX / ((TILE_HALF_H / 2) * zoom)));
}

/** A patch's horizontal offset to the patch rows above and below it: rows of opposite node parity
 *  sit half a node step apart, so an odd `step` lays the patches like bricks. */
function rowShift(hx: number, hy: number, step: number): number {
  return halfCellToScreenX(hx, hy + step) - halfCellToScreenX(hx, hy);
}

/**
 * The outline of the patch sampled at node `(hx, hy)`: a `step`-node box centred on the node, split
 * where the brick joints of the rows above and below meet its top and bottom edges. Wound top-left,
 * top-joint, top-right, bottom-right, bottom-joint, bottom-left. `lift` is the terrain lift at an
 * unlifted screen point, so vertices shared with neighbouring patches stay joined on slopes.
 */
function overlayPatchPoints(
  hx: number,
  hy: number,
  step: number,
  mapSize: { width: number; height: number },
  lift: (x: number, y: number) => number,
): number[] {
  const cx = halfCellToScreenX(hx, hy);
  const cy = halfCellToScreenY(hy);
  const halfWidth = (step * TILE_HALF_W) / 2;
  const halfHeight = (step * TILE_HALF_H) / 4;
  const x0 = Math.max(halfCellToScreenX(0, hy), cx - halfWidth);
  const x1 = Math.min(halfCellToScreenX(mapSize.width * 2 - 1, hy), cx + halfWidth);
  const y0 = Math.max(halfCellToScreenY(0), cy - halfHeight);
  const y1 = Math.min(halfCellToScreenY(mapSize.height * 2 - 1), cy + halfHeight);
  const shift = rowShift(hx, hy, step);
  const joint = Math.min(
    x1,
    Math.max(x0, shift > 0 ? cx - halfWidth + shift : shift < 0 ? cx + halfWidth + shift : cx),
  );
  const points = [x0, y0, joint, y0, x1, y0, x1, y1, joint, y1, x0, y1];
  for (let i = 0; i < points.length; i += 2) {
    points[i + 1] = (points[i + 1] ?? 0) - lift(points[i] ?? 0, points[i + 1] ?? 0);
  }
  return points;
}

/** For each outline edge of {@link overlayPatchPoints}, the node offset of the patch across it. */
function overlayPatchNeighbours(
  hx: number,
  hy: number,
  step: number,
): readonly (readonly [number, number])[] {
  const shift = rowShift(hx, hy, step);
  const left = shift > 0 ? -step : 0;
  const right = shift < 0 ? step : 0;
  return [
    [left, -step],
    [right, -step],
    [step, 0],
    [right, step],
    [left, step],
    [-step, 0],
  ];
}

export interface PatchField {
  readonly bounds: NodeBounds;
  readonly step: number;
  readonly mapSize: MapSize;
  readonly lift: PatchLift;
  /** Whether a node belongs to the field. */
  readonly covered: (hx: number, hy: number) => boolean;
  readonly fill: { readonly color: number; readonly alpha: number };
  readonly stroke: { readonly color: number; readonly alpha: number; readonly width: number };
}

/** Fill the field's patches inside its bounds and draw a line along its edge. A patch shows only when every node
 *  under it belongs to the field, so zooming out paints nothing past an edge. */
export function drawPatches(graphics: Graphics, field: PatchField): void {
  const { bounds, step, mapSize, lift, covered } = field;
  const patches: { hx: number; hy: number; points: number[] }[] = [];
  const coverage = new Map<number, boolean>();
  const hasPatch = (hx: number, hy: number): boolean => {
    if (hx < 0 || hy < 0 || hx >= mapSize.width * 2 || hy >= mapSize.height * 2) return false;
    const key = hy * mapSize.width * 2 + hx;
    const held = coverage.get(key);
    if (held !== undefined) return held;
    let complete = covered(hx, hy);
    for (let y = Math.ceil(hy - step / 2); y <= Math.floor(hy + step / 2) && complete; y++)
      for (let x = Math.ceil(hx - step / 2); x <= Math.floor(hx + step / 2); x++)
        if (!covered(x, y)) {
          complete = false;
          break;
        }
    coverage.set(key, complete);
    return complete;
  };
  for (let hy = Math.floor(bounds.minY / step) * step; hy <= bounds.maxY; hy += step) {
    for (let hx = Math.floor(bounds.minX / step) * step; hx <= bounds.maxX; hx += step) {
      if (!hasPatch(hx, hy)) continue;
      const points = overlayPatchPoints(hx, hy, step, mapSize, lift);
      patches.push({ hx, hy, points });
      graphics.poly(points);
    }
  }
  if (patches.length === 0) return;
  graphics.fill(field.fill);
  for (const { hx, hy, points } of patches) {
    const neighbours = overlayPatchNeighbours(hx, hy, step);
    neighbours.forEach(([dx, dy], edge) => {
      if (hasPatch(hx + dx, hy + dy)) return;
      const next = (edge + 1) % neighbours.length;
      graphics
        .moveTo(points[edge * 2] ?? 0, points[edge * 2 + 1] ?? 0)
        .lineTo(points[next * 2] ?? 0, points[next * 2 + 1] ?? 0);
    });
  }
  graphics.stroke(field.stroke);
}

import { TILE_HALF_H, TILE_HALF_W } from '../../../data/projection/index.js';
import { readProjectileAim, readProjectileOrigin } from '../../../data/scene/snapshot-readers/index.js';
import type { EntityBounds } from '../../sprite-pool/index.js';

/** Embers an arrow leaves behind it, one per this many world px flown. */
export const TRAIL_POINTS = 5;
const TRAIL_STEP_PX = 7;
/** From the middle of an arrow whose drawn box is unknown to its head, how far inside its box's leading
 *  corner the head sits, world px, and the step that tells which way it flies. */
const ARROW_HEAD_PX = 10;
const ARROW_HEAD_INSET_PX = 1.5;
const ARROW_TURN_STEP_PX = 1.5;

/** Which way a burning arrow flies on screen and the last places its head was drawn at. */
export interface ArrowTrail {
  /** Newest first, a pair of world px each. */
  readonly points: Float32Array;
  count: number;
  /** Where the arrow was last drawn, and the unit way it flew to get there. */
  placed: boolean;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
}

/** An empty trail pointed from the shot's origin to its aim, so the flame sits on the head before the
 *  arrow has moved a step; it points no way for an unreadable shot. */
export function newArrowTrail(components: Readonly<Record<string, unknown>>): ArrowTrail {
  const trail = {
    points: new Float32Array(TRAIL_POINTS * 2),
    count: 0,
    placed: false,
    x: 0,
    y: 0,
    dirX: 0,
    dirY: 0,
  };
  const origin = readProjectileOrigin(components);
  const aim = readProjectileAim(components);
  if (origin === null || aim === null) return trail;
  const dx = (aim.x - origin.x) * TILE_HALF_W * 2;
  const dy = (aim.y - origin.y) * TILE_HALF_H;
  const length = Math.hypot(dx, dy);
  if (length === 0) return trail;
  trail.dirX = dx / length;
  trail.dirY = dy / length;
  return trail;
}

/** Note where the arrow is now and, once it has moved from where it was first drawn, the way it flies. */
export function turnTrail(trail: ArrowTrail, x: number, y: number): void {
  if (!trail.placed) {
    trail.placed = true;
    trail.x = x;
    trail.y = y;
    return;
  }
  const dx = x - trail.x;
  const dy = y - trail.y;
  const moved = Math.hypot(dx, dy);
  if (moved < ARROW_TURN_STEP_PX) return;
  trail.dirX = dx / moved;
  trail.dirY = dy / moved;
  trail.x = x;
  trail.y = y;
}

/** Where a flying arrow's head is: the corner of its drawn box that leads the way it flies, so a long
 *  arrow burns at its tip as a short one does; a fixed reach from its anchor while the box is unknown.
 *  Written into `out`. */
export function arrowHead(
  bounds: EntityBounds | undefined,
  at: { readonly x: number; readonly y: number },
  trail: ArrowTrail,
  out: { x: number; y: number },
): void {
  if (bounds === undefined || (trail.dirX === 0 && trail.dirY === 0)) {
    out.x = at.x + trail.dirX * ARROW_HEAD_PX;
    out.y = at.y + trail.dirY * ARROW_HEAD_PX;
    return;
  }
  const reachX = Math.max(0, (bounds.maxX - bounds.minX) / 2 - ARROW_HEAD_INSET_PX);
  const reachY = Math.max(0, (bounds.maxY - bounds.minY) / 2 - ARROW_HEAD_INSET_PX);
  out.x = (bounds.minX + bounds.maxX) / 2 + Math.sign(trail.dirX) * reachX;
  out.y = (bounds.minY + bounds.maxY) / 2 + Math.sign(trail.dirY) * reachY;
}

/** Push `(x, y)` onto the front of `trail` once the arrow has moved a step from its newest point. */
export function growTrail(trail: ArrowTrail, x: number, y: number): void {
  const { points } = trail;
  if (trail.count > 0 && Math.hypot(x - (points[0] ?? x), y - (points[1] ?? y)) < TRAIL_STEP_PX) return;
  points.copyWithin(2, 0, (TRAIL_POINTS - 1) * 2);
  points[0] = x;
  points[1] = y;
  trail.count = Math.min(TRAIL_POINTS, trail.count + 1);
}

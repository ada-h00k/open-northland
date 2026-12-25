import { systems } from '@open-northland/sim';
import { rowStagger } from '../projection/iso.js';

/** A half-cell node of a ship's track, as the snapshot carries it. */
export interface TrackNode {
  readonly hx: number;
  readonly hy: number;
}

/** Half-cell nodes a cell spans across, and the share of a cell an odd node row sits east. */
const NODES_PER_CELL = 2;
const ROW_SHIFT_CELLS = 1 / 4;

const point = { x: 0, y: 0 };

/** The point `at` legs along `track`, in world columns and rows, written into {@link point}. */
function pointAt(track: readonly TrackNode[], at: number): void {
  const last = track.length - 1;
  const i = Math.min(Math.max(Math.floor(at), 0), last);
  const from = track[i] as TrackNode;
  const to = track[Math.min(i + 1, last)] as TrackNode;
  const t = at - i;
  const fromX = from.hx / NODES_PER_CELL + (from.hy & 1) * ROW_SHIFT_CELLS;
  const toX = to.hx / NODES_PER_CELL + (to.hy & 1) * ROW_SHIFT_CELLS;
  point.x = fromX + (toX - fromX) * t;
  point.y = (from.hy + (to.hy - from.hy) * t) / NODES_PER_CELL;
}

/**
 * The tile a ship `at` legs along `track` draws on (named approximation; the original draws it on the
 * lattice's own legs): the mean of the track over the stretch its course is read over, which rounds a
 * corner into a curve, draws a zigzag as the line it follows, and evens the pace over legs of unlike
 * length. The stretch narrows toward either end, so a ship starts and lands on the track's own ends.
 */
export function roundedTrack(track: readonly TrackNode[], at: number): { x: number; y: number } {
  const reach = Math.max(0, Math.min(systems.SHIP_COURSE_LEGS, at, track.length - 1 - at));
  let x = 0;
  let y = 0;
  if (reach === 0) {
    pointAt(track, at);
    x = point.x;
    y = point.y;
  } else {
    const end = at + reach;
    let from = at - reach;
    pointAt(track, from);
    while (from < end) {
      const to = Math.min(end, Math.floor(from) + 1);
      const { x: fromX, y: fromY } = point;
      pointAt(track, to);
      x += ((fromX + point.x) / 2) * (to - from);
      y += ((fromY + point.y) / 2) * (to - from);
      from = to;
    }
    x /= 2 * reach;
    y /= 2 * reach;
  }
  return { x: x - rowStagger(y) / 2, y };
}

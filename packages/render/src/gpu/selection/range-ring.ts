import { Mesh, MeshGeometry, Texture } from 'pixi.js';
import { TILE_HALF_H, TILE_HALF_W } from '../../data/projection/index.js';

export const RANGE_RING_KINDS = [
  'work',
  'defence',
  'blessing',
  'stormReach',
  'stormCall',
  'stormRefused',
  'stormEnd',
] as const;
export type RangeRingKind = (typeof RANGE_RING_KINDS)[number];

/** The distance a range is counted in: Manhattan half-cell nodes, or map points (hex distance). */
export type RangeMetric = 'manhattan' | 'hex';

/** One range circle: the entity it centres on, its radius in half-cell nodes counted in `metric`, and what
 *  the range is of. */
export interface RangeRing {
  readonly entity: number;
  /** The node it centres on instead of the entity's place, for a range the player is aiming. */
  readonly at?: { readonly hx: number; readonly hy: number };
  /** The node a dashed arrow leads from to that centre, for a range that moves there. */
  readonly from?: { readonly hx: number; readonly hy: number };
  readonly radiusNodes: number;
  readonly metric: RangeMetric;
  readonly kind: RangeRingKind;
}

/** A dashed, unfilled outline, so the ground under it still reads: amber for where a worker works, red for
 *  where a defence-mode building shoots, pale blue for a temple blessing. An aimed sandstorm's reach is sand
 *  yellow, and so are the circle a fighter of the caller's has to stand in, red while none does, and the
 *  storm's core where it ends. */
const RANGE_RING_COLOR: Readonly<Record<RangeRingKind, number>> = {
  work: 0xffc020,
  defence: 0xe03a2a,
  blessing: 0xc5edff,
  stormReach: 0xffe08a,
  stormCall: 0xffe08a,
  stormRefused: 0xe03a2a,
  stormEnd: 0xffe08a,
};
const RANGE_RING_WIDTH = 2;
/** The arrow to where a range moves is drawn wider, since it is short beside the rings. */
const RANGE_ARROW_WIDTH = 4;
/** The length of the arrow's head strokes in world px, and how far they open off its line, in radians. */
const RANGE_ARROW_HEAD = 46;
const RANGE_ARROW_OPEN = 0.5;
const RANGE_RING_ALPHA = 0.8;
/** Dash and gap lengths along the outline, in world px. */
const RANGE_RING_DASH = 16;
const RANGE_RING_GAP = 12;
/** Outline segments per dash, so a dash ends close to its length on any radius. */
const RANGE_RING_STEPS_PER_DASH = 4;
/** World px one half-cell node spans east-west, the unit a range radius is carried in. */
const NODE_WIDTH_PX = TILE_HALF_W;
/** Ground-ellipse squash: a ground circle spans a cell width (2·halfW) E–W but only a row step (halfH) N–S
 *  under the staggered raster. */
const ISO_RATIO = TILE_HALF_H / (2 * TILE_HALF_W);

/**
 * The share of a range's radius its ellipse spans east-west and north-south, the largest ellipse that fits
 * inside the range's true shape, so it never promises ground the range does not cover. A Manhattan range is
 * a diamond whose inscribed ellipse spans 1/√2 of it both ways. A map-point range is a hexagon with flat
 * north and south sides: its inscribed ellipse touches them and spans √3/2 of it east-west.
 */
const INSCRIBED_SHARE: Readonly<Record<RangeMetric, { readonly x: number; readonly y: number }>> = {
  manhattan: { x: Math.SQRT1_2, y: Math.SQRT1_2 },
  hex: { x: Math.sqrt(3) / 2, y: 1 },
};

/** The ring's stroke as triangles, for a mesh that owns its buffers. */
export interface RangeRingStroke {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

/** A flat ground ellipse inside a `metric` range of `radiusNodes` around the origin, in the colour of
 *  `kind`. It draws from its own geometry, never from buffers Pixi pools between Graphics, and frees that
 *  geometry when destroyed. */
export function mintRangeRing(radiusNodes: number, metric: RangeMetric, kind: RangeRingKind): Mesh {
  const rx = radiusNodes * NODE_WIDTH_PX;
  const share = INSCRIBED_SHARE[metric];
  return mintStroke(rangeRingStroke(rx * share.x, rx * ISO_RATIO * share.y), kind);
}

/** A dashed arrow from the origin to `(dx, dy)` in world px, in the colour of `kind`; its mesh frees its own
 *  geometry as a ring's does. */
export function mintRangeArrow(dx: number, dy: number, kind: RangeRingKind): Mesh {
  return mintStroke(rangeArrowStroke(dx, dy), kind);
}

function mintStroke({ positions, indices }: RangeRingStroke, kind: RangeRingKind): Mesh {
  const geometry = new MeshGeometry({ positions, uvs: new Float32Array(positions.length), indices });
  geometry.batchMode = 'no-batch';
  const ring = new Mesh({ geometry, texture: Texture.WHITE });
  ring.tint = RANGE_RING_COLOR[kind];
  ring.alpha = RANGE_RING_ALPHA;
  ring.once('destroyed', () => geometry.destroy(true));
  return ring;
}

/** An ellipse's outline as dashes of {@link RANGE_RING_DASH} split by {@link RANGE_RING_GAP}, measured
 *  along the outline so the flattened north and south arcs dash as densely as the east and west ones. Each
 *  dash is one strip {@link RANGE_RING_WIDTH} wide. */
function rangeRingStroke(rx: number, ry: number): RangeRingStroke {
  const positions: number[] = [];
  const indices: number[] = [];
  const circumference = 2 * Math.PI * Math.max(rx, ry);
  const steps = Math.ceil((circumference / RANGE_RING_DASH) * RANGE_RING_STEPS_PER_DASH);
  let px = rx;
  let py = 0;
  let along = 0;
  let pen = true;
  let dash: number[] = [px, py];
  for (let i = 1; i <= steps; i++) {
    const t = (2 * Math.PI * i) / steps;
    const x = rx * Math.cos(t);
    const y = ry * Math.sin(t);
    if (pen) {
      dash.push(x, y);
    } else {
      appendStrip(dash, positions, indices);
      dash = [x, y];
    }
    along += Math.hypot(x - px, y - py);
    if (along >= (pen ? RANGE_RING_DASH : RANGE_RING_GAP)) {
      along = 0;
      pen = !pen;
    }
    px = x;
    py = y;
  }
  appendStrip(dash, positions, indices);
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

function rangeArrowStroke(dx: number, dy: number): RangeRingStroke {
  const positions: number[] = [];
  const indices: number[] = [];
  const length = Math.hypot(dx, dy);
  if (length > 0) {
    const point = (along: number): [number, number] => [(dx * along) / length, (dy * along) / length];
    for (let at = 0; at < length; at += RANGE_RING_DASH + RANGE_RING_GAP) {
      const dash = [...point(at), ...point(Math.min(length, at + RANGE_RING_DASH))];
      appendStrip(dash, positions, indices, RANGE_ARROW_WIDTH);
    }
    const back = Math.atan2(-dy, -dx);
    const barb = (turn: number): [number, number] => [
      dx + RANGE_ARROW_HEAD * Math.cos(back + turn),
      dy + RANGE_ARROW_HEAD * Math.sin(back + turn),
    ];
    const head = [...barb(-RANGE_ARROW_OPEN), dx, dy, ...barb(RANGE_ARROW_OPEN)];
    appendStrip(head, positions, indices, RANGE_ARROW_WIDTH);
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

/** Append the polyline `points` (x, y pairs) as a strip `width` wide: two vertices per point, offset across the
 *  direction its neighbours run in. A lone point draws nothing. */
function appendStrip(
  points: readonly number[],
  positions: number[],
  indices: number[],
  width = RANGE_RING_WIDTH,
): void {
  const count = points.length / 2;
  if (count < 2) return;
  const first = positions.length / 2;
  const half = width / 2;
  for (let i = 0; i < count; i++) {
    const before = Math.max(0, i - 1);
    const after = Math.min(count - 1, i + 1);
    const dx = (points[2 * after] ?? 0) - (points[2 * before] ?? 0);
    const dy = (points[2 * after + 1] ?? 0) - (points[2 * before + 1] ?? 0);
    const length = Math.hypot(dx, dy) || 1;
    const nx = (-dy / length) * half;
    const ny = (dx / length) * half;
    const x = points[2 * i] ?? 0;
    const y = points[2 * i + 1] ?? 0;
    positions.push(x + nx, y + ny, x - nx, y - ny);
    if (i === 0) continue;
    const a = first + 2 * (i - 1);
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
}

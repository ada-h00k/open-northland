import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import {
  isVisible,
  ONE,
  rowStagger,
  TILE_HALF_H,
  TILE_HALF_W,
  type Viewport,
} from '../../data/projection/index.js';
import { type ElevationField, terrainLiftAt } from '../../data/terrain/index.js';
import type { DrawnGeometry } from '../sprite-pool/index.js';
import { feetAnchor } from './entity-anchor.js';
import { ORDER_COLOURS } from './order-marker-layer.js';

/** What an order does at its spot: `task` is anything done to what stands there, from a chest or a claimed
 *  animal to a building site, a drill or a seat in a cart. */
export type OrderStopKind = 'move' | 'attack' | 'patrol' | 'task';

/** One queued order's spot, in world px on the flat map; the layer lifts it onto the slope. */
export interface OrderStop {
  readonly x: number;
  readonly y: number;
  readonly kind: OrderStopKind;
}

/** The queued orders of a unit, or of a band sent by the same clicks, in the order they come. */
export interface OrderPath {
  /** The unit the path starts at, and its snapshot `Position` for when it is not drawn. */
  readonly unit: number;
  readonly at: { readonly x: number; readonly y: number };
  readonly stops: readonly OrderStop[];
  /** Set for a patrol's round, walked back and forth along the stops as a `line`, or in a `circle` that leads
   *  from the last to the first. It has no leg from the unit, which would lie on the one it walks. */
  readonly round?: 'line' | 'circle' | undefined;
}

// Lengths are screen px, so the line stays as thin zoomed in and as readable zoomed out.
const LINE_WIDTH = 1.5;
const RIM_WIDTH = 3.5;
const DASH = 9;
const GAP = 7;
/** The line stops short of a point's ring and of the walker's feet. */
const RING_RADIUS = 6;
const END_CLEARANCE = RING_RADIUS + 3;
const FEET_CLEARANCE = 8;

const LINE_COLOURS: Readonly<Record<OrderStopKind, number>> = {
  move: ORDER_COLOURS.move.fill,
  attack: ORDER_COLOURS.attack.fill,
  patrol: 0x5ab4ff,
  task: 0xf6e35a,
};
const LINE_ALPHA = 0.85;
const RIM_ALPHA = 0.3;
const RIM_COLOUR = 0x000000;
/** Ground-ellipse squash, the order marker's. */
const ISO_RATIO = TILE_HALF_H / (2 * TILE_HALF_W);
/** Dashes drawn a frame: a guard on many long queues at once. One full queue crossing a wide screen on
 *  every leg stays under it. */
const MAX_DASHES = 3000;

/**
 * The dashed lines between the queued orders of the selected units, each leg in the colour of the order it
 * leads to, with a small ring at every point. A presentation addition, not taken from the original, which
 * has no order queue.
 */
export class OrderPathLayer {
  readonly container = new Container();
  /** Every rim lies under every line, so crossing legs stay clean. */
  private readonly rims = new Container();
  private readonly lines = new Container();
  private readonly rings = new Container();
  private dashes = 0;
  private stops = 0;

  constructor() {
    this.container.addChild(this.rims, this.lines, this.rings);
  }

  draw(
    paths: readonly OrderPath[],
    drawn: DrawnGeometry,
    elevation: ElevationField,
    zoom: number,
    viewport: Viewport,
  ): void {
    this.dashes = 0;
    this.stops = 0;
    const px = 1 / zoom;
    // Legs are clipped on the flat map, and a slope draws ground from below the view inside it.
    const ground = { ...viewport, maxY: viewport.maxY + elevation.maxLift };
    for (const path of paths) {
      let from: { readonly x: number; readonly y: number } | undefined;
      let clearance = END_CLEARANCE;
      if (path.round === undefined) {
        const feet = feetAnchor(drawn, path.unit, path.at, elevation);
        from = { x: feet.x, y: feet.y + terrainLiftAt(elevation, path.at.x / ONE, path.at.y / ONE) };
        clearance = FEET_CLEARANCE;
      } else if (path.round === 'circle') from = path.stops[path.stops.length - 1];
      for (const stop of path.stops) {
        if (from !== undefined) this.leg(from, stop, clearance, elevation, px, ground);
        this.ring(stop, elevation, px, viewport);
        from = stop;
        clearance = END_CLEARANCE;
      }
    }
    trim(this.rims, this.dashes);
    trim(this.lines, this.dashes);
    trim(this.rings, this.stops);
  }

  /** The dashes are counted back from `to`, which holds still, so they do not crawl as the unit walks. */
  private leg(
    from: { readonly x: number; readonly y: number },
    to: OrderStop,
    clearance: number,
    elevation: ElevationField,
    px: number,
    viewport: Viewport,
  ): void {
    const dx = from.x - to.x;
    const dy = from.y - to.y;
    const length = Math.hypot(dx, dy);
    const end = length - clearance * px;
    const step = (DASH + GAP) * px;
    const first = END_CLEARANCE * px;
    if (end <= first) return;
    const seen = visibleSpan(to, dx, dy, viewport);
    if (seen === null) return;
    const skipped = Math.max(0, Math.floor((seen.from * length - first) / step));
    const last = Math.min(end, seen.to * length);
    const ux = dx / length;
    const uy = dy / length;
    for (let along = first + skipped * step; along < last; along += step) {
      if (this.dashes >= MAX_DASHES) return;
      const until = Math.min(along + DASH * px, end);
      this.dash(
        lifted(elevation, to.x + ux * along, to.y + uy * along),
        lifted(elevation, to.x + ux * until, to.y + uy * until),
        LINE_COLOURS[to.kind],
        px,
      );
    }
  }

  private dash(
    a: { readonly x: number; readonly y: number },
    b: { readonly x: number; readonly y: number },
    colour: number,
    px: number,
  ): void {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const rotation = Math.atan2(b.y - a.y, b.x - a.x);
    const overhang = ((RIM_WIDTH - LINE_WIDTH) / 2) * px;
    const place = (layer: Container, width: number, reach: number, alpha: number, tint: number): void => {
      const strip = pooled(layer, this.dashes, makeStrip);
      strip.position.set((a.x + b.x) / 2, (a.y + b.y) / 2);
      strip.rotation = rotation;
      strip.scale.set((length + 2 * reach) / strip.texture.width, (width * px) / strip.texture.height);
      strip.alpha = alpha;
      strip.tint = tint;
    };
    place(this.rims, RIM_WIDTH, overhang, RIM_ALPHA, RIM_COLOUR);
    place(this.lines, LINE_WIDTH, 0, LINE_ALPHA, colour);
    this.dashes++;
  }

  private ring(stop: OrderStop, elevation: ElevationField, px: number, viewport: Viewport): void {
    const spot = lifted(elevation, stop.x, stop.y);
    if (!isVisible(viewport, spot.x, spot.y, RING_RADIUS * px)) return;
    const ring = pooled(this.rings, this.stops++, makeRing);
    ring.position.set(spot.x, spot.y);
    ring.scale.set(px);
    ring.tint = LINE_COLOURS[stop.kind];
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}

function makeStrip(): Sprite {
  const strip = new Sprite(Texture.WHITE);
  strip.anchor.set(0.5);
  return strip;
}

/** White over a black rim: the tint colours the one and leaves the other. */
function makeRing(): Graphics {
  const ring = new Graphics()
    .ellipse(0, 0, RING_RADIUS, RING_RADIUS * ISO_RATIO)
    .stroke({ width: RIM_WIDTH, color: RIM_COLOUR, alpha: RIM_ALPHA })
    .ellipse(0, 0, RING_RADIUS, RING_RADIUS * ISO_RATIO)
    .stroke({ width: LINE_WIDTH, color: 0xffffff });
  ring.alpha = LINE_ALPHA;
  return ring;
}

/** The layer's `index`-th node, made on first use. */
function pooled<T extends Container>(layer: Container, index: number, make: () => T): T {
  const kept = layer.children[index] as T | undefined;
  if (kept !== undefined) return kept;
  const made = make();
  layer.addChild(made);
  return made;
}

function trim(layer: Container, count: number): void {
  if (layer.children.length <= count) return;
  for (const node of layer.removeChildren(count)) node.destroy();
}

function lifted(elevation: ElevationField, x: number, y: number): { x: number; y: number } {
  return { x, y: y - liftAtFlat(elevation, x, y) };
}

/** The terrain lift under a flat-map world point. */
function liftAtFlat(elevation: ElevationField, x: number, y: number): number {
  const row = y / TILE_HALF_H;
  return terrainLiftAt(elevation, (x / TILE_HALF_W - rowStagger(row)) / 2, row);
}

/** The span of the leg `to + t * (dx, dy)`, t in 0..1, that crosses `viewport`; null when none does. */
function visibleSpan(
  to: { readonly x: number; readonly y: number },
  dx: number,
  dy: number,
  viewport: Viewport,
): { from: number; to: number } | null {
  let enter = 0;
  let leave = 1;
  for (const [start, delta, min, max] of [
    [to.x, dx, viewport.minX, viewport.maxX],
    [to.y, dy, viewport.minY, viewport.maxY],
  ] as const) {
    if (delta === 0) {
      if (start < min || start > max) return null;
      continue;
    }
    const a = (min - start) / delta;
    const b = (max - start) / delta;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter < leave ? { from: enter, to: leave } : null;
}

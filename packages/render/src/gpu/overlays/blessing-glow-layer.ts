import type { SimEvent } from '@open-northland/sim';
import { Container, Sprite, Texture } from 'pixi.js';
import { frac } from '../../data/effects/index.js';
import { clamp01, easeOutCubic, lerp } from '../../data/math.js';
import { isVisible, TILE_HALF_H, TILE_HALF_W, type Viewport } from '../../data/projection/index.js';
import { SHADOW_DEPTH_EPS } from '../../data/scene/index.js';
import type { DrawnGeometry } from '../sprite-pool/index.js';
import { worldBatched } from '../world-batch/batcher.js';
import { additiveLight } from './additive-light.js';
import { retireUndrawn } from './retained-pool.js';

/**
 * A priest's blessing: every few seconds he kneels one faint golden ring runs out over the ground from his feet
 * to the edge of what the blessing reaches, and everyone it heals warms in a soft light as the ring passes, with
 * a few motes rising. Our own effect, kept quiet, since a priest kneels on for minutes: the original draws its
 * blessing nowhere. Extents in world px at zoom 1 and times in sim ticks, authored by eye.
 */

const GOLD = 0xffd27a;
const PALE_GOLD = 0xffedc2;

const RING_TICKS = 26;
const RING_ALPHA = 0.3;
/** Where the ring's light peaks between its middle and its rim, and how far to either side it fades. */
const RING_CREST = 0.91;
const RING_SPREAD = 0.09;
const RING_FRAME_PX = 128;
/** The blessing's reach on the ground: a map point is half a tile across and half a row down. */
const RING_WIDTH_PER_POINT = TILE_HALF_W;
const RING_HEIGHT_PER_POINT = TILE_HALF_H / 2;

const LIGHT_TICKS = 22;
const LIGHT_PEAK_TICKS = 5;
const LIGHT_ALPHA = 0.34;
/** A standing adult's body, and how high over the feet its middle sits. */
const LIGHT_HALF_WIDTH = 13;
const LIGHT_HALF_HEIGHT = 21;
const LIGHT_ABOVE_FEET = 18;
const LIGHT_FRAME_PX = 64;

const MOTES = 3;
const MOTE_SPREAD_TICKS = 7;
const MOTE_TICKS = 15;
const MOTE_RADIUS = 3;
const MOTE_RISE = 22;
const MOTE_ALPHA = 0.8;
/** The streams of the per-mote random numbers. */
const SEED_DELAY = 0;
const SEED_X = 1;
const SEED_STREAMS = 2;

/** How long after the blessing the last of it has faded. */
export const BLESSING_GLOW_TICKS = RING_TICKS + LIGHT_TICKS;

interface Blessing {
  readonly spawnTick: number;
  /** The map points it reaches round the priest. */
  readonly radius: number;
}

interface Blessed extends Blessing {
  readonly priest: number;
  /** Ticks the ring takes to reach him, measured when both are first drawn. */
  delay: number | undefined;
}

interface LightNode {
  readonly root: Container;
  readonly light: Sprite;
  readonly motes: readonly Sprite[];
}

export interface BlessingGlowFrame {
  readonly drawn: DrawnGeometry;
  readonly viewport: Viewport;
  /** Interpolated render clock, `tick + alpha`. */
  readonly renderTime: number;
  /** Whether each person's own light shows, an object or more a man of an army; the rings always do. */
  readonly lights: boolean;
}

interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

/** When the easing ring crosses `to`, as the inverse of its ease. */
function ringDelay(from: ScreenPoint, to: ScreenPoint, radius: number): number {
  const points = Math.hypot((to.x - from.x) / RING_WIDTH_PER_POINT, (to.y - from.y) / RING_HEIGHT_PER_POINT);
  const share = clamp01(points / radius);
  return RING_TICKS * (1 - Math.cbrt(1 - share));
}

export class BlessingGlowLayer {
  /** The rings, on the ground under every sprite. */
  readonly container = new Container();
  /** The latest blessing each priest gave, and each person got. */
  private readonly given = new Map<number, Blessing>();
  private readonly got = new Map<number, Blessed>();
  private readonly rings = new Map<number, Sprite>();
  private readonly lights = new Map<number, LightNode>();
  private readonly seen = new Set<number>();
  private lightTexture: Texture | undefined;
  private ringTexture: Texture | undefined;

  /** The lights sit in the depth-sorted sprite layer, so what stands in front of a person covers his. */
  constructor(private readonly spriteLayer: Container) {}

  ingest(events: readonly SimEvent[], tick: number): void {
    for (const ev of events) {
      if (ev.kind !== 'blessed') continue;
      this.given.set(ev.priest, { spawnTick: tick, radius: ev.radius });
      // A second priest's ring passes him by while the first one's light is still on him.
      const running = this.got.get(ev.entity);
      if (running !== undefined && tick - running.spawnTick < BLESSING_GLOW_TICKS) continue;
      this.got.set(ev.entity, { spawnTick: tick, radius: ev.radius, priest: ev.priest, delay: undefined });
    }
  }

  draw(frame: BlessingGlowFrame): void {
    this.drawRings(frame);
    this.drawLights(frame);
  }

  destroy(): void {
    for (const ring of this.rings.values()) ring.destroy();
    for (const node of this.lights.values()) destroyLight(node);
    this.rings.clear();
    this.lights.clear();
    this.given.clear();
    this.got.clear();
    this.container.destroy({ children: true });
    this.lightTexture?.destroy(true);
    this.ringTexture?.destroy(true);
  }

  private drawRings(frame: BlessingGlowFrame): void {
    this.seen.clear();
    for (const [priest, blessing] of this.given) {
      const age = frame.renderTime - blessing.spawnTick;
      if (age >= RING_TICKS) {
        this.given.delete(priest);
        continue;
      }
      const feet = frame.drawn.anchorOf(priest);
      // A priest the fog hides has no depth, and his ring would tell where he kneels.
      if (age < 0 || feet === undefined || frame.drawn.depthOf?.(priest) === undefined) continue;
      if (!isVisible(frame.viewport, feet.x, feet.y)) continue;
      const life = age / RING_TICKS;
      const ring = this.ringOf(priest);
      const reach = (2 * blessing.radius * easeOutCubic(life)) / RING_FRAME_PX;
      ring.position.set(feet.x, feet.y);
      ring.scale.set(RING_WIDTH_PER_POINT * reach, RING_HEIGHT_PER_POINT * reach);
      ring.alpha = RING_ALPHA * (1 - life);
      this.seen.add(priest);
    }
    retireUndrawn(this.rings, this.seen, (ring) => ring.destroy());
  }

  private drawLights(frame: BlessingGlowFrame): void {
    this.seen.clear();
    for (const [id, blessed] of this.got) {
      const since = frame.renderTime - blessed.spawnTick;
      if (since >= BLESSING_GLOW_TICKS) {
        this.got.delete(id);
        continue;
      }
      if (!frame.lights) continue;
      const feet = frame.drawn.anchorOf(id);
      const depth = frame.drawn.depthOf?.(id);
      if (feet === undefined || depth === undefined || !isVisible(frame.viewport, feet.x, feet.y)) continue;
      const priest = frame.drawn.anchorOf(blessed.priest);
      blessed.delay ??= priest === undefined ? 0 : ringDelay(priest, feet, blessed.radius);
      const age = since - blessed.delay;
      if (age < 0 || age >= LIGHT_TICKS) continue;
      const node = this.lightOf(id);
      node.root.position.set(feet.x, feet.y - LIGHT_ABOVE_FEET);
      node.root.zIndex = depth + SHADOW_DEPTH_EPS;
      poseLight(node, age, id ^ blessed.spawnTick);
      this.seen.add(id);
    }
    retireUndrawn(this.lights, this.seen, destroyLight);
  }

  private ringOf(priest: number): Sprite {
    let ring = this.rings.get(priest);
    if (ring === undefined) {
      this.ringTexture ??= additiveLight(RING_FRAME_PX, (radius) =>
        clamp01(1 - Math.abs(radius - RING_CREST) / RING_SPREAD),
      );
      ring = worldBatched(new Sprite(this.ringTexture));
      ring.anchor.set(0.5);
      ring.tint = GOLD;
      this.container.addChild(ring);
      this.rings.set(priest, ring);
    }
    return ring;
  }

  private lightOf(id: number): LightNode {
    let node = this.lights.get(id);
    if (node === undefined) {
      this.lightTexture ??= additiveLight(LIGHT_FRAME_PX, (radius) => clamp01(1 - radius));
      const root = new Container();
      const light = this.dot(GOLD, LIGHT_HALF_WIDTH, LIGHT_HALF_HEIGHT);
      const motes = Array.from({ length: MOTES }, () => this.dot(PALE_GOLD, MOTE_RADIUS, MOTE_RADIUS));
      root.addChild(light, ...motes);
      this.spriteLayer.addChild(root);
      node = { root, light, motes };
      this.lights.set(id, node);
    }
    return node;
  }

  private dot(tint: number, halfWidth: number, halfHeight: number): Sprite {
    const dot = worldBatched(new Sprite(this.lightTexture ?? Texture.EMPTY));
    dot.anchor.set(0.5);
    dot.tint = tint;
    dot.scale.set((2 * halfWidth) / LIGHT_FRAME_PX, (2 * halfHeight) / LIGHT_FRAME_PX);
    return dot;
  }
}

function poseLight(node: LightNode, age: number, seed: number): void {
  const fade = clamp01((LIGHT_TICKS - age) / (LIGHT_TICKS - LIGHT_PEAK_TICKS));
  node.light.alpha = LIGHT_ALPHA * clamp01(age / LIGHT_PEAK_TICKS) * fade;
  for (let i = 0; i < node.motes.length; i++) {
    const mote = node.motes[i];
    if (mote === undefined) continue;
    const stream = i * SEED_STREAMS;
    const life = (age - frac(seed, stream + SEED_DELAY) * MOTE_SPREAD_TICKS) / MOTE_TICKS;
    // Alpha, not visibility, hides a mote: a visibility change rebuilds the layer's draw instructions.
    mote.alpha = life <= 0 || life >= 1 ? 0 : MOTE_ALPHA * Math.sin(Math.PI * life);
    mote.position.set(
      (frac(seed, stream + SEED_X) * 2 - 1) * LIGHT_HALF_WIDTH,
      lerp(LIGHT_HALF_HEIGHT / 2, LIGHT_HALF_HEIGHT / 2 - MOTE_RISE, clamp01(life)),
    );
  }
}

function destroyLight(node: LightNode): void {
  node.root.destroy({ children: true });
}

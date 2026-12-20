import { entityById, type WorldSnapshot } from '@open-northland/sim';
import { BufferImageSource, type Container, Sprite, Texture } from 'pixi.js';
import { frac } from '../../data/effects/index.js';
import { isVisible, TILE_HALF_H, TILE_HALF_W, type Viewport } from '../../data/projection/index.js';
import { SHADOW_DEPTH_EPS } from '../../data/scene/index.js';
import { readsMending } from '../../data/scene/snapshot-readers/index.js';
import type { DrawnGeometry, DrawnWalker } from '../sprite-pool/index.js';
import { worldBatched } from '../world-batch/batcher.js';
import { retireUndrawn } from './retained-pool.js';
import { WalkerHits } from './walker-hits.js';

/** One swell and fade of the glow, in sim ticks. */
const GLOW_PERIOD_TICKS = 36;
/** The glow's width on the ground, world px at zoom 1, authored. */
const GLOW_WIDTH = 46;
const GLOW_HEIGHT = (GLOW_WIDTH * TILE_HALF_H) / TILE_HALF_W;
const GLOW_MIN_ALPHA = 0.05;
const GLOW_MAX_ALPHA = 0.55;
/** A warm cream, apart from the coloured glows of a potion's sip. */
const GLOW_RGB = [0xff, 0xf0, 0xbc] as const;
const GLOW_FRAME_PX = 64;
/** How fast the light falls off from the middle of the frame to its rim. */
const GLOW_FALLOFF = 1.6;
const RGBA = 4;
const OPAQUE = 255;
/** The random stream that sets a body's place in the period, so a group does not pulse as one. */
const SEED_PHASE = 0;

/** The glow's opacity for the body `seed` at `renderTime`. */
function glowAlpha(renderTime: number, seed: number): number {
  const turn = (renderTime / GLOW_PERIOD_TICKS + frac(seed, SEED_PHASE)) * Math.PI * 2;
  return GLOW_MIN_ALPHA + ((GLOW_MAX_ALPHA - GLOW_MIN_ALPHA) * (1 + Math.sin(turn))) / 2;
}

/** A round soft light as premultiplied RGBA. */
function glowFrame(): Uint8Array {
  const pixels = new Uint8Array(GLOW_FRAME_PX * GLOW_FRAME_PX * RGBA);
  const middle = (GLOW_FRAME_PX - 1) / 2;
  for (let y = 0; y < GLOW_FRAME_PX; y++) {
    for (let x = 0; x < GLOW_FRAME_PX; x++) {
      const light = Math.max(0, 1 - Math.hypot(x - middle, y - middle) / middle) ** GLOW_FALLOFF;
      const at = (y * GLOW_FRAME_PX + x) * RGBA;
      for (let channel = 0; channel < GLOW_RGB.length; channel++) {
        pixels[at + channel] = (GLOW_RGB[channel] ?? 0) * light;
      }
      pixels[at + RGBA - 1] = OPAQUE * light;
    }
  }
  return pixels;
}

export interface MendingGlowFrame {
  readonly snapshot: WorldSnapshot;
  /** The drawn humans on the map ground, off the pool's culled draw list. */
  readonly walkers: readonly DrawnWalker[];
  readonly drawn: DrawnGeometry;
  readonly viewport: Viewport;
  /** Interpolated render clock, `tick + alpha`. */
  readonly renderTime: number;
}

/**
 * A healing balm at work: a soft warm light lies on the ground under the body and slowly swells and
 * fades for as long as the balm gives hitpoints back. Faint, so it reads as slower than a potion's sip.
 * A presentation addition. The sprites sit in the depth-sorted sprite layer just under the body and draw
 * through the world batch off one frame.
 */
export class MendingGlowLayer {
  private source: BufferImageSource | undefined;
  private texture: Texture | undefined;
  private readonly nodes = new Map<number, Sprite>();
  private readonly seen = new Set<number>();
  private readonly mending = new WalkerHits((snapshot, ref) => {
    const components = entityById(snapshot, ref)?.components;
    return components !== undefined && readsMending(components) ? true : undefined;
  });

  constructor(private readonly spriteLayer: Container) {}

  draw(frame: MendingGlowFrame): void {
    this.seen.clear();
    for (const { ref } of this.mending.of(frame.snapshot, frame.walkers)) {
      const feet = frame.drawn.anchorOf(ref);
      const depth = frame.drawn.depthOf?.(ref);
      if (feet === undefined || depth === undefined) continue;
      if (!isVisible(frame.viewport, feet.x, feet.y)) continue;
      const glow = this.nodeOf(ref);
      glow.position.set(feet.x, feet.y);
      glow.alpha = glowAlpha(frame.renderTime, ref);
      glow.zIndex = depth - SHADOW_DEPTH_EPS;
      this.seen.add(ref);
    }
    retireUndrawn(this.nodes, this.seen, destroyNode);
  }

  destroy(): void {
    for (const node of this.nodes.values()) destroyNode(node);
    this.nodes.clear();
    this.texture?.destroy();
    this.texture = undefined;
    this.source?.destroy();
    this.source = undefined;
  }

  private nodeOf(ref: number): Sprite {
    let glow = this.nodes.get(ref);
    if (glow !== undefined) return glow;
    glow = worldBatched(new Sprite(this.glowTexture()));
    glow.anchor.set(0.5);
    glow.width = GLOW_WIDTH;
    glow.height = GLOW_HEIGHT;
    this.spriteLayer.addChild(glow);
    this.nodes.set(ref, glow);
    return glow;
  }

  private glowTexture(): Texture {
    if (this.texture !== undefined) return this.texture;
    this.source = new BufferImageSource({
      resource: glowFrame(),
      width: GLOW_FRAME_PX,
      height: GLOW_FRAME_PX,
      alphaMode: 'premultiplied-alpha',
      scaleMode: 'linear',
    });
    this.texture = new Texture({ source: this.source });
    return this.texture;
  }
}

function destroyNode(glow: Sprite): void {
  glow.destroy();
}

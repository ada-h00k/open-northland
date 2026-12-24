import { type Container, Sprite, type TextureSource } from 'pixi.js';
import { SHADOW_DEPTH_EPS, screenDepth } from '../../data/scene/index.js';
import type { AtlasFrame } from '../../data/sprites/index.js';
import type { TextureCache } from '../textures/texture-cache.js';
import { worldBatched } from '../world-batch/batcher.js';
import { retireUndrawn } from './retained-pool.js';

/** One falling skeleton: its frames in play order, each with the silhouette it casts. */
interface FallingClip {
  readonly frames: readonly AtlasFrame[];
  readonly shadowFrames: readonly (AtlasFrame | undefined)[];
}

/** The skeletons that fall together into the resting piles, a clip per pile look and in the same order. */
export interface FallingBonesGfx {
  readonly source: TextureSource;
  readonly shadowSource?: TextureSource | undefined;
  readonly clips: readonly FallingClip[];
}

interface Skeleton {
  readonly bones: Sprite;
  readonly shadow: Sprite;
}

/**
 * The skeleton of a fresh bone pile, falling together over the pile's first ticks at the pace of the map's
 * one-shot clips (`OneShotClip`), a frame a tick. It stands among the fighters in the depth-sorted sprite
 * layer, unlike the pile it leaves on the ground. It shows that someone fell there, so it stays at every
 * zoom.
 */
export class FallingSkeletons {
  private gfx: FallingBonesGfx | undefined;
  private scale = 1;
  private readonly skeletons = new Map<number, Skeleton>();
  private readonly drawn = new Set<number>();

  constructor(
    private readonly spriteLayer: Container,
    private readonly textures: TextureCache,
  ) {}

  /** `scale` is the resting piles' own, so the fall ends at their size. */
  setGfx(gfx: FallingBonesGfx | undefined, scale = 1): void {
    this.gfx = gfx;
    this.scale = scale;
  }

  begin(): void {
    this.drawn.clear();
  }

  /** Stand pile `id`'s skeleton `age` ticks into its fall at the feet point `(x, groundY)`, raised by
   *  `lift`; false once it rests as its pile. */
  place(id: number, age: number, x: number, groundY: number, lift: number): boolean {
    const { gfx, textures } = this;
    const clip = gfx?.clips[id % gfx.clips.length];
    const step = Math.floor(age);
    const frame = clip?.frames[step];
    if (gfx === undefined || clip === undefined || frame === undefined) return false;
    let skeleton = this.skeletons.get(id);
    if (skeleton === undefined) {
      const depth = screenDepth(x, groundY, 'settler');
      skeleton = { shadow: this.mint(depth - SHADOW_DEPTH_EPS), bones: this.mint(depth) };
      this.skeletons.set(id, skeleton);
    }
    const { bones, shadow } = skeleton;
    bones.texture = textures.get(gfx.source, frame);
    this.stand(bones, frame, x, groundY - lift);
    const cast = clip.shadowFrames[step];
    const casts = cast !== undefined && gfx.shadowSource !== undefined;
    shadow.alpha = casts ? 1 : 0;
    if (casts) {
      shadow.texture = textures.getShadow(gfx.shadowSource, cast);
      this.stand(shadow, cast, x, groundY - lift);
    }
    this.drawn.add(id);
    return true;
  }

  /** Drop every skeleton not placed since {@link begin}. */
  end(): void {
    retireUndrawn(this.skeletons, this.drawn, destroySkeleton);
  }

  destroy(): void {
    for (const skeleton of this.skeletons.values()) destroySkeleton(skeleton);
    this.skeletons.clear();
  }

  private stand(sprite: Sprite, frame: AtlasFrame, x: number, feetY: number): void {
    const { scale } = this;
    sprite.scale.set(scale);
    sprite.position.set(x + frame.offsetX * scale, feetY + frame.offsetY * scale);
  }

  private mint(depth: number): Sprite {
    const sprite = worldBatched(new Sprite());
    sprite.zIndex = depth;
    this.spriteLayer.addChild(sprite);
    return sprite;
  }
}

function destroySkeleton({ bones, shadow }: Skeleton): void {
  bones.destroy();
  shadow.destroy();
}

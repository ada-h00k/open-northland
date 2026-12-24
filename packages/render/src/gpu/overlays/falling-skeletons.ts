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
 * The skeleton of a fresh bone pile, falling together over the pile's first ticks, a frame a tick. It
 * stands among the fighters in the depth-sorted sprite layer, unlike the pile it leaves on the ground. It
 * tells the player who fell, so it stays at every zoom.
 */
export class FallingSkeletons {
  private gfx: FallingBonesGfx | undefined;
  private readonly skeletons = new Map<number, Skeleton>();
  private readonly drawn = new Set<number>();

  constructor(
    private readonly spriteLayer: Container,
    private readonly textures: TextureCache,
  ) {}

  setGfx(gfx: FallingBonesGfx | undefined): void {
    this.gfx = gfx;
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
    bones.position.set(x + frame.offsetX, groundY - lift + frame.offsetY);
    const cast = clip.shadowFrames[step];
    const casts = cast !== undefined && gfx.shadowSource !== undefined;
    shadow.alpha = casts ? 1 : 0;
    if (casts) {
      shadow.texture = textures.getShadow(gfx.shadowSource, cast);
      shadow.position.set(x + cast.offsetX, groundY - lift + cast.offsetY);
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

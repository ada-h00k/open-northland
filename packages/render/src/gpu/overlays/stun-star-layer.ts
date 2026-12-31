import { entityById, type WorldSnapshot } from '@open-northland/sim';
import { type Container, Sprite } from 'pixi.js';
import {
  paintStunStar,
  STUN_RING_LIFT,
  STUN_STAR_FRAME_PX,
  STUN_STAR_TIERS,
  STUN_STARS,
  type StunStar,
  type StunStarTier,
  stunStar,
} from '../../data/effects/stun-stars.js';
import { isVisible, type Viewport } from '../../data/projection/index.js';
import { SHADOW_DEPTH_EPS } from '../../data/scene/index.js';
import { readsStun } from '../../data/scene/snapshot-readers/index.js';
import type { DrawnGeometry, DrawnWalker } from '../sprite-pool/index.js';
import { PaintedSheet, type SheetPainting } from '../textures/painted-sheet.js';
import { readFrameRgba } from '../textures/recoloured-pages.js';
import { worldBatched } from '../world-batch/batcher.js';
import type { ExperienceStarGfx } from './experience-star-layer.js';
import { retireUndrawn } from './retained-pool.js';
import { WalkerHits } from './walker-hits.js';

/** A star owns a sprite under its body and one over, and shows the one on its side of the ring. */
const STAR_SIDES = 2;

/** The middle of each size in its frame, art px, measured on the art: its hot spot sits off it, differently
 *  in either size. */
const STAR_MIDDLE: Readonly<Record<StunStarTier, { readonly x: number; readonly y: number }>> = {
  1: { x: 30.5, y: 18.5 },
  2: { x: 31.5, y: 17.2 },
};
const RGBA = 4;

/** The height of a body whose drawn bounds are not known this frame, world px. */
const FALLBACK_BODY_HEIGHT = 34;

export interface StunStarFrame {
  readonly snapshot: WorldSnapshot;
  /** The drawn humans on the map ground, off the pool's culled draw list. */
  readonly walkers: readonly DrawnWalker[];
  readonly drawn: DrawnGeometry;
  readonly viewport: Viewport;
  /** Interpolated render clock, `tick + alpha`. */
  readonly renderTime: number;
}

/**
 * The stars circling the head of each drawn human a critical hit stunned (see
 * `data/effects/stun-stars.ts`), painted from the experience star's art; without that art it draws none.
 * The sprites sit in the depth-sorted sprite layer just over or under the body and draw through the
 * world batch off one sheet. A sprite keeps its side for life and a star passing round the head hands
 * over by alpha, so a standing body's stars never re-sort their depth band.
 */
export class StunStarLayer {
  private sheet: PaintedSheet | undefined;
  /** Each stunned body's {@link STAR_SIDES} sprites per star: the one under it, then the one over it. */
  private readonly nodes = new Map<number, Sprite[]>();
  private readonly seen = new Set<number>();
  private readonly star: StunStar = { x: 0, y: 0, tier: 1, front: true };
  private readonly stunned = new WalkerHits((snapshot, ref) => {
    const components = entityById(snapshot, ref)?.components;
    return components !== undefined && readsStun(components) ? true : undefined;
  });

  constructor(private readonly spriteLayer: Container) {}

  /** Provide (or clear) the decoded star. Either retires every live one. */
  setGfx(gfx: ExperienceStarGfx | null): void {
    this.destroy();
    if (gfx !== null) this.sheet = new PaintedSheet(() => paintStars(gfx));
  }

  draw(frame: StunStarFrame): void {
    this.seen.clear();
    const sheet = this.sheet;
    if (sheet === undefined) return;
    for (const { ref } of this.stunned.of(frame.snapshot, frame.walkers)) {
      const feet = frame.drawn.anchorOf(ref);
      const depth = frame.drawn.depthOf?.(ref);
      if (feet === undefined || depth === undefined) continue;
      if (!isVisible(frame.viewport, feet.x, feet.y)) continue;
      const top = frame.drawn.boundsOf(ref)?.minY ?? feet.y - FALLBACK_BODY_HEIGHT;
      this.place(sheet, this.nodeOf(ref), ref, feet.x, top - STUN_RING_LIFT, depth, frame.renderTime);
      this.seen.add(ref);
    }
    retireUndrawn(this.nodes, this.seen, destroyNode);
  }

  destroy(): void {
    for (const node of this.nodes.values()) destroyNode(node);
    this.nodes.clear();
    this.sheet?.destroy();
    this.sheet = undefined;
  }

  private nodeOf(ref: number): Sprite[] {
    let node = this.nodes.get(ref);
    if (node !== undefined) return node;
    node = Array.from({ length: STUN_STARS * STAR_SIDES }, () => {
      const sprite = worldBatched(new Sprite());
      this.spriteLayer.addChild(sprite);
      return sprite;
    });
    this.nodes.set(ref, node);
    return node;
  }

  private place(
    sheet: PaintedSheet,
    node: readonly Sprite[],
    ref: number,
    x: number,
    y: number,
    depth: number,
    renderTime: number,
  ): void {
    const star = this.star;
    for (let i = 0; i < STUN_STARS; i++) {
      const back = node[i * STAR_SIDES];
      const front = node[i * STAR_SIDES + 1];
      if (back === undefined || front === undefined) continue;
      stunStar(renderTime, ref, i, star);
      const shown = star.front ? front : back;
      shown.texture = sheet.frame(STUN_STAR_TIERS.indexOf(star.tier));
      // On whole px, or the camera's own zoom would blur a star between two of them.
      shown.position.set(
        Math.round(x + star.x - STUN_STAR_FRAME_PX / 2),
        Math.round(y + star.y - STUN_STAR_FRAME_PX / 2),
      );
      shown.alpha = 1;
      (star.front ? back : front).alpha = 0;
      back.zIndex = depth - SHADOW_DEPTH_EPS;
      front.zIndex = depth + SHADOW_DEPTH_EPS;
    }
  }
}

/** The gilded sizes side by side; a size whose pixels cannot be read stays clear. */
function paintStars({ source, frameByTier }: ExperienceStarGfx): SheetPainting {
  const columns = STUN_STAR_TIERS.length;
  const pixels = new Uint8Array(STUN_STAR_FRAME_PX * STUN_STAR_FRAME_PX * columns * RGBA);
  STUN_STAR_TIERS.forEach((tier, column) => {
    const frame = frameByTier[tier - 1];
    const silver = frame === undefined ? null : readFrameRgba(source, frame);
    if (frame === undefined || silver === null) return;
    const { x: middleX, y: middleY } = STAR_MIDDLE[tier];
    paintStunStar({ pixels: silver, width: frame.width, middleX, middleY }, pixels, columns, column);
  });
  return {
    pixels,
    frameWidth: STUN_STAR_FRAME_PX,
    frameHeight: STUN_STAR_FRAME_PX,
    columns,
    pixelArt: true,
  };
}

function destroyNode(node: readonly Sprite[]): void {
  for (const sprite of node) sprite.destroy();
}

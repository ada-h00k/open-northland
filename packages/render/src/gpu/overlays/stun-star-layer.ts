import { entityById, type WorldSnapshot } from '@open-northland/sim';
import { type Container, Sprite } from 'pixi.js';
import {
  STUN_RING_LIFT,
  STUN_STAR_DRAW_SCALE,
  STUN_STAR_FRAME_PX,
  STUN_STARS,
  type StunStar,
  stunStar,
  stunStarFrame,
} from '../../data/effects/stun-stars.js';
import { isVisible, type Viewport } from '../../data/projection/index.js';
import { SHADOW_DEPTH_EPS } from '../../data/scene/index.js';
import { readsStun } from '../../data/scene/snapshot-readers/index.js';
import type { DrawnGeometry, DrawnWalker } from '../sprite-pool/index.js';
import { PaintedSheet } from '../textures/painted-sheet.js';
import { worldBatched } from '../world-batch/batcher.js';
import { retireUndrawn } from './retained-pool.js';
import { WalkerHits } from './walker-hits.js';

/** A star owns a sprite under its body and one over, and shows the one on its side of the ring. */
const STAR_SIDES = 2;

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
 * `data/effects/stun-stars.ts`). The sprites sit in the depth-sorted sprite layer just over or under
 * the body and draw through the world batch off one frame. A sprite keeps its side for life and a star
 * passing round the head hands over by alpha, so a standing body's stars never re-sort their depth band.
 */
export class StunStarLayer {
  private readonly sheet = new PaintedSheet(() => ({
    pixels: stunStarFrame(),
    frameWidth: STUN_STAR_FRAME_PX,
    frameHeight: STUN_STAR_FRAME_PX,
  }));
  /** Each stunned body's {@link STAR_SIDES} sprites per star: the one under it, then the one over it. */
  private readonly nodes = new Map<number, Sprite[]>();
  private readonly seen = new Set<number>();
  private readonly star: StunStar = { x: 0, y: 0, scale: 1, rotation: 0, front: true };
  private readonly stunned = new WalkerHits((snapshot, ref) => {
    const components = entityById(snapshot, ref)?.components;
    return components !== undefined && readsStun(components) ? true : undefined;
  });

  constructor(private readonly spriteLayer: Container) {}

  draw(frame: StunStarFrame): void {
    this.seen.clear();
    for (const { ref } of this.stunned.of(frame.snapshot, frame.walkers)) {
      const feet = frame.drawn.anchorOf(ref);
      const depth = frame.drawn.depthOf?.(ref);
      if (feet === undefined || depth === undefined) continue;
      if (!isVisible(frame.viewport, feet.x, feet.y)) continue;
      const top = frame.drawn.boundsOf(ref)?.minY ?? feet.y - FALLBACK_BODY_HEIGHT;
      this.place(this.nodeOf(ref), ref, feet.x, top - STUN_RING_LIFT, depth, frame.renderTime);
      this.seen.add(ref);
    }
    retireUndrawn(this.nodes, this.seen, destroyNode);
  }

  destroy(): void {
    for (const node of this.nodes.values()) destroyNode(node);
    this.nodes.clear();
    this.sheet.destroy();
  }

  private nodeOf(ref: number): Sprite[] {
    let node = this.nodes.get(ref);
    if (node !== undefined) return node;
    const texture = this.sheet.frame();
    node = Array.from({ length: STUN_STARS * STAR_SIDES }, () => {
      const sprite = worldBatched(new Sprite(texture));
      sprite.anchor.set(0.5);
      this.spriteLayer.addChild(sprite);
      return sprite;
    });
    this.nodes.set(ref, node);
    return node;
  }

  private place(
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
      shown.position.set(x + star.x, y + star.y);
      shown.scale.set(star.scale * STUN_STAR_DRAW_SCALE);
      shown.rotation = star.rotation;
      shown.alpha = 1;
      (star.front ? back : front).alpha = 0;
      back.zIndex = depth - SHADOW_DEPTH_EPS;
      front.zIndex = depth + SHADOW_DEPTH_EPS;
    }
  }
}

function destroyNode(node: readonly Sprite[]): void {
  for (const sprite of node) sprite.destroy();
}

import type { SimEvent } from '@open-northland/sim';
import { Container } from 'pixi.js';
import {
  BLUR_COPIES,
  type BlurCopyPose,
  blurCopyPose,
  DODGE_BLUR_TICKS,
  dodgeBlurOpen,
  dodgeBlurStart,
} from '../../../data/effects/dodge-blur.js';
import { SHADOW_DEPTH_EPS } from '../../../data/scene/index.js';
import { PalettedQuad } from '../../paletted-sprite/index.js';
import { SelectionSprite } from '../../selection/sprite-effect.js';
import { worldBatched } from '../../world-batch/batcher.js';
import { type BodyMarksFrame, BodyNodes, type StandingBody, standingBody } from './body-marks.js';

export interface DodgeBlurFrame extends Pick<BodyMarksFrame, 'drawn' | 'viewport' | 'renderTime'> {
  /** Whether the view's detail tier draws the blur at all. */
  readonly shown: boolean;
}

/** One blurred body: its copies behind it and the ones over it, a container per copy in
 *  {@link BLUR_COPIES}' order. */
interface BlurNode {
  readonly behind: Container;
  readonly over: Container;
  readonly copies: readonly Container<SelectionSprite>[];
}

/**
 * Faint copies of a body sliding out to its sides as an arrow misses it by its blur potion
 * (`data/effects/dodge-blur.ts`). A copy repeats the sprites the body draws this frame, so it walks and
 * strikes with it and keeps its colours.
 */
export class DodgeBlurLayer {
  /** The tick the blur of each body that dodged lately opened at. */
  private readonly opened = new Map<number, number>();
  private readonly nodes = new BodyNodes<BlurNode>(() => this.mint(), destroyNode);
  private readonly pose: BlurCopyPose = { dx: 0, alpha: 0 };

  /** The copies sit in the depth-sorted sprite layer, so what stands in front of the body covers them. */
  constructor(private readonly spriteLayer: Container) {}

  ingest(events: readonly SimEvent[], tick: number): void {
    for (const ev of events) {
      if (ev.kind !== 'projectileMissed' || ev.dodgedBy === undefined) continue;
      const since = this.opened.get(ev.dodgedBy);
      const open = since === undefined ? 0 : dodgeBlurOpen(tick - since);
      this.opened.set(ev.dodgedBy, dodgeBlurStart(tick, open));
    }
  }

  draw(frame: DodgeBlurFrame): void {
    this.nodes.begin();
    for (const [id, since] of this.opened) {
      const age = frame.renderTime - since;
      if (age >= DODGE_BLUR_TICKS) {
        this.opened.delete(id);
        continue;
      }
      const open = dodgeBlurOpen(age);
      if (!frame.shown || open === 0) continue;
      const stand = standingBody(frame, id);
      const body = stand === undefined ? undefined : frame.drawn.bodyOf?.(id);
      if (stand === undefined || body === undefined) continue;
      this.place(this.nodes.of(id), body, open, frame.renderTime, stand);
    }
    this.nodes.end();
  }

  destroy(): void {
    this.nodes.clear();
    this.opened.clear();
  }

  private mint(): BlurNode {
    const behind = new Container();
    const over = new Container();
    const copies = BLUR_COPIES.map((copy) => {
      const container = new Container<SelectionSprite>();
      (copy.over ? over : behind).addChild(container);
      return container;
    });
    this.spriteLayer.addChild(behind, over);
    return { behind, over, copies };
  }

  private place(
    node: BlurNode,
    body: readonly SelectionSprite[],
    open: number,
    time: number,
    { feet, depth }: StandingBody,
  ): void {
    node.behind.position.set(feet.x, feet.y);
    node.behind.zIndex = depth - SHADOW_DEPTH_EPS;
    node.over.position.set(feet.x, feet.y);
    node.over.zIndex = depth + SHADOW_DEPTH_EPS;
    for (let i = 0; i < node.copies.length; i++) {
      const copy = node.copies[i];
      if (copy === undefined) continue;
      blurCopyPose(i, open, time, this.pose);
      copy.x = this.pose.dx;
      copy.alpha = this.pose.alpha;
      copyBody(copy, body);
    }
  }
}

/** Make `copy`'s sprites repeat `body`'s as they draw now. */
function copyBody(copy: Container<SelectionSprite>, body: readonly SelectionSprite[]): void {
  for (let i = 0; i < body.length; i++) {
    const from = body[i];
    if (from === undefined) continue;
    const to = layerLike(copy, i, from);
    to.texture = from.texture;
    to.position.copyFrom(from.position);
    to.scale.copyFrom(from.scale);
    to.skew.copyFrom(from.skew);
    to.anchor.copyFrom(from.anchor);
    to.rotation = from.rotation;
    to.tint = from.tint;
    to.alpha = from.alpha;
    to.bloodEffect = from.bloodEffect;
    to.coatEffect = from.coatEffect;
    to.nightLit = from.nightLit;
    if (to instanceof PalettedQuad && from instanceof PalettedQuad) to.lutRow = from.lutRow;
  }
  for (let i = copy.children.length - 1; i >= body.length; i--) copy.children[i]?.destroy();
}

/** The sprite at `index` of `copy`, minted anew when the body's own there is of the other class. */
function layerLike(copy: Container<SelectionSprite>, index: number, from: SelectionSprite): SelectionSprite {
  const held = copy.children[index];
  const paletted = from instanceof PalettedQuad;
  if (held !== undefined && held instanceof PalettedQuad === paletted) return held;
  held?.destroy();
  const sprite = paletted ? new PalettedQuad() : worldBatched(new SelectionSprite());
  copy.addChildAt(sprite, index);
  return sprite;
}

function destroyNode(node: BlurNode): void {
  node.behind.destroy({ children: true });
  node.over.destroy({ children: true });
}

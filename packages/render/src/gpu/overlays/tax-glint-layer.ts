import type { SimEvent } from '@open-northland/sim';
import { Container, Sprite, type Texture } from 'pixi.js';
import { frac } from '../../data/effects/index.js';
import { clamp01, lerp } from '../../data/math.js';
import { isVisible, type Viewport } from '../../data/projection/index.js';
import { SHADOW_DEPTH_EPS } from '../../data/scene/index.js';
import type { DrawnGeometry, EntityBounds } from '../sprite-pool/index.js';
import { worldBatched } from '../world-batch/batcher.js';
import { softLight } from './additive-light.js';
import { retireUndrawn } from './retained-pool.js';

/**
 * The glint of a home's tax: a few gold stars twinkle over the house. Our own effect. Extents in world px at
 * zoom 1 and times in sim ticks, authored by eye.
 */

const STAR_LIGHT = 0xffe08a;

/** Ticks the whole glint lasts. */
const GLINT_TICKS = 32;

const TWINKLES = 9;
const TWINKLE_PX = 33;
/** A twinkle's least size against its largest. */
const TWINKLE_SMALL = 0.5;
/** Ticks a twinkle lives, and how far it drifts up meanwhile. */
const TWINKLE_TICKS = 13;
const TWINKLE_RISE = 7;
/** The part of the house the twinkles keep to, across and down from the roof's top. */
const TWINKLE_ACROSS = 0.72;
const TWINKLE_TOP = 0.06;
const TWINKLE_DOWN = 0.62;

const COVER = 0.5;
const STAR_FRAME_PX = 33;

/** The streams of the random numbers. */
const SEED_DELAY = 0;
const SEED_X = 1;
const SEED_Y = 2;
const SEED_SIZE = 3;
const SEED_STREAMS = 4;

interface GlintNode {
  readonly root: Container;
  readonly twinkles: readonly Sprite[];
}

export interface TaxGlintFrame {
  readonly drawn: DrawnGeometry;
  readonly viewport: Viewport;
  /** Interpolated render clock, `tick + alpha`. */
  readonly renderTime: number;
  /** Whether the view is near enough for the glint to read. */
  readonly shown: boolean;
}

export class TaxGlintLayer {
  /** The tick each home's tax fell at, until its glint is over. */
  private readonly glints = new Map<number, number>();
  private readonly nodes = new Map<number, GlintNode>();
  private readonly seen = new Set<number>();
  private star: Texture | undefined;

  /** Everything sits in the depth-sorted sprite layer, so what stands in front of the house covers it. */
  constructor(private readonly spriteLayer: Container) {}

  ingest(events: readonly SimEvent[], tick: number): void {
    for (const ev of events) if (ev.kind === 'homeTaxPaid') this.glints.set(ev.home, tick);
  }

  draw({ drawn, viewport, renderTime, shown }: TaxGlintFrame): void {
    this.seen.clear();
    for (const [home, since] of this.glints) {
      const age = renderTime - since;
      if (age >= GLINT_TICKS) {
        this.glints.delete(home);
        continue;
      }
      // A house only remembered under the fog has no bounds, and its light would tell that it still stands.
      const bounds = drawn.boundsOf(home);
      const depth = drawn.depthOf?.(home);
      if (!shown || age < 0 || bounds === undefined || depth === undefined) continue;
      const x = (bounds.minX + bounds.maxX) / 2;
      const y = bounds.minY;
      if (!isVisible(viewport, x, y)) continue;
      const node = this.nodeOf(home);
      node.root.position.set(x, y);
      node.root.zIndex = depth + SHADOW_DEPTH_EPS;
      poseGlint(node, bounds, age, home ^ since);
      this.seen.add(home);
    }
    retireUndrawn(this.nodes, this.seen, destroyGlint);
  }

  destroy(): void {
    for (const node of this.nodes.values()) destroyGlint(node);
    this.glints.clear();
    this.nodes.clear();
    this.star?.destroy(true);
    this.star = undefined;
  }

  private nodeOf(home: number): GlintNode {
    let node = this.nodes.get(home);
    if (node === undefined) {
      this.star ??= softLight(STAR_FRAME_PX, STAR_FRAME_PX, COVER, (across, down) =>
        // An astroid: four long points and a bright heart.
        clamp01(1.25 * (1 - (Math.sqrt(Math.abs(across)) + Math.sqrt(Math.abs(2 * down - 1))) ** 2)),
      );
      const { star } = this;
      const twinkles = Array.from({ length: TWINKLES }, () => starSprite(star));
      const root = new Container();
      root.addChild(...twinkles);
      this.spriteLayer.addChild(root);
      node = { root, twinkles };
      this.nodes.set(home, node);
    }
    return node;
  }
}

function starSprite(texture: Texture): Sprite {
  const sprite = worldBatched(new Sprite(texture));
  sprite.anchor.set(0.5);
  sprite.tint = STAR_LIGHT;
  return sprite;
}

/** Alpha, not visibility, hides a star: a visibility change rebuilds the layer's draw instructions. */
function poseGlint(node: GlintNode, bounds: EntityBounds, age: number, seed: number): void {
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  for (let i = 0; i < node.twinkles.length; i++) {
    const twinkle = node.twinkles[i];
    if (twinkle === undefined) continue;
    const stream = i * SEED_STREAMS;
    // Each star has its own share of the time, so they never all burst at once.
    const start = ((i + frac(seed, stream + SEED_DELAY)) / TWINKLES) * (GLINT_TICKS - TWINKLE_TICKS);
    const life = (age - start) / TWINKLE_TICKS;
    const shine = life <= 0 || life >= 1 ? 0 : Math.sin(Math.PI * life);
    twinkle.alpha = shine;
    twinkle.scale.set(
      (shine * TWINKLE_PX * lerp(TWINKLE_SMALL, 1, frac(seed, stream + SEED_SIZE))) / STAR_FRAME_PX,
    );
    twinkle.position.set(
      (frac(seed, stream + SEED_X) - 0.5) * width * TWINKLE_ACROSS,
      (TWINKLE_TOP + frac(seed, stream + SEED_Y) * TWINKLE_DOWN) * height - TWINKLE_RISE * clamp01(life),
    );
  }
}

function destroyGlint(node: GlintNode): void {
  node.root.destroy({ children: true });
}

import { entityById, type SimEvent, type WorldSnapshot } from '@open-northland/sim';
import { type Container, Sprite, type Texture } from 'pixi.js';
import { BONES_COAT } from '../../../data/effects/body-coat.js';
import { frac } from '../../../data/effects/index.js';
import {
  ARC_FRAME_PX,
  BOLT_FOOT,
  BOLT_FRAME_HEIGHT,
  BOLT_FRAME_WIDTH,
  BOLT_VARIANTS,
  paintArcs,
  paintBolts,
} from '../../../data/effects/lightning-sheet.js';
import {
  ARC_VARIANTS,
  type ArcPose,
  arcPose,
  BOLT_TICKS,
  boltPose,
  SHOCK_ARCS,
  SPARK_ARCS,
  SPARK_TICKS,
  showsSkeleton,
} from '../../../data/effects/shock.js';
import { fogOpenAtNode } from '../../../data/fog/index.js';
import { clamp, clamp01 } from '../../../data/math.js';
import {
  halfCellToScreenX,
  halfCellToScreenY,
  isVisible,
  TILE_HALF_H,
  TILE_HALF_W,
  type Viewport,
} from '../../../data/projection/index.js';
import { SHADOW_DEPTH_EPS, screenDepth } from '../../../data/scene/index.js';
import { readCaughtPose } from '../../../data/scene/snapshot-readers/index.js';
import { type ElevationField, terrainLiftAtNode } from '../../../data/terrain/index.js';
import { SelectionSprite } from '../../selection/sprite-effect.js';
import type { DrawnGeometry, DrawnWalker } from '../../sprite-pool/index.js';
import { PaintedSheet } from '../../textures/painted-sheet.js';
import type { TextureCache } from '../../textures/texture-cache.js';
import { worldBatched } from '../../world-batch/batcher.js';
import { additiveLight } from '../additive-light.js';
import type { FallingBonesGfx } from '../falling-skeletons.js';
import { retireUndrawn } from '../retained-pool.js';
import { WalkerHits } from './walker-hits.js';

/** A standing body, world px: where a bolt's foot comes down over its feet, and the arcs' room on it when
 *  its drawn bounds are not known. */
const HEAD_ABOVE_FEET = 32;
const BODY_HALF_WIDTH = 11;
const BODY_HEIGHT = 38;
/** The light a bolt throws on the ground round its foot. */
const GROUND_LIGHT_WIDTH = 150;
const GROUND_LIGHT_HEIGHT = (GROUND_LIGHT_WIDTH * TILE_HALF_H) / TILE_HALF_W;
const GROUND_LIGHT_TINT = 0x8c9cff;
const GROUND_LIGHT_ALPHA = 0.55;
const LIGHT_FRAME_PX = 64;
/** The skeleton that shows through a body is scaled to its height, within these shares of the one a death
 *  leaves: a raised weapon stretches the drawn bounds. */
const SKELETON_SCALE = { min: 0.7, max: 0.95 } as const;

interface Bolt {
  readonly target: number;
  readonly hx: number;
  readonly hy: number;
  readonly tick: number;
}

interface Spark {
  readonly hx: number;
  readonly hy: number;
  readonly tick: number;
}

interface BoltNode {
  readonly bolt: Sprite;
  readonly light: Sprite;
}

interface BodyNode {
  readonly arcs: readonly Sprite[];
  readonly bones: Sprite;
}

export interface LightningFrame {
  readonly snapshot: WorldSnapshot;
  /** The drawn people and animals on the map ground, off the pool's culled draw list. */
  readonly walkers: readonly DrawnWalker[];
  readonly drawn: DrawnGeometry;
  readonly elevation: ElevationField;
  readonly viewport: Viewport;
  readonly fogVisible?: ((x: number, y: number) => boolean) | undefined;
  /** Whether the view's scale leaves the small arcs to draw. */
  readonly arcs: boolean;
  /** Interpolated render clock, `tick + alpha`. */
  readonly renderTime: number;
}

/**
 * The thunder amulet at work: the bolts that come down from the sky, the sparks of an electric blow and the
 * arcs that run over a body lightning holds (`data/effects/shock.ts`). The sprites sit in the depth-sorted
 * sprite layer over the struck body and draw through the world batch. A bolt draws at every zoom: it tells of
 * a fight to a view too wide for its bodies, and few stand at once.
 */
export class LightningLayer {
  private readonly boltSheet = new PaintedSheet(() => ({
    pixels: paintBolts(),
    frameWidth: BOLT_FRAME_WIDTH,
    frameHeight: BOLT_FRAME_HEIGHT,
    columns: BOLT_VARIANTS,
    pixelArt: true,
  }));
  private readonly arcSheet = new PaintedSheet(() => ({
    pixels: paintArcs(),
    frameWidth: ARC_FRAME_PX,
    frameHeight: ARC_FRAME_PX,
    columns: ARC_VARIANTS,
    pixelArt: true,
  }));
  private lightTexture: Texture | undefined;
  private readonly bolts: Bolt[] = [];
  private readonly boltNodes = new Map<Bolt, BoltNode>();
  private readonly drawnBolts = new Set<Bolt>();
  /** Struck body → its latest electric blow. */
  private readonly sparks = new Map<number, Spark>();
  private readonly bodyNodes = new Map<number, BodyNode>();
  private readonly drawnBodies = new Set<number>();
  private readonly arc: ArcPose = { x: 0, y: 0, variant: 0, mirrored: false, light: 0 };
  private skeleton: { readonly gfx: FallingBonesGfx; readonly scale: number } | undefined;
  private readonly shocked = new WalkerHits<'person' | 'animal'>((snapshot, ref) => {
    const components = entityById(snapshot, ref)?.components;
    if (components === undefined || readCaughtPose(components)?.by !== 'shocked') return undefined;
    return 'Person' in components ? 'person' : 'animal';
  });

  constructor(
    private readonly spriteLayer: Container,
    private readonly textures: TextureCache,
  ) {}

  /** The standing skeleton that shows through a struck body: the first frame of a falling one. */
  setSkeleton(gfx: FallingBonesGfx | undefined, scale = 1): void {
    this.skeleton = gfx === undefined ? undefined : { gfx, scale };
  }

  ingest(events: readonly SimEvent[], tick: number): void {
    for (const event of events) {
      if (event.kind === 'lightningStruck') {
        this.bolts.push({ target: event.target, hx: event.at.hx, hy: event.at.hy, tick });
      } else if ((event.kind === 'combatHit' || event.kind === 'projectileHit') && event.charged === true) {
        this.sparks.set(event.target, { hx: event.at.hx, hy: event.at.hy, tick });
      }
    }
  }

  draw(frame: LightningFrame): void {
    this.drawBolts(frame);
    this.drawBodies(frame);
  }

  destroy(): void {
    for (const node of this.boltNodes.values()) destroyBolt(node);
    for (const node of this.bodyNodes.values()) destroyBody(node);
    this.boltNodes.clear();
    this.bodyNodes.clear();
    this.bolts.length = 0;
    this.sparks.clear();
    this.boltSheet.destroy();
    this.arcSheet.destroy();
    this.lightTexture?.destroy(true);
    this.lightTexture = undefined;
  }

  private drawBolts({ drawn, elevation, viewport, fogVisible, renderTime }: LightningFrame): void {
    this.drawnBolts.clear();
    let live = 0;
    for (const bolt of this.bolts) {
      const age = renderTime - bolt.tick;
      if (age >= BOLT_TICKS) continue;
      this.bolts[live++] = bolt;
      // A body killed by its bolt is gone from the map, so the bolt stands on its node.
      const feet = drawn.anchorOf(bolt.target);
      const groundY = halfCellToScreenY(bolt.hy);
      const x = feet?.x ?? halfCellToScreenX(bolt.hx, bolt.hy);
      const y = feet?.y ?? groundY - terrainLiftAtNode(elevation, bolt.hx, bolt.hy);
      if (!fogOpenAtNode(fogVisible, bolt.hx, bolt.hy)) continue;
      if (!isVisible(viewport, x, y, BOLT_FRAME_HEIGHT)) continue;
      const depth = drawn.depthOf?.(bolt.target) ?? screenDepth(x, groundY, 'settler');
      this.placeBolt(bolt, x, y, depth, age);
      this.drawnBolts.add(bolt);
    }
    this.bolts.length = live;
    retireUndrawn(this.boltNodes, this.drawnBolts, destroyBolt);
  }

  private placeBolt(strike: Bolt, x: number, y: number, depth: number, age: number): void {
    let node = this.boltNodes.get(strike);
    if (node === undefined) {
      this.lightTexture ??= additiveLight(LIGHT_FRAME_PX, (radius) => clamp01(1 - radius) ** 2);
      const light = worldBatched(new Sprite(this.lightTexture));
      light.anchor.set(0.5);
      light.width = GROUND_LIGHT_WIDTH;
      light.height = GROUND_LIGHT_HEIGHT;
      light.tint = GROUND_LIGHT_TINT;
      const bolt = worldBatched(new Sprite());
      this.spriteLayer.addChild(light, bolt);
      node = { bolt, light };
      this.boltNodes.set(strike, node);
    }
    const { bolt, light } = node;
    const pose = boltPose(age);
    const seed = strike.target ^ strike.tick;
    const first = Math.floor(frac(seed, 0) * BOLT_VARIANTS);
    bolt.texture = this.boltSheet.frame((first + pose.channel) % BOLT_VARIANTS);
    bolt.position.set(Math.round(x - BOLT_FOOT.x), Math.round(y - HEAD_ABOVE_FEET - BOLT_FOOT.y));
    bolt.alpha = pose.light;
    bolt.zIndex = depth + SHADOW_DEPTH_EPS;
    light.position.set(x, y);
    light.alpha = pose.light * GROUND_LIGHT_ALPHA;
    light.zIndex = depth - SHADOW_DEPTH_EPS;
  }

  private drawBodies(frame: LightningFrame): void {
    this.drawnBodies.clear();
    for (const { ref, value } of this.shocked.of(frame.snapshot, frame.walkers)) {
      const bones = value === 'person' && showsSkeleton(ref, frame.renderTime);
      this.drawBody(ref, frame, frame.arcs ? SHOCK_ARCS : 0, bones);
    }
    for (const [ref, { hx, hy, tick }] of this.sparks) {
      if (frame.renderTime - tick >= SPARK_TICKS) {
        this.sparks.delete(ref);
        continue;
      }
      // The pool also answers for a selected body that stands in the fog, drawn for its portrait alone.
      if (!frame.arcs || this.drawnBodies.has(ref) || !fogOpenAtNode(frame.fogVisible, hx, hy)) continue;
      this.drawBody(ref, frame, SPARK_ARCS, false);
    }
    retireUndrawn(this.bodyNodes, this.drawnBodies, destroyBody);
  }

  private drawBody(ref: number, frame: LightningFrame, arcs: number, bones: boolean): void {
    const { drawn, viewport, renderTime } = frame;
    const feet = drawn.anchorOf(ref);
    const depth = drawn.depthOf?.(ref);
    if (feet === undefined || depth === undefined || !isVisible(viewport, feet.x, feet.y)) return;
    const node = this.bodyNodeOf(ref);
    const top = drawn.boundsOf(ref)?.minY ?? feet.y - BODY_HEIGHT;
    const { arc } = this;
    for (let i = 0; i < node.arcs.length; i++) {
      const sprite = node.arcs[i];
      if (sprite === undefined) continue;
      sprite.alpha = 0;
      if (i >= arcs) continue;
      arcPose(renderTime, ref, i, arc);
      sprite.texture = this.arcSheet.frame(arc.variant);
      sprite.scale.x = arc.mirrored ? -1 : 1;
      const x = feet.x + arc.x * BODY_HALF_WIDTH + (arc.mirrored ? ARC_FRAME_PX : -ARC_FRAME_PX) / 2;
      sprite.position.set(Math.round(x), Math.round(top + arc.y * (feet.y - top) - ARC_FRAME_PX / 2));
      sprite.alpha = arc.light;
      sprite.zIndex = depth + 2 * SHADOW_DEPTH_EPS;
    }
    this.placeBones(node.bones, ref, feet, feet.y - top, depth, bones);
    this.drawnBodies.add(ref);
  }

  private placeBones(
    bones: Sprite,
    ref: number,
    feet: { readonly x: number; readonly y: number },
    height: number,
    depth: number,
    shown: boolean,
  ): void {
    const skeleton = this.skeleton;
    const clip = skeleton?.gfx.clips[ref % skeleton.gfx.clips.length];
    const art = clip?.frames[0];
    if (!shown || skeleton === undefined || art === undefined) {
      bones.alpha = 0;
      return;
    }
    const { gfx } = skeleton;
    const tall = -art.offsetY * skeleton.scale;
    const scale = skeleton.scale * clamp(height / tall, SKELETON_SCALE.min, SKELETON_SCALE.max);
    bones.texture = this.textures.get(gfx.source, art);
    bones.scale.set(scale);
    bones.position.set(feet.x + art.offsetX * scale, feet.y + art.offsetY * scale);
    bones.alpha = 1;
    bones.zIndex = depth + SHADOW_DEPTH_EPS;
  }

  private bodyNodeOf(ref: number): BodyNode {
    let node = this.bodyNodes.get(ref);
    if (node !== undefined) return node;
    const bones = worldBatched(new SelectionSprite());
    const arcs = Array.from({ length: SHOCK_ARCS }, () => worldBatched(new Sprite()));
    this.spriteLayer.addChild(bones, ...arcs);
    bones.coatEffect = BONES_COAT;
    node = { arcs, bones };
    this.bodyNodes.set(ref, node);
    return node;
  }
}

function destroyBolt({ bolt, light }: BoltNode): void {
  bolt.destroy();
  light.destroy();
}

function destroyBody({ arcs, bones }: BodyNode): void {
  for (const arc of arcs) arc.destroy();
  bones.destroy();
}

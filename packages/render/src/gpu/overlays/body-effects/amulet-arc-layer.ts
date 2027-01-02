import { entityById, type WorldSnapshot } from '@open-northland/sim';
import { type Container, Sprite } from 'pixi.js';
import {
  ARC_DOTS,
  ARC_DRAW_SCALE,
  ARC_FRAME_PX,
  type ArcDot,
  arcDot,
  arcDotStrip,
} from '../../../data/effects/amulet-arcs.js';
import { SHADOW_DEPTH_EPS } from '../../../data/scene/index.js';
import { readEquipmentMisc } from '../../../data/scene/snapshot-readers/index.js';
import { PaintedSheet } from '../../textures/painted-sheet.js';
import { worldBatched } from '../../world-batch/batcher.js';
import { type BodyMarksFrame, BodyNodes, type StandingBody, standingBody } from './body-marks.js';
import { WalkerHits } from './walker-hits.js';

/** A wearer's arcs are a bit set of colours, so the strip holds at most this many. */
const MAX_ARC_COLOURS = 30;
/** A dot owns a sprite under its wearer and one over, and shows the one on its side of the feet line. */
const DOT_SIDES = 2;
const SPRITES_PER_ARC = ARC_DOTS * DOT_SIDES;

interface ArcNode {
  /** {@link SPRITES_PER_ARC} sprites per arc, the arcs in rising colour order; each dot's back sprite,
   *  then its front one. */
  readonly sprites: Sprite[];
  /** The colours the sprites were dressed for, a bit each. */
  colours: number;
}

/**
 * The arcs of light round each drawn human who carries an amulet the app gave a colour (see
 * `data/effects/amulet-arcs.ts`): one per colour carried, however many amulets share it. The sprites sit
 * in the depth-sorted sprite layer just over or under their wearer, so an arc passes behind the body and
 * whatever stands in front of the wearer covers it. A sprite keeps its side for life and a dot crossing
 * the feet line hands over by alpha, so a standing wearer's arcs never re-sort their depth band. They
 * draw through the world batch off one strip, so a company of wearers adds quads to the batch rather
 * than breaking it.
 */
export class AmuletArcLayer {
  private colourOfGood: ReadonlyMap<number, number> | undefined;
  /** A dot frame per colour. */
  private strip: PaintedSheet | undefined;
  private readonly nodes = new BodyNodes<ArcNode>(() => ({ sprites: [], colours: 0 }), destroyNode);
  private readonly dot: ArcDot = { x: 0, y: 0, scale: 1, alpha: 1, front: true };
  /** Each drawn wearer's colours, a bit each. */
  private readonly wearers = new WalkerHits((snapshot, ref) => {
    const colourOfGood = this.colourOfGood;
    const worn = colourOfGood === undefined ? 0 : coloursWorn(snapshot, ref, colourOfGood);
    return worn === 0 ? undefined : worn;
  });

  constructor(private readonly spriteLayer: Container) {}

  /** Good type → the colour (0xRRGGBB) of the arc a carrier of that good shows; `null` draws none. */
  setColours(colourOfGood: ReadonlyMap<number, number> | null): void {
    this.nodes.clear();
    this.strip?.destroy();
    this.strip = undefined;
    this.colourOfGood = undefined;
    this.wearers.forget();
    if (colourOfGood === null || colourOfGood.size === 0) return;
    const colours: number[] = [];
    const indexOfGood = new Map<number, number>();
    for (const [good, colour] of colourOfGood) {
      let index = colours.indexOf(colour);
      if (index === -1 && colours.length < MAX_ARC_COLOURS) index = colours.push(colour) - 1;
      if (index !== -1) indexOfGood.set(good, index);
    }
    this.strip = new PaintedSheet(() => ({
      pixels: arcDotStrip(colours),
      frameWidth: ARC_FRAME_PX,
      frameHeight: ARC_FRAME_PX,
      columns: colours.length,
    }));
    this.colourOfGood = indexOfGood;
  }

  draw(frame: BodyMarksFrame): void {
    this.nodes.begin();
    const { strip } = this;
    if (strip !== undefined) {
      for (const { ref, value: worn } of this.wearers.of(frame.snapshot, frame.walkers)) {
        const body = standingBody(frame, ref);
        if (body === undefined) continue;
        const node = this.nodes.of(ref);
        this.dress(node, worn, strip);
        this.place(node, ref, body, frame.renderTime);
      }
    }
    this.nodes.end();
  }

  destroy(): void {
    this.nodes.clear();
    this.strip?.destroy();
  }

  /** Give `node` the sprites of the `worn` colours. */
  private dress(node: ArcNode, worn: number, strip: PaintedSheet): void {
    if (node.colours === worn) return;
    node.colours = worn;
    let used = 0;
    for (let colour = 0; worn >> colour !== 0; colour++) {
      if ((worn & (1 << colour)) === 0) continue;
      const texture = strip.frame(colour);
      for (let slot = 0; slot < SPRITES_PER_ARC; slot++) {
        let sprite = node.sprites[used];
        if (sprite === undefined) {
          sprite = worldBatched(new Sprite());
          sprite.anchor.set(0.5);
          this.spriteLayer.addChild(sprite);
          node.sprites.push(sprite);
        }
        sprite.texture = texture;
        used++;
      }
    }
    for (const spare of node.sprites.splice(used)) spare.destroy();
  }

  private place(node: ArcNode, ref: number, { feet, depth }: StandingBody, renderTime: number): void {
    const dot = this.dot;
    const dots = node.sprites.length / DOT_SIDES;
    const arcs = dots / ARC_DOTS;
    for (let i = 0; i < dots; i++) {
      const back = node.sprites[i * DOT_SIDES];
      const front = node.sprites[i * DOT_SIDES + 1];
      if (back === undefined || front === undefined) continue;
      arcDot(renderTime, ref, Math.trunc(i / ARC_DOTS), arcs, i % ARC_DOTS, dot);
      const shown = dot.front ? front : back;
      shown.position.set(feet.x + dot.x, feet.y + dot.y);
      shown.scale.set(dot.scale * ARC_DRAW_SCALE);
      shown.alpha = dot.alpha;
      (dot.front ? back : front).alpha = 0;
      back.zIndex = depth - SHADOW_DEPTH_EPS;
      front.zIndex = depth + SHADOW_DEPTH_EPS;
    }
  }
}

/** The colours of the amulets `ref` carries, a bit each; 0 for none. */
function coloursWorn(
  snapshot: WorldSnapshot,
  ref: number,
  colourOfGood: ReadonlyMap<number, number>,
): number {
  const components = entityById(snapshot, ref)?.components;
  const misc = components === undefined ? undefined : readEquipmentMisc(components);
  if (misc === undefined) return 0;
  let worn = 0;
  for (const slot of misc) {
    const good = slot?.goodType;
    const colour = typeof good === 'number' ? colourOfGood.get(good) : undefined;
    if (colour !== undefined) worn |= 1 << colour;
  }
  return worn;
}

function destroyNode(node: ArcNode): void {
  for (const sprite of node.sprites) sprite.destroy();
}

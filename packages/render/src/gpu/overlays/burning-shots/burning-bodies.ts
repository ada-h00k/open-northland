import type { EntitySnapshot, WorldSnapshot } from '@open-northland/sim';
import {
  type BlazePose,
  BODY_FIRE_FEET,
  BODY_FIRE_FRAME_H,
  BODY_FIRE_FRAME_W,
  BODY_FIRE_H,
  BODY_FIRE_MAN,
  BODY_FIRE_TEXELS,
  BODY_GLOW_CELL,
  BODY_SMOKE_CELL,
  type BodyBlaze,
  blazeFlare,
  bodyFireCell,
  bodyFireFrame,
  caughtBlaze,
  easeBlaze,
  followBody,
  frac,
  loseBody,
  poseBlaze,
} from '../../../data/effects/index.js';
import { cycle } from '../../../data/math.js';
import { bodiesAblazeOf } from '../../../data/scene/index.js';
import { readAblaze, readPersonView } from '../../../data/scene/snapshot-readers/index.js';
import type { BodyFireArt } from './body-fire-art.js';
import { EMBER_ALPHA, type FireBrush, FLAME_DEPTH_EPS, type SheetStand } from './fire-brush.js';
import type { BurningShotFrame } from './frame.js';

/** Bodies past this many burn without glow, smoke or embers. */
const MAX_FULL_BODIES = 40;
/** A frame texel in world px. */
const TEXEL = 1 / BODY_FIRE_TEXELS;
/** Flames keep their own light at night; smoke darkens with the rest. */
const FLAME: SheetStand = { footY: BODY_FIRE_FEET / BODY_FIRE_H, nightLit: 1 };
const GLOW: SheetStand = { footY: 0.5, nightLit: 1 };
const SMOKE: SheetStand = { footY: 0.5, nightLit: 0 };
/** Seeds apart for the fires side by side on one beast, and for the front flames of each. */
const SEEDS_PER_BODY = 8;
const FRONT_SEED = 4;

/** The light the flames throw round the body: a flat pool on the ground and a halo at the trunk. */
const POOL_PX = { width: 74, height: 30 };
const POOL_ALPHA = 0.3;
const HALO_PX = { width: 58, height: 74 };
const HALO_ALPHA = 0.3;
const HALO_UP = 0.6;
const GLOW_FLICKER = 0.16;

const PUFFS = 6;
const PUFF_RISE_TICKS = 34;
const PUFF_FROM = 1.15;
const PUFF_RISE_PX = 46;
const PUFF_DRIFT_PX = 8;
const PUFF_PX = 21;
const PUFF_ALPHA = 0.15;

/** The steady embers of each fire; only a big one smokes. */
const EMBERS = { small: 2, big: 7 } as const;
const EMBER_RISE_TICKS = 18;
const EMBER_RISE_PX = 58;
const EMBER_SPREAD_PX = 22;
const EMBER_SWAY_PX = 3;
const EMBER_PX = 1.3;
/** Embers a fire throws as it catches, on top of the steady ones. */
const FLARE_EMBERS = 6;

/** The random draws of a body's embers and smoke, apart from the flames' own. */
const EMBER_DRAW = 40;
const EMBER_PATH_DRAW = 60;
const PUFF_DRAW = 80;

/** The fire on living bodies a fiery blow set alight: flames wrapped round the body and licking over it,
 *  which flare up at each blow and die down when it has burned off. A body that is not drawn, or has died,
 *  shows none. */
export class BurningBodies {
  private readonly blazes = new Map<number, BodyBlaze>();
  private readonly alight = new Set<number>();
  private readonly pose: BlazePose = {
    fire: 'small',
    size: 1,
    fires: 1,
    gap: 0,
    scaleX: 1,
    scaleY: 1,
    lean: 0,
    alpha: 0,
    frontAlpha: 0,
  };

  constructor(
    private readonly brush: FireBrush,
    private readonly art: BodyFireArt,
  ) {}

  burns(snapshot: WorldSnapshot): boolean {
    return this.blazes.size > 0 || bodiesAblazeOf(snapshot).length > 0;
  }

  draw(frame: BurningShotFrame): void {
    if (!this.burns(frame.snapshot) || !this.art.ready()) return;
    this.alight.clear();
    for (const entity of bodiesAblazeOf(frame.snapshot)) {
      if (isStructure(entity.components)) this.lightStructure(frame, entity.id);
      else this.keepAlight(entity, frame.renderTime);
    }
    let shown = 0;
    for (const [id, blaze] of this.blazes) {
      if (!this.alight.has(id)) easeBlaze(blaze, null, 0, frame.renderTime);
      const out = !this.alight.has(id) && blaze.level <= 0;
      if (!out && this.drawBody(frame, id, blaze, shown < MAX_FULL_BODIES)) shown++;
      else if (!this.alight.has(id)) this.blazes.delete(id);
    }
  }

  destroy(): void {
    this.blazes.clear();
    this.art.destroy();
  }

  /** A burning building or vehicle wears the flames of its damage (`DamageEffects`); only their light is cast
   *  here. */
  private lightStructure({ drawn }: BurningShotFrame, id: number): void {
    const feet = drawn.anchorOf(id);
    if (feet !== undefined) this.brush.light('fire', id, feet.x, feet.y);
  }

  private keepAlight(entity: EntitySnapshot, renderTime: number): void {
    const fire = readAblaze(entity.components);
    if (fire === null) return;
    this.alight.add(entity.id);
    let blaze = this.blazes.get(entity.id);
    if (blaze === undefined) {
      blaze = caughtBlaze(fire.size, fire.pending, holdsWeapon(entity.components), renderTime);
      this.blazes.set(entity.id, blaze);
    }
    easeBlaze(blaze, fire.size, fire.pending, renderTime);
  }

  /** Whether the body is drawn, so its fire shows. */
  private drawBody(frame: BurningShotFrame, id: number, blaze: BodyBlaze, full: boolean): boolean {
    const feet = frame.drawn.anchorOf(id);
    const bounds = frame.drawn.boundsOf(id);
    const depth = frame.drawn.depthOf?.(id);
    if (feet === undefined || bounds === undefined || depth === undefined) {
      loseBody(blaze);
      return false;
    }
    followBody(blaze, feet.x, Math.max(1, feet.y - bounds.minY), bounds.maxX - bounds.minX);
    const { brush, art, pose } = this;
    poseBlaze(blaze, pose);
    brush.source('body', id);
    if (full) this.drawGlow(frame.renderTime, id, blaze, feet, depth - 2 * FLAME_DEPTH_EPS);
    for (let i = 0; i < pose.fires; i++) {
      const seed = id * SEEDS_PER_BODY + i;
      const x = feet.x + (i - (pose.fires - 1) / 2) * pose.gap;
      const back = art.cell(bodyFireCell(pose.fire, bodyFireFrame(seed, frame.renderTime)));
      const front = art.cell(bodyFireCell('front', bodyFireFrame(seed + FRONT_SEED, frame.renderTime)));
      const scaleX = pose.scaleX * TEXEL * (frac(seed, 1) < 0.5 ? -1 : 1);
      const scaleY = pose.scaleY * TEXEL;
      const behind = depth - FLAME_DEPTH_EPS;
      const over = depth + FLAME_DEPTH_EPS;
      brush.sheetSprite(back, FLAME, x, feet.y, behind, scaleX, scaleY, pose.alpha, pose.lean);
      brush.sheetSprite(front, FLAME, x, feet.y, over, -scaleX, scaleY, pose.frontAlpha, pose.lean);
    }
    brush.light('burningArrow', id, feet.x, feet.y);
    if (full && frame.detail.fireEmbers) {
      const big = pose.fire === 'big';
      if (big) this.drawSmoke(frame.renderTime, id, feet, depth + FLAME_DEPTH_EPS);
      this.drawEmbers(frame.renderTime, id, big ? EMBERS.big : EMBERS.small, blaze, feet);
    }
    return true;
  }

  private drawGlow(time: number, id: number, blaze: BodyBlaze, feet: Point, depth: number): void {
    const { brush, pose } = this;
    const light = this.art.cell(BODY_GLOW_CELL);
    const flicker = 1 - GLOW_FLICKER * (0.5 + 0.5 * Math.sin(time * 2.1 + id) * Math.sin(time * 0.83 + id));
    const alpha = pose.alpha * (0.5 + 0.5 * blaze.level) * flicker * (1 + blazeFlare(blaze));
    const spread = pose.size * (1 + (pose.fires - 1) / 2);
    const blot = (size: Extent, y: number, share: number): void => {
      const scaleX = (size.width * spread) / BODY_FIRE_FRAME_W;
      const scaleY = (size.height * pose.size) / BODY_FIRE_FRAME_H;
      brush.sheetSprite(light, GLOW, feet.x, y, depth, scaleX, scaleY, share * alpha);
    };
    blot(POOL_PX, feet.y, POOL_ALPHA);
    blot(HALO_PX, feet.y - BODY_FIRE_MAN * HALO_UP * pose.size, HALO_ALPHA);
  }

  private drawSmoke(time: number, id: number, feet: Point, depth: number): void {
    const { brush, pose } = this;
    const smoke = this.art.cell(BODY_SMOKE_CELL);
    for (let i = 0; i < PUFFS; i++) {
      const t = cycle(time / PUFF_RISE_TICKS + i / PUFFS + frac(id, PUFF_DRAW));
      const side = frac(id, PUFF_DRAW + 1 + i) - 0.5;
      const x = feet.x + side * PUFF_DRIFT_PX + t * PUFF_DRIFT_PX;
      const y = feet.y - (BODY_FIRE_MAN * PUFF_FROM + t * PUFF_RISE_PX) * pose.size;
      const across = PUFF_PX * pose.size * (0.7 + t);
      const alpha = Math.sin(t * Math.PI) * PUFF_ALPHA * pose.alpha;
      const scaleX = across / BODY_FIRE_FRAME_W;
      const scaleY = across / BODY_FIRE_FRAME_H;
      brush.sheetSprite(smoke, SMOKE, x, y, depth, scaleX, scaleY, alpha);
    }
  }

  private drawEmbers(time: number, id: number, steady: number, blaze: BodyBlaze, feet: Point): void {
    const { brush, pose } = this;
    const flare = blazeFlare(blaze);
    const count = steady + (flare > 0 ? FLARE_EMBERS : 0);
    for (let i = 0; i < count; i++) {
      const turn = time / EMBER_RISE_TICKS + frac(id, EMBER_DRAW + i);
      const t = cycle(turn);
      // Each rise takes another path.
      const path = frac(id + Math.floor(turn), EMBER_PATH_DRAW + i);
      const sway = Math.sin(t * 7 + path * 9) * EMBER_SWAY_PX * t;
      const x = feet.x + ((path - 0.5) * EMBER_SPREAD_PX + sway) * pose.size - pose.lean * t * EMBER_RISE_PX;
      const y = feet.y - (8 + t * EMBER_RISE_PX * (0.6 + 0.6 * path)) * pose.size;
      const fading = Math.min(1, 5 * t) * (1 - t) ** 0.7;
      brush.ember(
        i,
        x,
        y,
        EMBER_PX * (1.2 - 0.5 * t),
        fading * EMBER_ALPHA * pose.alpha * (i < steady ? 1 : flare),
      );
    }
  }
}

interface Point {
  readonly x: number;
  readonly y: number;
}
interface Extent {
  readonly width: number;
  readonly height: number;
}

function isStructure(components: EntitySnapshot['components']): boolean {
  return 'Building' in components || 'Vehicle' in components;
}

/** Whether a body works or fights with its hands, as no beast or monster does. */
function holdsWeapon(components: EntitySnapshot['components']): boolean {
  const view = readPersonView(components);
  return view !== undefined && view.species === undefined;
}

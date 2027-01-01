import type { WorldSnapshot } from '@open-northland/sim';
import {
  BODY_FLAMES,
  type BodyBlaze,
  type BodyFlamePose,
  bodyFlame,
  CROWD_BODY_FLAMES,
  caughtBlaze,
  easeBlaze,
  frac,
} from '../../../data/effects/index.js';
import { bodiesAblazeOf } from '../../../data/scene/index.js';
import {
  EMBER_ALPHA,
  FIRE_GLOW,
  type FireBrush,
  FLAME_DEPTH_EPS,
  PUFF_ALPHA,
  PUFF_TINT,
} from './fire-brush.js';
import type { BurningShotFrame } from './frame.js';

/** Bodies past this many keep {@link CROWD_BODY_FLAMES} flames and no smoke or embers. */
const MAX_FULL_BODIES = 40;

const GLOW_SCALE = 0.42;
const GLOW_ALPHA = 0.34;
const GLOW_UP = 0.45;

const EMBERS = 3;
const EMBER_RISE_TICKS = 16;
const EMBER_RISE_PX = 30;
const EMBER_SPREAD_PX = 16;
const EMBER_PX = 1.6;

const PUFFS = 2;
const PUFF_RISE_TICKS = 26;
const PUFF_RISE_PX = 26;
const PUFF_DRIFT_PX = 6;
const PUFF_SCALE = 0.2;
/** How much fainter a body's smoke is than a ground fire's. */
const PUFF_SHARE = 0.6;

/** The random draws of a body's embers and smoke, apart from the flames' own. */
const EMBER_DRAW = 40;
const PUFF_DRAW = 60;

/** The fire on living bodies a fiery blow set alight: it flares up at each blow and dies down when it has
 *  burned off. A body that is not drawn, or has died, shows none. */
export class BurningBodies {
  private readonly blazes = new Map<number, BodyBlaze>();
  private readonly alight = new Set<number>();
  private readonly pose: BodyFlamePose = { x: 0, y: 0, scale: 0, alpha: 0, behind: false };

  constructor(private readonly brush: FireBrush) {}

  burns(snapshot: WorldSnapshot): boolean {
    return this.blazes.size > 0 || bodiesAblazeOf(snapshot).length > 0;
  }

  draw(frame: BurningShotFrame): void {
    this.alight.clear();
    for (const entity of bodiesAblazeOf(frame.snapshot)) {
      const { strength, pending } = (entity.components.Ablaze ?? {}) as {
        strength?: unknown;
        pending?: unknown;
      };
      if (typeof strength !== 'number' || typeof pending !== 'number') continue;
      this.alight.add(entity.id);
      let blaze = this.blazes.get(entity.id);
      if (blaze === undefined) {
        blaze = caughtBlaze(pending, frame.renderTime);
        this.blazes.set(entity.id, blaze);
      }
      easeBlaze(blaze, strength, pending, frame.renderTime);
    }
    let shown = 0;
    for (const [id, blaze] of this.blazes) {
      if (!this.alight.has(id)) {
        easeBlaze(blaze, 0, 0, frame.renderTime);
        if (blaze.level <= 0) {
          this.blazes.delete(id);
          continue;
        }
      }
      if (this.drawBody(frame, id, blaze, shown < MAX_FULL_BODIES)) shown++;
      else if (!this.alight.has(id)) this.blazes.delete(id);
    }
  }

  destroy(): void {
    this.blazes.clear();
  }

  /** Whether the body is drawn, so its fire shows. */
  private drawBody(frame: BurningShotFrame, id: number, blaze: BodyBlaze, full: boolean): boolean {
    const feet = frame.drawn.anchorOf(id);
    const bounds = frame.drawn.boundsOf(id);
    const body = frame.drawn.depthOf?.(id);
    if (feet === undefined || bounds === undefined || body === undefined) return false;
    const height = Math.max(1, feet.y - bounds.minY);
    const { brush, pose } = this;
    brush.source('body', id);
    const middleY = feet.y - height * GLOW_UP;
    brush.puff(id, feet.x, middleY, body - FLAME_DEPTH_EPS, GLOW_SCALE, GLOW_ALPHA * blaze.level, FIRE_GLOW);
    const flames = full ? BODY_FLAMES : CROWD_BODY_FLAMES;
    for (let i = 0; i < flames; i++) {
      bodyFlame(blaze, height, i, pose);
      const depth = body + (pose.behind ? -FLAME_DEPTH_EPS : FLAME_DEPTH_EPS);
      brush.flame(id * BODY_FLAMES + i, feet.x + pose.x, feet.y + pose.y, depth, pose.scale, pose.alpha);
    }
    brush.light('burningArrow', id, feet.x, middleY);
    if (full && frame.detail.fireEmbers) {
      this.drawSmokeAndEmbers(frame.renderTime, id, blaze, feet, height, body + FLAME_DEPTH_EPS);
    }
    return true;
  }

  private drawSmokeAndEmbers(
    renderTime: number,
    id: number,
    blaze: BodyBlaze,
    feet: { readonly x: number; readonly y: number },
    height: number,
    depth: number,
  ): void {
    for (let i = 0; i < PUFFS; i++) {
      const t = cycle(renderTime / PUFF_RISE_TICKS + frac(id, PUFF_DRAW + i));
      const alpha = Math.sin(t * Math.PI) * PUFF_ALPHA * PUFF_SHARE * blaze.level;
      const y = feet.y - height - t * PUFF_RISE_PX;
      this.brush.puff(id + i, feet.x + t * PUFF_DRIFT_PX, y, depth, PUFF_SCALE * (1 + t), alpha, PUFF_TINT);
    }
    for (let i = 0; i < EMBERS; i++) {
      const t = cycle(renderTime / EMBER_RISE_TICKS + frac(id, EMBER_DRAW + i));
      const x = feet.x + (frac(id, EMBER_DRAW + EMBERS + i) - 0.5) * EMBER_SPREAD_PX;
      const y = feet.y - height * GLOW_UP - t * EMBER_RISE_PX;
      this.brush.ember(i, x, y, EMBER_PX, Math.sin(t * Math.PI) * EMBER_ALPHA * blaze.level);
    }
  }
}

const cycle = (t: number): number => t - Math.floor(t);

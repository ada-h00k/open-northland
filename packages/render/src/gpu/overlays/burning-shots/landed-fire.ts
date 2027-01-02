import { components, type SimEvent, type WorldSnapshot } from '@open-northland/sim';
import {
  ARROW_GROUND_FLAME_TICKS,
  ARROW_HIT_FLASH_TICKS,
  BURST_SPARKS,
  BURST_SPLATTERS,
  BURST_TICKS,
  BURST_TONGUES,
  burstFlash,
  burstPose,
  burstSpark,
  burstSplatter,
  burstTongue,
  frac,
  GROUND_FIRE_FLAMES,
  groundFireFlame,
  groundFireStrength,
} from '../../../data/effects/index.js';
import { clamp01, cycle } from '../../../data/math.js';
import {
  halfCellToScreenX,
  halfCellToScreenY,
  isVisible,
  rowStagger,
  TILE_HALF_H,
} from '../../../data/projection/index.js';
import { groundFiresOf, screenDepth } from '../../../data/scene/index.js';
import { terrainLiftAtNode } from '../../../data/terrain/index.js';
import {
  EMBER_ALPHA,
  EMBER_BRIGHT,
  FIRE_CORE,
  FIRE_GLOW,
  type FireBrush,
  FLAME_DEPTH_EPS,
  GLOW_ALPHA,
  PUFF_ALPHA,
  PUFF_TINT,
} from './fire-brush.js';
import type { BurningShotFrame } from './frame.js';

/** Ground fires that draw smoke and embers in one frame and arrow landings remembered: bounds on what a
 *  siege or a volley can cost. */
const MAX_FULL_FIRES = 12;
const MAX_ARROW_MARKS = 64;
/** A ground fire reaches this far from its landing point, world px: the cull keeps one whose middle is
 *  just off screen. */
const GROUND_FIRE_REACH_PX = 120;
/** How long a landing node remembers the body its fire burns against: past any ground fire's life. */
const FIRE_OVER_MARGIN_TICKS = 120;
const FIRE_OVER_TICKS = components.GROUND_FIRE_TICKS + FIRE_OVER_MARGIN_TICKS;
/** One number per half-cell node; no map is this many nodes wide. */
const NODE_ROW_STRIDE = 1 << 16;

/** Sizes against the 64 px flame and smoke tiles. */
const GROUND_FLAME_SCALE = 1.3;
const GROUND_GLOW_SCALE = 2.2;
/** A ground flame's height when its fire is lowest, against full, and how it breathes. */
const GROUND_FLAME_LOW_SHARE = 0.45;
const BREATHE_SHARE = 0.1;
const BREATHE_RATE = 0.5;
/** A ground flame's opacity is its strength times this, so a young fire reads as fire, not haze. */
const GROUND_FLAME_FADE_IN = 3;
/** Smoke off a fire: where a puff starts above the ground, how far it rises, drifts and spreads, world px. */
const GROUND_FIRE_PUFFS = 3;
const PUFF_RISE_TICKS = 30;
const PUFF_FROM_PX = 30;
const PUFF_RISE_PX = 70;
const PUFF_DRIFT_PX = 14;
const PUFF_SPREAD_PX = 50;
const PUFF_SCALE = 0.45;
const GROUND_FIRE_EMBERS = 5;
const EMBER_RISE_TICKS = 18;
const EMBER_PX = 1.5;
const EMBER_RISE_PX = 60;
const EMBER_SPREAD_PX = 70;
const EMBER_SWAY_PX = 4;
const EMBER_SWAY_RATE = 9;

/** How many map rows in front of its landing point a fireball sorts, as the landing smoke does. */
const BURST_FORWARD_ROWS = 3;
/** The flames a fireball is made of, fanned this far apart per unit of its scale. */
const BURST_FLAMES = 5;
const BURST_SPREAD_PX = 11;
const BURST_DROP_PX = 6;
/** A fireball's flames are this much wider than tall, and each one out from the middle this much smaller. */
const BURST_WIDEN = 1.5;
const BURST_EDGE_SHRINK = 0.2;
/** A burst's flash sits this high over the landing point; its smoke starts once the fireball thins. */
const FLASH_HEIGHT_PX = 14;
const BURST_SMOKE_PUFFS = 4;
const BURST_SMOKE_FROM_TICK = 5;
const BURST_SMOKE_ALPHA = 0.4;
const BURST_SMOKE_SCALE = 0.7;
const BURST_SMOKE_TINT = 0x3a342e;
const SPARK_PX = 2.5;

const ARROW_GROUND_FLAME_SCALE = 0.4;
const ARROW_FLASH_SCALE = 0.4;
/** An arrow's landing mark: a ground flame shrinks to this share as it dies, a flash on a struck body
 *  swells from this many times its size less one, and either is opaque until this reciprocal of its life. */
const MARK_FLAME_LOW_SHARE = 0.5;
const MARK_FLASH_GROWTH = 1.4;
const MARK_FADE_OUT = 2;
/** A struck body takes the flash at its torso, where the arrow comes down. */
const STRIKE_HEIGHT_PX = 16;

/** Which of a seed's random draws each choice takes, and how far apart the flames of one burst are
 *  seeded, so no two of them move alike. */
const PUFF_PHASE_DRAW = 40;
const PUFF_SPREAD_DRAW = 50;
const EMBER_PHASE_DRAW = 60;
const EMBER_SPREAD_DRAW = 70;
const SMOKE_SPREAD_DRAW = 80;
const SMOKE_RISE_DRAW = 90;
const SPLATTER_SEED_STEP = 13;
const TONGUE_SEED_STEP = 5;
const BURST_FLAME_SEED_STEP = 7;

interface Landing {
  readonly hx: number;
  readonly hy: number;
  readonly tick: number;
  readonly seed: number;
}

interface Burst extends Landing {
  /** The house, wall or hull the shot struck, which the fire draws in front of. */
  readonly over: number | undefined;
}

interface ArrowMark extends Landing {
  /** It came down on bare ground, where it burns out; otherwise it flashes on what it struck. */
  readonly ground: boolean;
}

/** The fire burning shots leave where they come down: a stone's fireball, the fire on the ground while the
 *  sim's `GroundFire` burns, and the flame of an arrow burning out. */
export class LandedFire {
  private readonly bursts: Burst[] = [];
  private readonly marks: ArrowMark[] = [];
  private readonly siegeLandings = new Set<number>();
  /** The house, wall or hull each burning stone of this batch struck, by projectile id. */
  private readonly struck = new Map<number, number>();
  /** Per landing node with a fire alight, the body that fire burns against. */
  private readonly fireOver = new Map<number, { readonly over: number; readonly tick: number }>();
  private readonly burst = { scale: 0, alpha: 0 };
  private readonly spark = { x: 0, y: 0, alpha: 0 };
  private readonly tongue = { x: 0, y: 0, scale: 0, alpha: 0, lean: 0 };
  private readonly splatter = { x: 0, y: 0, scale: 0, alpha: 0 };
  private readonly flame = { x: 0, y: 0, scale: 0 };

  constructor(private readonly brush: FireBrush) {}

  /** Take in the burning shots that came down this frame. */
  ingest(events: readonly SimEvent[], tick: number): void {
    if (events.length === 0) return;
    this.siegeLandings.clear();
    this.struck.clear();
    for (const ev of events) {
      if (ev.kind === 'projectileHit' && ev.burning === true && ev.structure === true) {
        if (!this.struck.has(ev.projectile)) this.struck.set(ev.projectile, ev.target);
      }
    }
    for (const ev of events) {
      if (ev.kind !== 'groundBurst') continue;
      this.siegeLandings.add(ev.projectile);
      if (ev.burning !== true) continue;
      const over = this.struck.get(ev.projectile);
      this.bursts.push({ hx: ev.at.hx, hy: ev.at.hy, tick, seed: ev.projectile, over });
      if (over !== undefined) this.fireOver.set(nodeKey(ev.at.hx, ev.at.hy), { over, tick });
    }
    for (const [key, fire] of this.fireOver)
      if (tick - fire.tick > FIRE_OVER_TICKS) this.fireOver.delete(key);
    for (const ev of events) {
      if (ev.kind !== 'projectileMissed' && ev.kind !== 'projectileHit' && ev.kind !== 'arrowBlocked')
        continue;
      if (ev.burning !== true || this.siegeLandings.has(ev.projectile)) continue;
      if (this.marks.length >= MAX_ARROW_MARKS) this.marks.shift();
      const ground = ev.kind === 'projectileMissed';
      this.marks.push({ hx: ev.at.hx, hy: ev.at.hy, tick, seed: ev.projectile, ground });
    }
  }

  retireSpent(renderTime: number): void {
    retire(this.bursts, renderTime, burstLife);
    retire(this.marks, renderTime, markLife);
  }

  burns(snapshot: WorldSnapshot): boolean {
    return this.bursts.length > 0 || this.marks.length > 0 || groundFiresOf(snapshot).length > 0;
  }

  draw(frame: BurningShotFrame): void {
    this.drawGroundFires(frame);
    for (const burst of this.bursts) this.drawBurst(frame, burst);
    for (const mark of this.marks) this.drawMark(frame, mark);
  }

  /** Past {@link MAX_FULL_FIRES} on screen a ground fire keeps its flames only. */
  private drawGroundFires(frame: BurningShotFrame): void {
    let shown = 0;
    for (const entity of groundFiresOf(frame.snapshot)) {
      const fire = entity.components.GroundFire as Partial<Record<string, unknown>> | undefined;
      const { hx, hy, litTick, outTick } = fire ?? {};
      if (
        typeof hx !== 'number' ||
        typeof hy !== 'number' ||
        typeof litTick !== 'number' ||
        typeof outTick !== 'number'
      )
        continue;
      if (!inView(frame, hx, hy, GROUND_FIRE_REACH_PX)) continue;
      const strength = groundFireStrength(frame.renderTime - litTick, outTick - frame.renderTime);
      if (strength <= 0) continue;
      const over = this.frontOf(frame, this.fireOver.get(nodeKey(hx, hy))?.over);
      this.brush.source('groundFire', entity.id);
      this.drawGroundFlames(frame, entity.id, hx, hy, strength, over);
      if (frame.detail.fireEmbers && shown < MAX_FULL_FIRES) {
        this.drawRisingSmoke(frame, entity.id, hx, hy, strength, over);
      }
      shown++;
    }
  }

  /** A flame on the landing point and its six neighbours, over a glow. */
  private drawGroundFlames(
    frame: BurningShotFrame,
    id: number,
    hx: number,
    hy: number,
    strength: number,
    over: number,
  ): void {
    const { x, groundY, lift } = nodePoint(frame, hx, hy);
    const glowDepth = Math.max(over, screenDepth(x, groundY - TILE_HALF_H, 'projectile'));
    this.brush.puff(id, x, groundY - lift, glowDepth, GROUND_GLOW_SCALE, GLOW_ALPHA * strength, FIRE_GLOW);
    const grown = GROUND_FLAME_LOW_SHARE + (1 - GROUND_FLAME_LOW_SHARE) * strength;
    const alpha = Math.min(1, strength * GROUND_FLAME_FADE_IN);
    for (let i = 0; i < GROUND_FIRE_FLAMES; i++) {
      groundFireFlame(id, i, this.flame);
      const fx = x + this.flame.x;
      const fy = groundY + this.flame.y;
      const breathe = 1 + BREATHE_SHARE * Math.sin(frame.renderTime * BREATHE_RATE + i + id);
      const scale = GROUND_FLAME_SCALE * this.flame.scale * grown * breathe;
      const depth = Math.max(over, screenDepth(fx, fy, 'projectile'));
      this.brush.flame(id * GROUND_FIRE_FLAMES + i, fx, fy - lift, depth, scale, alpha);
    }
    this.brush.light('fire', id, x, groundY - lift);
  }

  private drawRisingSmoke(
    frame: BurningShotFrame,
    id: number,
    hx: number,
    hy: number,
    strength: number,
    over: number,
  ): void {
    const { x, groundY, lift } = nodePoint(frame, hx, hy);
    const y = groundY - lift;
    const depth = Math.max(over, screenDepth(x, groundY + TILE_HALF_H, 'projectile'));
    for (let i = 0; i < GROUND_FIRE_PUFFS; i++) {
      const t = cycle(frame.renderTime / PUFF_RISE_TICKS + frac(id, i + PUFF_PHASE_DRAW));
      const px = x + (frac(id, i + PUFF_SPREAD_DRAW) - 0.5) * PUFF_SPREAD_PX + t * PUFF_DRIFT_PX;
      const py = y - PUFF_FROM_PX - t * PUFF_RISE_PX;
      const alpha = Math.sin(t * Math.PI) * PUFF_ALPHA * strength;
      this.brush.puff(i, px, py, depth, PUFF_SCALE * (1 + t), alpha, PUFF_TINT);
    }
    for (let i = 0; i < GROUND_FIRE_EMBERS; i++) {
      const t = cycle(frame.renderTime / EMBER_RISE_TICKS + frac(id, i + EMBER_PHASE_DRAW));
      const spread = (frac(id, i + EMBER_SPREAD_DRAW) - 0.5) * EMBER_SPREAD_PX;
      const ex = x + spread + Math.sin(t * EMBER_SWAY_RATE + i) * EMBER_SWAY_PX;
      const alpha = Math.sin(t * Math.PI) * EMBER_ALPHA * strength;
      this.brush.ember(i, ex, y - t * EMBER_RISE_PX, EMBER_PX, alpha);
    }
  }

  /** The burst of a burning stone's landing, drawn in front of what it struck: a flash, the fireball,
   *  tongues of fire flung out along the ground, the spots they set alight, sparks and smoke. */
  private drawBurst(frame: BurningShotFrame, { hx, hy, tick, seed, over }: Burst): void {
    const age = frame.renderTime - tick;
    if (age < 0 || !inView(frame, hx, hy, GROUND_FIRE_REACH_PX)) return;
    const { brush } = this;
    const { x, groundY, lift } = nodePoint(frame, hx, hy);
    const y = groundY - lift;
    const front = screenDepth(x, groundY + BURST_FORWARD_ROWS * TILE_HALF_H, 'projectile');
    const depth = Math.max(this.frontOf(frame, over), front);
    const full = frame.detail.fireEmbers;
    brush.source('burst', seed);
    if (full) {
      for (let i = 0; i < BURST_SPLATTERS; i++) {
        burstSplatter(seed, i, age, this.splatter);
        const { x: dx, y: dy, scale, alpha } = this.splatter;
        brush.flame(seed + i * SPLATTER_SEED_STEP, x + dx, y + dy, depth, scale, alpha);
      }
      const t = clamp01((age - BURST_SMOKE_FROM_TICK) / (BURST_TICKS - BURST_SMOKE_FROM_TICK));
      const alpha = Math.sin(t * Math.PI) * BURST_SMOKE_ALPHA;
      for (let i = 0; i < BURST_SMOKE_PUFFS; i++) {
        const px = x + (frac(seed, i + SMOKE_SPREAD_DRAW) - 0.5) * PUFF_SPREAD_PX;
        const py = y - PUFF_FROM_PX - t * PUFF_RISE_PX * (1 + frac(seed, i + SMOKE_RISE_DRAW));
        brush.puff(i, px, py, depth, BURST_SMOKE_SCALE * (1 + t), alpha, BURST_SMOKE_TINT);
      }
    }
    const flash = burstFlash(age, this.burst);
    brush.puff(seed, x, y - FLASH_HEIGHT_PX, depth, flash.scale, flash.alpha, FIRE_CORE);
    const tongues = full ? BURST_TONGUES : BURST_TONGUES / 2;
    for (let i = 0; i < tongues; i++) {
      burstTongue(seed, i, age, this.tongue);
      const { x: dx, y: dy, scale, alpha, lean } = this.tongue;
      brush.flame(seed + i * TONGUE_SEED_STEP, x + dx, y + dy, depth, scale, alpha, 1, lean);
    }
    const ball = burstPose(age, this.burst);
    for (let i = 0; i < BURST_FLAMES; i++) {
      const off = i - (BURST_FLAMES - 1) / 2;
      const scale = ball.scale * (1 - Math.abs(off) * BURST_EDGE_SHRINK);
      const fx = x + off * BURST_SPREAD_PX * ball.scale;
      const flameSeed = seed + i * BURST_FLAME_SEED_STEP;
      brush.flame(flameSeed, fx, y + BURST_DROP_PX, depth, scale, ball.alpha, BURST_WIDEN);
    }
    brush.light('fire', seed, x, y);
    if (!full) return;
    for (let i = 0; i < BURST_SPARKS; i++) {
      burstSpark(seed, i, age, this.spark);
      const { x: dx, y: dy, alpha } = this.spark;
      brush.dot(x + dx, y + dy, SPARK_PX, alpha, i % 2 === 0 ? EMBER_BRIGHT : FIRE_CORE);
    }
  }

  /** The flame a burning arrow leaves where it came down: burning out on the ground it missed into, a
   *  short flash on what it struck. */
  private drawMark(frame: BurningShotFrame, mark: ArrowMark): void {
    const { hx, hy, ground } = mark;
    const age = frame.renderTime - mark.tick;
    if (age < 0 || !inView(frame, hx, hy)) return;
    const left = clamp01(1 - age / markLife(mark));
    const { x, groundY, lift } = nodePoint(frame, hx, hy);
    const y = groundY - lift - (ground ? 0 : STRIKE_HEIGHT_PX);
    const scale = ground
      ? ARROW_GROUND_FLAME_SCALE * (MARK_FLAME_LOW_SHARE + (1 - MARK_FLAME_LOW_SHARE) * left)
      : ARROW_FLASH_SCALE * (MARK_FLASH_GROWTH - left);
    const depth = screenDepth(x, groundY, 'projectile') + FLAME_DEPTH_EPS;
    this.brush.source('mark', mark.seed);
    this.brush.flame(mark.seed, x, y, depth, scale, Math.min(1, left * MARK_FADE_OUT));
  }

  /** The depth just in front of drawn body `ref`, so fire shows on the house or hull it struck instead of
   *  behind it; none for a body off screen or no body at all. */
  private frontOf(frame: BurningShotFrame, ref: number | undefined): number {
    const depth = ref === undefined ? undefined : frame.drawn.depthOf?.(ref);
    return depth === undefined ? Number.NEGATIVE_INFINITY : depth + FLAME_DEPTH_EPS;
  }
}

/** Drop from `landings` the ones that have shown for their whole life, in place. */
function retire<T extends Landing>(landings: T[], renderTime: number, lifeOf: (landing: T) => number): void {
  let kept = 0;
  for (const landing of landings) {
    if (renderTime - landing.tick < lifeOf(landing)) landings[kept++] = landing;
  }
  landings.length = kept;
}

function burstLife(): number {
  return BURST_TICKS;
}

function markLife(mark: ArrowMark): number {
  return mark.ground ? ARROW_GROUND_FLAME_TICKS : ARROW_HIT_FLASH_TICKS;
}

function nodeKey(hx: number, hy: number): number {
  return hy * NODE_ROW_STRIDE + hx;
}

interface NodePoint {
  readonly x: number;
  /** Where the node lies on flat ground, which its depth sorts by. */
  readonly groundY: number;
  /** How far the terrain lifts it, world px. */
  readonly lift: number;
}

function nodePoint(frame: BurningShotFrame, hx: number, hy: number): NodePoint {
  return {
    x: halfCellToScreenX(hx, hy),
    groundY: halfCellToScreenY(hy),
    lift: terrainLiftAtNode(frame.elevation, hx, hy),
  };
}

/** Whether node `(hx, hy)` is within `reach` of the cull box and the viewer sees it through the fog. */
function inView(frame: BurningShotFrame, hx: number, hy: number, reach?: number): boolean {
  if (!isVisible(frame.viewport, halfCellToScreenX(hx, hy), halfCellToScreenY(hy), reach)) return false;
  return frame.fogVisible === undefined || frame.fogVisible((hx - rowStagger(hy / 2)) / 2, hy / 2);
}

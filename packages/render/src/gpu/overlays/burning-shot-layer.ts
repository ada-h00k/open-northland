import { components, entityById, type SimEvent, type WorldSnapshot } from '@open-northland/sim';
import { type Container, Sprite, Texture } from 'pixi.js';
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
  flameFrame,
  frac,
  GROUND_FIRE_FLAMES,
  groundFireFlame,
  groundFireStrength,
} from '../../data/effects/index.js';
import type { LightSiteList } from '../../data/lighting/light-sites.js';
import { clamp01 } from '../../data/math.js';
import {
  halfCellToScreenX,
  halfCellToScreenY,
  isVisible,
  rowStagger,
  TILE_HALF_H,
  TILE_HALF_W,
  type Viewport,
} from '../../data/projection/index.js';
import {
  burningArrowsOf,
  groundFiresOf,
  type ShotPath,
  type SiegeShot,
  screenDepth,
  shotPath,
  shotPoseAt,
  siegeShotsOf,
} from '../../data/scene/index.js';
import { type ElevationField, terrainLiftAtNode } from '../../data/terrain/index.js';
import type { ViewDetail } from '../../data/view-detail.js';
import { type DamageEffectTextures, FIRE_FRAMES, FIRE_VARIANTS } from '../building-damage/effect-textures.js';
import type { DrawnGeometry, EntityBounds } from '../sprite-pool/index.js';
import { worldBatched } from '../world-batch/batcher.js';

/**
 * Everything a burning shot shows beyond the shot itself: the flame an arrow and a stone carry and the
 * embers behind them, the fireball a burning stone bursts into, the fire it leaves on the ground while the
 * sim's `GroundFire` burns, and the flame an arrow leaves where it lands. All of it Open Northland's own.
 *
 * Every sprite sits in the depth-sorted sprite layer at the ground point under it and draws through the
 * world batcher from the damage pass's one flame atlas, so a frame's fire costs no draw call of its own.
 * Sprites are handed out in draw order and kept, so a frame allocates only when it shows more than any
 * frame before it.
 */
export class BurningShotLayer {
  private readonly flames: SpriteRun;
  private readonly dots: SpriteRun;
  private readonly puffs: SpriteRun;
  private bursts: Burst[] = [];
  private marks: ArrowMark[] = [];
  private readonly trails = new Map<number, Trail>();
  private readonly stones = new Map<number, StoneTrack>();
  private readonly siegeLandings = new Set<number>();
  /** The house, wall or hull each burning stone of this batch struck, by projectile id. */
  private readonly struck = new Map<number, number>();
  /** Per landing node with a fire alight, the body that fire burns against. */
  private readonly fireOver = new Map<number, FireOver>();
  private lastSnapshot: WorldSnapshot | undefined;
  private generation = 0;
  /** What lit the ground in the last drawn frame, for the light pass of the next one. */
  private readonly lit: Lit[] = [];
  private litCount = 0;
  private readonly burst = { scale: 0, alpha: 0 };
  private readonly point = { x: 0, y: 0, alpha: 0 };
  private readonly pose = { x: 0, y: 0, lift: 0 };
  private readonly tongue = { x: 0, y: 0, scale: 0, alpha: 0, lean: 0 };
  private readonly splatter = { x: 0, y: 0, scale: 0, alpha: 0 };
  private readonly flame = { x: 0, y: 0, scale: 0 };

  constructor(
    spriteLayer: Container,
    /** The shared smoke and fire art, asked for only once something burns; without it nothing draws. */
    private readonly art: (() => DamageEffectTextures) | undefined,
  ) {
    this.flames = new SpriteRun(spriteLayer, 0.5, FLAME_ANCHOR_Y);
    this.dots = new SpriteRun(spriteLayer, 0.5, 0.5);
    this.puffs = new SpriteRun(spriteLayer, 0.5, 0.5);
  }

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
      this.marks.push({
        hx: ev.at.hx,
        hy: ev.at.hy,
        tick,
        seed: ev.projectile,
        over: undefined,
        ground: ev.kind === 'projectileMissed',
      });
    }
  }

  draw(frame: BurningShotFrame): void {
    this.flames.begin();
    this.dots.begin();
    this.puffs.begin();
    this.litCount = 0;
    this.retireSpent(frame.renderTime);
    this.syncTracks(frame);
    if (this.art !== undefined && this.live(frame.snapshot)) {
      const art = this.art();
      if (art.flames.length > 0) {
        this.drawArrows(frame, art);
        this.drawStones(frame, art);
        this.drawGroundFires(frame, art);
        this.drawBursts(frame, art);
        this.drawMarks(frame, art);
      }
    }
    this.flames.end();
    this.dots.end();
    this.puffs.end();
  }

  /** Hand the night's light pass what burned in the last drawn frame. */
  collectLights(out: LightSiteList): void {
    for (let i = 0; i < this.litCount; i++) {
      const light = this.lit[i];
      if (light !== undefined) out.push(light.arrow ? 'burningArrow' : 'fire', light.seed, light.x, light.y);
    }
  }

  destroy(): void {
    this.flames.destroy();
    this.dots.destroy();
    this.puffs.destroy();
    this.trails.clear();
    this.stones.clear();
  }

  private live(snapshot: WorldSnapshot): boolean {
    return (
      this.bursts.length > 0 ||
      this.marks.length > 0 ||
      this.stones.size > 0 ||
      burningArrowsOf(snapshot).length > 0 ||
      groundFiresOf(snapshot).length > 0
    );
  }

  private retireSpent(renderTime: number): void {
    if (this.bursts.some((b) => renderTime - b.tick >= BURST_TICKS)) {
      this.bursts = this.bursts.filter((b) => renderTime - b.tick < BURST_TICKS);
    }
    if (this.marks.some((m) => renderTime - m.tick >= markLife(m))) {
      this.marks = this.marks.filter((m) => renderTime - m.tick < markLife(m));
    }
  }

  /** Once per snapshot: start a track for each new burning shot and drop those of shots that landed. */
  private syncTracks(frame: BurningShotFrame): void {
    if (frame.snapshot === this.lastSnapshot) return;
    this.lastSnapshot = frame.snapshot;
    const generation = ++this.generation;
    for (const ref of burningArrowsOf(frame.snapshot)) {
      let trail = this.trails.get(ref);
      if (trail === undefined) {
        trail = {
          points: new Float32Array(TRAIL_POINTS * 2),
          count: 0,
          generation,
          placed: false,
          x: 0,
          y: 0,
          dirX: 0,
          dirY: 0,
        };
        aimTrail(trail, entityById(frame.snapshot, ref)?.components.Projectile);
        this.trails.set(ref, trail);
      }
      trail.generation = generation;
    }
    for (const shot of siegeShotsOf(frame.snapshot)) {
      if (!shot.burning) continue;
      let track = this.stones.get(shot.ref);
      if (track === undefined) {
        track = { shot, path: shotPath(shot, frame.elevation), generation };
        this.stones.set(shot.ref, track);
      }
      track.generation = generation;
    }
    for (const [ref, trail] of this.trails) if (trail.generation !== generation) this.trails.delete(ref);
    for (const [ref, track] of this.stones) if (track.generation !== generation) this.stones.delete(ref);
  }

  /** A flame on the head of each burning arrow the pool drew, and the embers it leaves along its last
   *  few steps. */
  private drawArrows(frame: BurningShotFrame, art: DamageEffectTextures): void {
    for (const ref of burningArrowsOf(frame.snapshot)) {
      const at = frame.drawn.anchorOf(ref);
      const trail = this.trails.get(ref);
      if (at === undefined || trail === undefined) continue;
      turnTrail(trail, at.x, at.y);
      const head = arrowHead(frame.drawn.boundsOf(ref), at, trail, this.point);
      const x = head.x;
      const y = head.y;
      const depth = (frame.drawn.depthOf?.(ref) ?? screenDepth(at.x, at.y, 'projectile')) + FLAME_DEPTH_EPS;
      // The flame streams back off the head, against the way the arrow flies.
      const lean = -trail.dirX * ARROW_FLAME_LEAN_RAD;
      this.placeFlame(art, ref, x, y + ARROW_FLAME_DROP_PX, ARROW_FLAME_SCALE, 1, depth, frame, 1, lean);
      this.placeDot(x, y, ARROW_CORE_PX, 1, FIRE_CORE, depth);
      this.light(true, ref, x, y);
      if (!frame.detail.fireEmbers) continue;
      growTrail(trail, x, y);
      for (let i = 0; i < trail.count; i++) {
        const fade = 1 - (i + 1) / (TRAIL_POINTS + 1);
        this.placeDot(
          trail.points[i * 2] ?? x,
          trail.points[i * 2 + 1] ?? y,
          TRAIL_DOT_MIN_PX + TRAIL_DOT_GROW_PX * fade,
          fade * EMBER_ALPHA,
          i % 2 === 0 ? EMBER_BRIGHT : EMBER_DARK,
          depth,
        );
      }
    }
  }

  /** A fire wrapped round each burning stone: a glow, the flames it sheds along its lob and the smoke
   *  they thin out into. */
  private drawStones(frame: BurningShotFrame, art: DamageEffectTextures): void {
    for (const { shot, path } of this.stones.values()) {
      if (frame.drawn.anchorOf(shot.ref) === undefined) continue;
      // The stone itself draws a tick behind the snapshot (`ShotLayer`); the fire keeps its pace.
      const flown = frame.renderTime - SNAPSHOT_LAG_TICKS - shot.launchTick;
      if (flown < 0 || flown > shot.flightTicks) continue;
      const tail = frame.detail.fireEmbers ? STONE_TAIL_FLAMES + STONE_TAIL_PUFFS : 0;
      for (let i = tail; i >= 0; i--) {
        // The smoke hangs over the flames the stone sheds, not behind the last of them.
        const behind =
          flown -
          (i > STONE_TAIL_FLAMES
            ? (i - STONE_TAIL_FLAMES) * STONE_PUFF_STEP_TICKS
            : i * STONE_TAIL_STEP_TICKS);
        if (behind < 0) continue;
        const pose = shotPoseAt(path, shot, behind, this.pose);
        const y = pose.y - pose.lift;
        const depth =
          screenDepth(pose.x, pose.y, 'projectile') + (i === 0 ? FLAME_DEPTH_EPS : -FLAME_DEPTH_EPS);
        if (i > STONE_TAIL_FLAMES) {
          const old = (i - STONE_TAIL_FLAMES) / (STONE_TAIL_PUFFS + 1);
          const size = STONE_PUFF_SCALE * (1 + old);
          const rise = STONE_PUFF_RISE_PX * old;
          this.placePuff(art, shot.ref + i, pose.x, y - rise, size, (1 - old) * PUFF_ALPHA, PUFF_TINT, depth);
          continue;
        }
        const share = 1 - i / (STONE_TAIL_FLAMES + 1);
        const scale = STONE_FLAME_SCALE * (i === 0 ? 1 : share * STONE_TAIL_SHARE);
        if (i === 0) this.placePuff(art, shot.ref, pose.x, y, STONE_GLOW_SCALE, GLOW_ALPHA, FIRE_GLOW, depth);
        this.placeFlame(art, shot.ref + i, pose.x, y + STONE_FLAME_DROP_PX, scale, share, depth, frame);
        if (i === 0) this.light(false, shot.ref, pose.x, y);
      }
    }
  }

  /** The fire on the ground while the sim's burns: a flame on the landing point and its six neighbours,
   *  smoke and embers rising off it. Past {@link MAX_FULL_FIRES} on screen a fire keeps its flames only. */
  private drawGroundFires(frame: BurningShotFrame, art: DamageEffectTextures): void {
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
      const x = halfCellToScreenX(hx, hy);
      const groundY = halfCellToScreenY(hy);
      if (!isVisible(frame.viewport, x, groundY, GROUND_FIRE_REACH_PX) || !seen(frame, hx, hy)) continue;
      const strength = groundFireStrength(frame.renderTime - litTick, outTick - frame.renderTime);
      if (strength <= 0) continue;
      const lift = terrainLiftAtNode(frame.elevation, hx, hy);
      const full = frame.detail.fireEmbers && shown < MAX_FULL_FIRES;
      shown++;
      const over = this.frontOf(frame, this.fireOver.get(nodeKey(hx, hy))?.over);
      const glow = Math.max(over, screenDepth(x, groundY - TILE_HALF_H, 'projectile'));
      this.placePuff(
        art,
        entity.id,
        x,
        groundY - lift,
        GROUND_GLOW_SCALE,
        GLOW_ALPHA * strength,
        FIRE_GLOW,
        glow,
      );
      for (let i = 0; i < GROUND_FIRE_FLAMES; i++) {
        groundFireFlame(entity.id, i, this.flame);
        const fx = x + this.flame.x;
        const fy = groundY + this.flame.y;
        const breathe = 1 + BREATHE_SHARE * Math.sin(frame.renderTime * BREATHE_RATE + i + entity.id);
        const grown = GROUND_FLAME_LOW_SHARE + (1 - GROUND_FLAME_LOW_SHARE) * strength;
        const scale = GROUND_FLAME_SCALE * this.flame.scale * grown * breathe;
        const depth = Math.max(over, screenDepth(fx, fy, 'projectile'));
        const alpha = Math.min(1, strength * GROUND_FLAME_FADE_IN);
        this.placeFlame(art, entity.id * GROUND_FIRE_FLAMES + i, fx, fy - lift, scale, alpha, depth, frame);
      }
      this.light(false, entity.id, x, groundY - lift);
      if (!full) continue;
      const depth = Math.max(over, screenDepth(x, groundY + TILE_HALF_H, 'projectile'));
      for (let i = 0; i < GROUND_FIRE_PUFFS; i++) {
        const t = cycle(frame.renderTime / PUFF_RISE_TICKS + frac(entity.id, i + 40));
        const px = x + (frac(entity.id, i + 50) - 0.5) * PUFF_SPREAD_PX + t * PUFF_DRIFT_PX;
        const py = groundY - lift - PUFF_FROM_PX - t * PUFF_RISE_PX;
        const alpha = Math.sin(t * Math.PI) * PUFF_ALPHA * strength;
        this.placePuff(art, i, px, py, PUFF_SCALE * (1 + t), alpha, PUFF_TINT, depth);
      }
      for (let i = 0; i < GROUND_FIRE_EMBERS; i++) {
        const t = cycle(frame.renderTime / EMBER_RISE_TICKS + frac(entity.id, i + 60));
        const ex =
          x +
          (frac(entity.id, i + 70) - 0.5) * EMBER_SPREAD_PX +
          Math.sin(t * EMBER_SWAY_RATE + i) * EMBER_SWAY_PX;
        const alpha = Math.sin(t * Math.PI) * EMBER_ALPHA * strength;
        const tint = i % 2 === 0 ? EMBER_BRIGHT : EMBER_DARK;
        this.placeDot(ex, groundY - lift - t * EMBER_RISE_PX, EMBER_PX, alpha, tint, depth);
      }
    }
  }

  /** The burst of a burning stone's landing, drawn in front of what it struck: a flash, the fireball,
   *  tongues of fire flung out along the ground, the spots they set alight, sparks and smoke. */
  private drawBursts(frame: BurningShotFrame, art: DamageEffectTextures): void {
    for (const b of this.bursts) {
      const age = frame.renderTime - b.tick;
      const x = halfCellToScreenX(b.hx, b.hy);
      const groundY = halfCellToScreenY(b.hy);
      if (age < 0 || !isVisible(frame.viewport, x, groundY, GROUND_FIRE_REACH_PX) || !seen(frame, b.hx, b.hy))
        continue;
      const y = groundY - terrainLiftAtNode(frame.elevation, b.hx, b.hy);
      const depth = Math.max(
        this.frontOf(frame, b.over),
        screenDepth(x, groundY + BURST_FORWARD_ROWS * TILE_HALF_H, 'projectile'),
      );
      const full = frame.detail.fireEmbers;
      if (full) {
        for (let i = 0; i < BURST_SPLATTERS; i++) {
          burstSplatter(b.seed, i, age, this.splatter);
          const { x: sx, y: sy, scale, alpha } = this.splatter;
          this.placeFlame(art, b.seed + i * 13, x + sx, y + sy, scale, alpha, depth, frame);
        }
        for (let i = 0; i < BURST_SMOKE_PUFFS; i++) {
          const t = clamp01((age - BURST_SMOKE_FROM_TICK) / (BURST_TICKS - BURST_SMOKE_FROM_TICK));
          const px = x + (frac(b.seed, i + 80) - 0.5) * PUFF_SPREAD_PX;
          const py = y - PUFF_FROM_PX - t * PUFF_RISE_PX * (1 + frac(b.seed, i + 90));
          const alpha = Math.sin(t * Math.PI) * BURST_SMOKE_ALPHA;
          this.placePuff(art, i, px, py, BURST_SMOKE_SCALE * (1 + t), alpha, BURST_SMOKE_TINT, depth);
        }
      }
      const flash = burstFlash(age, this.burst);
      this.placePuff(art, b.seed, x, y - FLASH_HEIGHT_PX, flash.scale, flash.alpha, FIRE_CORE, depth);
      const tongues = full ? BURST_TONGUES : BURST_TONGUES / 2;
      for (let i = 0; i < tongues; i++) {
        burstTongue(b.seed, i, age, this.tongue);
        const { x: tx, y: ty, scale, alpha, lean } = this.tongue;
        this.placeFlame(art, b.seed + i * 5, x + tx, y + ty, scale, alpha, depth, frame, 1, lean);
      }
      const pose = burstPose(age, this.burst);
      for (let i = 0; i < BURST_FLAMES; i++) {
        const off = i - (BURST_FLAMES - 1) / 2;
        const scale = pose.scale * (1 - Math.abs(off) * BURST_EDGE_SHRINK);
        const fx = x + off * BURST_SPREAD_PX * pose.scale;
        this.placeFlame(
          art,
          b.seed + i * 7,
          fx,
          y + BURST_DROP_PX,
          scale,
          pose.alpha,
          depth,
          frame,
          BURST_WIDEN,
        );
      }
      this.light(false, b.seed, x, y);
      if (!full) continue;
      for (let i = 0; i < BURST_SPARKS; i++) {
        burstSpark(b.seed, i, age, this.point);
        const tint = i % 2 === 0 ? EMBER_BRIGHT : FIRE_CORE;
        this.placeDot(x + this.point.x, y + this.point.y, SPARK_PX, this.point.alpha, tint, depth);
      }
    }
  }

  /** The flame a burning arrow leaves where it came down: burning out on the ground it missed into, a
   *  short flash on what it struck. */
  private drawMarks(frame: BurningShotFrame, art: DamageEffectTextures): void {
    for (const m of this.marks) {
      const age = frame.renderTime - m.tick;
      const x = halfCellToScreenX(m.hx, m.hy);
      const groundY = halfCellToScreenY(m.hy);
      if (age < 0 || !isVisible(frame.viewport, x, groundY) || !seen(frame, m.hx, m.hy)) continue;
      const left = clamp01(1 - age / markLife(m));
      const y = groundY - terrainLiftAtNode(frame.elevation, m.hx, m.hy) - (m.ground ? 0 : STRIKE_HEIGHT_PX);
      const scale = m.ground
        ? ARROW_GROUND_FLAME_SCALE * (MARK_FLAME_LOW_SHARE + (1 - MARK_FLAME_LOW_SHARE) * left)
        : ARROW_FLASH_SCALE * (MARK_FLASH_GROWTH - left);
      const depth = screenDepth(x, groundY, 'projectile') + FLAME_DEPTH_EPS;
      this.placeFlame(art, m.seed, x, y, scale, Math.min(1, left * MARK_FADE_OUT), depth, frame);
    }
  }

  /** The depth just in front of drawn body `ref`, so fire shows on the house or hull it struck instead of
   *  behind it; none for a body off screen or no body at all. */
  private frontOf(frame: BurningShotFrame, ref: number | undefined): number {
    const depth = ref === undefined ? undefined : frame.drawn.depthOf?.(ref);
    return depth === undefined ? Number.NEGATIVE_INFINITY : depth + FLAME_DEPTH_EPS;
  }

  private placeFlame(
    art: DamageEffectTextures,
    seed: number,
    x: number,
    y: number,
    scale: number,
    alpha: number,
    depth: number,
    frame: BurningShotFrame,
    widen = 1,
    lean = 0,
  ): void {
    if (alpha <= 0 || scale <= 0) return;
    const variant = Math.floor(frac(seed, 1) * FIRE_VARIANTS);
    const sprite = this.flames.next();
    sprite.texture =
      art.flames[variant * FIRE_FRAMES + flameFrame(seed, frame.renderTime, FIRE_FRAMES)] ?? Texture.EMPTY;
    sprite.position.set(x, y);
    sprite.scale.set((frac(seed, 2) < 0.5 ? -scale : scale) * widen, scale);
    sprite.rotation = lean;
    sprite.alpha = alpha * FLAME_ALPHA;
    sprite.zIndex = depth;
  }

  /** One soft round blot of the smoke art: smoke in a dark tint, a glow in a fiery one. */
  private placePuff(
    art: DamageEffectTextures,
    pick: number,
    x: number,
    y: number,
    scale: number,
    alpha: number,
    tint: number,
    depth: number,
  ): void {
    if (alpha <= 0 || scale <= 0 || art.smoke.length === 0) return;
    const puff = this.puffs.next();
    puff.texture = art.smoke[Math.abs(pick) % art.smoke.length] ?? Texture.EMPTY;
    puff.position.set(x, y);
    puff.scale.set(scale);
    puff.alpha = alpha;
    puff.tint = tint;
    puff.zIndex = depth;
  }

  private placeDot(x: number, y: number, size: number, alpha: number, tint: number, depth: number): void {
    if (alpha <= 0) return;
    const dot = this.dots.next();
    dot.texture = Texture.WHITE;
    dot.position.set(x, y);
    dot.scale.set(size / Texture.WHITE.width);
    dot.alpha = alpha;
    dot.tint = tint;
    dot.zIndex = depth;
  }

  private light(arrow: boolean, seed: number, x: number, y: number): void {
    if (this.litCount >= (arrow ? MAX_ARROW_LIGHTS : MAX_LIGHTS)) return;
    let light = this.lit[this.litCount];
    if (light === undefined) {
      light = { arrow, seed, x, y };
      this.lit.push(light);
    }
    light.arrow = arrow;
    light.seed = seed;
    light.x = x;
    light.y = y;
    this.litCount++;
  }
}

/** One frame's inputs: the snapshot, what the pool drew, the cull box, fog and the render clock. */
export interface BurningShotFrame {
  readonly snapshot: WorldSnapshot;
  readonly drawn: DrawnGeometry;
  readonly elevation: ElevationField;
  readonly viewport: Viewport;
  readonly detail: ViewDetail;
  readonly fogVisible?: ((tileX: number, tileY: number) => boolean) | undefined;
  /** Interpolated render clock, `tick + alpha`. */
  readonly renderTime: number;
}

interface Burst {
  readonly hx: number;
  readonly hy: number;
  readonly tick: number;
  readonly seed: number;
  /** The house, wall or hull the shot struck, which the fire draws in front of. */
  readonly over: number | undefined;
}

interface FireOver {
  readonly over: number;
  readonly tick: number;
}

interface ArrowMark extends Burst {
  /** It came down on bare ground, where it burns out; otherwise it flashes on what it struck. */
  readonly ground: boolean;
}

/** The last places a burning arrow was drawn at, newest first, a pair of world px each. */
interface Trail {
  readonly points: Float32Array;
  count: number;
  generation: number;
  /** Where the arrow was last drawn, and the unit way it flew to get there; no way before it moves. */
  placed: boolean;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
}

interface StoneTrack {
  readonly shot: SiegeShot;
  readonly path: ShotPath;
  generation: number;
}

interface Lit {
  arrow: boolean;
  seed: number;
  x: number;
  y: number;
}

/** Sprites of one kind handed out in draw order and kept: a frame takes the first `used`, and the ones
 *  the frame before took beyond that are hidden. */
class SpriteRun {
  private readonly sprites: Sprite[] = [];
  private used = 0;
  private shown = 0;

  constructor(
    private readonly parent: Container,
    private readonly anchorX: number,
    private readonly anchorY: number,
  ) {}

  begin(): void {
    this.used = 0;
  }

  next(): Sprite {
    let sprite = this.sprites[this.used];
    if (sprite === undefined) {
      sprite = worldBatched(new Sprite());
      sprite.anchor.set(this.anchorX, this.anchorY);
      this.parent.addChild(sprite);
      this.sprites.push(sprite);
    }
    this.used++;
    sprite.visible = true;
    sprite.tint = 0xffffff;
    sprite.rotation = 0;
    return sprite;
  }

  end(): void {
    for (let i = this.used; i < this.shown; i++) {
      const sprite = this.sprites[i];
      if (sprite !== undefined) sprite.visible = false;
    }
    this.shown = this.used;
  }

  destroy(): void {
    for (const sprite of this.sprites) sprite.destroy();
    this.sprites.length = 0;
  }
}

/** Point a new trail from its shot's origin to its aim on screen, so the flame sits on the head before
 *  the arrow has moved a step. */
function aimTrail(trail: Trail, projectile: unknown): void {
  const p = projectile as
    | { originX?: unknown; originY?: unknown; aimX?: unknown; aimY?: unknown }
    | undefined;
  if (
    typeof p?.originX !== 'number' ||
    typeof p.originY !== 'number' ||
    typeof p.aimX !== 'number' ||
    typeof p.aimY !== 'number'
  ) {
    return;
  }
  const dx = (p.aimX - p.originX) * TILE_HALF_W * 2;
  const dy = (p.aimY - p.originY) * TILE_HALF_H;
  const length = Math.hypot(dx, dy);
  if (length === 0) return;
  trail.dirX = dx / length;
  trail.dirY = dy / length;
}

/** Note where the arrow is now and, once it has moved from where it was first drawn, the way it flies. */
function turnTrail(trail: Trail, x: number, y: number): void {
  if (!trail.placed) {
    trail.placed = true;
    trail.x = x;
    trail.y = y;
    return;
  }
  const dx = x - trail.x;
  const dy = y - trail.y;
  const moved = Math.hypot(dx, dy);
  if (moved < ARROW_TURN_STEP_PX) return;
  trail.dirX = dx / moved;
  trail.dirY = dy / moved;
  trail.x = x;
  trail.y = y;
}

/** Where a flying arrow's head is: the corner of its drawn box that leads the way it flies, so a long
 *  arrow burns at its tip as a short one does; a fixed reach from its anchor while the box is unknown.
 *  Written into `out`. */
function arrowHead(
  bounds: EntityBounds | undefined,
  at: { readonly x: number; readonly y: number },
  trail: Trail,
  out: { x: number; y: number },
): { x: number; y: number } {
  if (bounds === undefined || (trail.dirX === 0 && trail.dirY === 0)) {
    out.x = at.x + trail.dirX * ARROW_HEAD_PX;
    out.y = at.y + trail.dirY * ARROW_HEAD_PX;
    return out;
  }
  const midX = (bounds.minX + bounds.maxX) / 2;
  const midY = (bounds.minY + bounds.maxY) / 2;
  const reachX = Math.max(0, (bounds.maxX - bounds.minX) / 2 - ARROW_HEAD_INSET_PX);
  const reachY = Math.max(0, (bounds.maxY - bounds.minY) / 2 - ARROW_HEAD_INSET_PX);
  out.x = midX + Math.sign(trail.dirX) * reachX;
  out.y = midY + Math.sign(trail.dirY) * reachY;
  return out;
}

/** Push `(x, y)` onto the front of `trail` once the arrow has moved a step from its newest point. */
function growTrail(trail: Trail, x: number, y: number): void {
  const { points } = trail;
  if (trail.count > 0 && Math.hypot(x - (points[0] ?? x), y - (points[1] ?? y)) < TRAIL_STEP_PX) return;
  points.copyWithin(2, 0, (TRAIL_POINTS - 1) * 2);
  points[0] = x;
  points[1] = y;
  trail.count = Math.min(TRAIL_POINTS, trail.count + 1);
}

/** One number per half-cell node; no map is this many nodes wide. */
function nodeKey(hx: number, hy: number): number {
  return hy * NODE_ROW_STRIDE + hx;
}

function markLife(mark: ArrowMark): number {
  return mark.ground ? ARROW_GROUND_FLAME_TICKS : ARROW_HIT_FLASH_TICKS;
}

/** Whether the viewer sees node `(hx, hy)` through the fog. */
function seen(frame: BurningShotFrame, hx: number, hy: number): boolean {
  return frame.fogVisible === undefined || frame.fogVisible((hx - rowStagger(hy / 2)) / 2, hy / 2);
}

/** The fractional part of `t`, for a loop that runs 0..1 over and over. */
function cycle(t: number): number {
  return t - Math.floor(t);
}

const NODE_ROW_STRIDE = 1 << 16;
/** How long a landing node remembers the body its fire burns against: past any ground fire's life. */
const FIRE_OVER_MARGIN_TICKS = 120;
const FIRE_OVER_TICKS = components.GROUND_FIRE_TICKS + FIRE_OVER_MARGIN_TICKS;
/** Where the flame art's foot sits in its tile, as the damage pass anchors it. */
const FLAME_ANCHOR_Y = 0.91;
const FLAME_ALPHA = 0.95;
/** A flame draws in front of the shot that carries it at the same ground point. */
const FLAME_DEPTH_EPS = 0.01;
/** The pool's one-tick draw lag behind the snapshot, which a stone keeps. */
const SNAPSHOT_LAG_TICKS = 1;
/** Flame sizes against the 64 px flame tile: an arrow's is about a hand high, a stone's wraps it. */
const ARROW_FLAME_SCALE = 0.4;
/** From the middle of an arrow whose drawn box is unknown to its head, how far inside its box's leading
 *  corner the head sits, world px, and the step that tells which way it flies. */
const ARROW_HEAD_PX = 10;
const ARROW_HEAD_INSET_PX = 1.5;
const ARROW_TURN_STEP_PX = 1.5;
/** How far an arrow's flame leans back at full sideways flight, radians. */
const ARROW_FLAME_LEAN_RAD = 0.7;
/** The white-hot point at the foot of an arrow's flame, world px. */
const ARROW_CORE_PX = 2.5;
const FIRE_CORE = 0xfff2b0;
const FIRE_GLOW = 0xff8a2a;
const GLOW_ALPHA = 0.4;
/** Glow sizes against the 64 px smoke tile. */
const STONE_GLOW_SCALE = 0.75;
const GROUND_GLOW_SCALE = 2.2;
const STONE_TAIL_PUFFS = 4;
const STONE_PUFF_SCALE = 0.4;
/** Ticks of flight between a stone's smoke puffs, the first one a step behind the stone, and how far
 *  the oldest has risen off the lob, world px. */
const STONE_PUFF_STEP_TICKS = 0.8;
const STONE_PUFF_RISE_PX = 10;
/** A ground flame's height when its fire is lowest, against full, and how it breathes. */
const GROUND_FLAME_LOW_SHARE = 0.45;
const BREATHE_SHARE = 0.1;
const BREATHE_RATE = 0.5;
/** Smoke off a fire: where a puff starts above the ground, how far it rises, drifts and spreads, world px. */
const PUFF_FROM_PX = 30;
const PUFF_RISE_PX = 70;
const PUFF_DRIFT_PX = 14;
const PUFF_SPREAD_PX = 50;
const PUFF_SCALE = 0.45;
const EMBER_PX = 1.5;
const EMBER_RISE_PX = 60;
const EMBER_SPREAD_PX = 70;
const EMBER_SWAY_PX = 4;
const EMBER_SWAY_RATE = 9;
const SPARK_PX = 2.5;
/** A burst's flash sits this high over the landing point; its smoke starts once the fireball thins. */
const FLASH_HEIGHT_PX = 14;
const BURST_DROP_PX = 6;
const BURST_SMOKE_PUFFS = 4;
const BURST_SMOKE_FROM_TICK = 5;
const BURST_SMOKE_ALPHA = 0.4;
const BURST_SMOKE_SCALE = 0.7;
const BURST_SMOKE_TINT = 0x3a342e;
/** An arrow ember, from the oldest of its trail to the newest. */
const TRAIL_DOT_MIN_PX = 1.5;
const TRAIL_DOT_GROW_PX = 1.5;
const ARROW_FLAME_DROP_PX = 3;
const STONE_FLAME_SCALE = 1.1;
const STONE_FLAME_DROP_PX = 10;
const GROUND_FLAME_SCALE = 1.3;
/** A ground flame's opacity is its strength times this, so a young fire reads as fire, not haze. */
const GROUND_FLAME_FADE_IN = 3;
const ARROW_GROUND_FLAME_SCALE = 0.4;
const ARROW_FLASH_SCALE = 0.4;
/** An arrow's landing mark: a ground flame shrinks to this share as it dies, a flash on a struck body
 *  swells from this many times its size less one, and either is opaque until this reciprocal of its life. */
const MARK_FLAME_LOW_SHARE = 0.5;
const MARK_FLASH_GROWTH = 1.4;
const MARK_FADE_OUT = 2;
/** A struck body takes the flash at its torso, where the arrow comes down. */
const STRIKE_HEIGHT_PX = 16;
/** Embers an arrow leaves behind it, one per this many world px flown. */
const TRAIL_POINTS = 5;
const TRAIL_STEP_PX = 7;
const EMBER_ALPHA = 0.85;
const EMBER_BRIGHT = 0xffc65a;
const EMBER_DARK = 0xe0662a;
/** Flames a stone sheds behind it, each this many ticks of flight apart. */
const STONE_TAIL_FLAMES = 6;
const STONE_TAIL_STEP_TICKS = 0.6;
/** The tail's first flame against the one on the stone; the rest shrink to nothing behind it. */
const STONE_TAIL_SHARE = 0.65;
/** The flames a fireball is made of, fanned this far apart per unit of its scale. */
const BURST_FLAMES = 5;
const BURST_SPREAD_PX = 11;
/** A fireball's flames are this much wider than tall, and each one out from the middle this much smaller. */
const BURST_WIDEN = 1.5;
const BURST_EDGE_SHRINK = 0.2;
/** How many map rows in front of its landing point a fireball sorts, as the landing smoke does. */
const BURST_FORWARD_ROWS = 3;
/** A ground fire reaches this far from its landing point, world px: the cull keeps one whose middle is
 *  just off screen. */
const GROUND_FIRE_REACH_PX = 120;
const GROUND_FIRE_PUFFS = 3;
const GROUND_FIRE_EMBERS = 5;
const PUFF_RISE_TICKS = 30;
const EMBER_RISE_TICKS = 18;
const PUFF_ALPHA = 0.5;
const PUFF_TINT = 0x6a6058;
/** Ground fires that draw smoke and embers in one frame, arrow landings remembered, and lights handed to
 *  the night pass: bounds on what a siege or a volley can cost. */
const MAX_FULL_FIRES = 12;
const MAX_ARROW_MARKS = 64;
const MAX_LIGHTS = 40;
/** Arrows are drawn first and stop here, so the fires and fireballs after them keep a share. */
const MAX_ARROW_LIGHTS = 28;

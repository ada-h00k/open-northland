import { entityById, type WorldSnapshot } from '@open-northland/sim';
import {
  burningArrowsOf,
  type ShotPath,
  type SiegeShot,
  screenDepth,
  shotPath,
  shotPoseAt,
  siegeShotsOf,
  ticksFlownAsDrawn,
} from '../../../data/scene/index.js';
import {
  type ArrowTrail,
  arrowHead,
  growTrail,
  newArrowTrail,
  TRAIL_POINTS,
  turnTrail,
} from './arrow-trail.js';
import {
  EMBER_ALPHA,
  FIRE_CORE,
  FIRE_GLOW,
  type FireBrush,
  FLAME_DEPTH_EPS,
  GLOW_ALPHA,
  PUFF_ALPHA,
  PUFF_TINT,
} from './fire-brush.js';
import type { BurningShotFrame } from './frame.js';

/** Flame sizes against the 64 px flame tile: an arrow's is about a hand high, a stone's wraps it. */
const ARROW_FLAME_SCALE = 0.4;
const ARROW_FLAME_DROP_PX = 3;
/** How far an arrow's flame leans back at full sideways flight, radians. */
const ARROW_FLAME_LEAN_RAD = 0.7;
/** The white-hot point at the foot of an arrow's flame, world px. */
const ARROW_CORE_PX = 2.5;
/** An arrow ember, from the oldest of its trail to the newest. */
const TRAIL_DOT_MIN_PX = 1.5;
const TRAIL_DOT_GROW_PX = 1.5;

const STONE_FLAME_SCALE = 1.1;
const STONE_FLAME_DROP_PX = 10;
/** Against the 64 px smoke tile. */
const STONE_GLOW_SCALE = 0.75;
/** Flames a stone sheds behind it, each this many ticks of flight apart. */
const STONE_TAIL_FLAMES = 6;
const STONE_TAIL_STEP_TICKS = 0.6;
/** The tail's first flame against the one on the stone; the rest shrink to nothing behind it. */
const STONE_TAIL_SHARE = 0.65;
const STONE_TAIL_PUFFS = 4;
const STONE_PUFF_SCALE = 0.4;
/** Ticks of flight between a stone's smoke puffs, the first one a step behind the stone, so the smoke
 *  hangs over the flames it sheds, and how far the oldest has risen off the lob, world px. */
const STONE_PUFF_STEP_TICKS = 0.8;
const STONE_PUFF_RISE_PX = 10;

interface StoneTrack {
  readonly shot: SiegeShot;
  readonly path: ShotPath;
}

/** The fire burning shots carry through the air: the flame on an arrow's head and the embers behind it,
 *  and the fire wrapped round a stone. */
export class FlyingFire {
  private readonly trails = new Map<number, ArrowTrail>();
  private readonly stones = new Map<number, StoneTrack>();
  private readonly inFlight = new Set<number>();
  private lastSnapshot: WorldSnapshot | undefined;
  private readonly head = { x: 0, y: 0 };
  private readonly pose = { x: 0, y: 0, lift: 0 };

  constructor(private readonly brush: FireBrush) {}

  /** Once per snapshot: start a track for each new burning shot and drop those of shots that landed. */
  sync(frame: BurningShotFrame): void {
    if (frame.snapshot === this.lastSnapshot) return;
    this.lastSnapshot = frame.snapshot;
    this.inFlight.clear();
    for (const ref of burningArrowsOf(frame.snapshot)) {
      this.inFlight.add(ref);
      if (this.trails.has(ref)) continue;
      const arrow = entityById(frame.snapshot, ref);
      if (arrow !== undefined) this.trails.set(ref, newArrowTrail(arrow.components));
    }
    for (const shot of siegeShotsOf(frame.snapshot)) {
      if (!shot.burning) continue;
      this.inFlight.add(shot.ref);
      if (!this.stones.has(shot.ref)) {
        this.stones.set(shot.ref, { shot, path: shotPath(shot, frame.elevation) });
      }
    }
    for (const ref of this.trails.keys()) if (!this.inFlight.has(ref)) this.trails.delete(ref);
    for (const ref of this.stones.keys()) if (!this.inFlight.has(ref)) this.stones.delete(ref);
  }

  /** Whether the synced snapshot has a burning shot in the air. */
  burns(): boolean {
    return this.inFlight.size > 0;
  }

  draw(frame: BurningShotFrame): void {
    for (const ref of burningArrowsOf(frame.snapshot)) {
      const trail = this.trails.get(ref);
      if (trail !== undefined) this.drawArrow(frame, ref, trail);
    }
    for (const track of this.stones.values()) this.drawStone(frame, track);
  }

  destroy(): void {
    this.trails.clear();
    this.stones.clear();
  }

  /** A flame on the head of a burning arrow the pool drew, and the embers it leaves along its last few
   *  steps. */
  private drawArrow(frame: BurningShotFrame, ref: number, trail: ArrowTrail): void {
    const at = frame.drawn.anchorOf(ref);
    if (at === undefined) return;
    turnTrail(trail, at.x, at.y);
    arrowHead(frame.drawn.boundsOf(ref), at, trail, this.head);
    const { x, y } = this.head;
    const depth = (frame.drawn.depthOf?.(ref) ?? screenDepth(at.x, at.y, 'projectile')) + FLAME_DEPTH_EPS;
    // The flame streams back off the head, against the way the arrow flies.
    const lean = -trail.dirX * ARROW_FLAME_LEAN_RAD;
    this.brush.source('arrow', ref);
    this.brush.flame(ref, x, y + ARROW_FLAME_DROP_PX, depth, ARROW_FLAME_SCALE, 1, 1, lean);
    this.brush.dot(x, y, ARROW_CORE_PX, 1, FIRE_CORE);
    this.brush.light('burningArrow', ref, x, y);
    if (!frame.detail.fireEmbers) return;
    growTrail(trail, x, y);
    for (let i = 0; i < trail.count; i++) {
      const fade = 1 - (i + 1) / (TRAIL_POINTS + 1);
      const size = TRAIL_DOT_MIN_PX + TRAIL_DOT_GROW_PX * fade;
      const ex = trail.points[i * 2] ?? x;
      const ey = trail.points[i * 2 + 1] ?? y;
      this.brush.ember(i, ex, ey, size, fade * EMBER_ALPHA);
    }
  }

  /** A fire wrapped round a burning stone: a glow, the flames it sheds along its lob and the smoke they
   *  thin out into, the oldest first. */
  private drawStone(frame: BurningShotFrame, { shot, path }: StoneTrack): void {
    if (frame.drawn.anchorOf(shot.ref) === undefined) return;
    const flown = ticksFlownAsDrawn(shot, frame.renderTime);
    if (flown < 0 || flown > shot.flightTicks) return;
    this.brush.source('stone', shot.ref);
    if (frame.detail.fireEmbers) this.drawStoneTail(shot, path, flown);
    const pose = shotPoseAt(path, shot, flown, this.pose);
    const y = pose.y - pose.lift;
    const depth = screenDepth(pose.x, pose.y, 'projectile') + FLAME_DEPTH_EPS;
    this.brush.puff(shot.ref, pose.x, y, depth, STONE_GLOW_SCALE, GLOW_ALPHA, FIRE_GLOW);
    this.brush.flame(shot.ref, pose.x, y + STONE_FLAME_DROP_PX, depth, STONE_FLAME_SCALE, 1);
    this.brush.light('fire', shot.ref, pose.x, y);
  }

  private drawStoneTail(shot: SiegeShot, path: ShotPath, flown: number): void {
    for (let i = STONE_TAIL_PUFFS; i > 0; i--) {
      const at = flown - i * STONE_PUFF_STEP_TICKS;
      if (at < 0) continue;
      const pose = shotPoseAt(path, shot, at, this.pose);
      const depth = screenDepth(pose.x, pose.y, 'projectile') - FLAME_DEPTH_EPS;
      const old = i / (STONE_TAIL_PUFFS + 1);
      const y = pose.y - pose.lift - STONE_PUFF_RISE_PX * old;
      const size = STONE_PUFF_SCALE * (1 + old);
      const pick = shot.ref + STONE_TAIL_FLAMES + i;
      this.brush.puff(pick, pose.x, y, depth, size, (1 - old) * PUFF_ALPHA, PUFF_TINT);
    }
    for (let i = STONE_TAIL_FLAMES; i > 0; i--) {
      const at = flown - i * STONE_TAIL_STEP_TICKS;
      if (at < 0) continue;
      const pose = shotPoseAt(path, shot, at, this.pose);
      const depth = screenDepth(pose.x, pose.y, 'projectile') - FLAME_DEPTH_EPS;
      const y = pose.y - pose.lift + STONE_FLAME_DROP_PX;
      const share = 1 - i / (STONE_TAIL_FLAMES + 1);
      const scale = STONE_FLAME_SCALE * (share * STONE_TAIL_SHARE);
      this.brush.flame(shot.ref + i, pose.x, y, depth, scale, share);
    }
  }
}

import { type SimEvent, type StuckArrow, TICKS_PER_SECOND } from '@open-northland/sim';
import { clamp01, lerp } from '../math.js';
import { halfCellToScreenX, halfCellToScreenY, ONE } from '../projection/index.js';
import { SHOT_STRIKE_HEIGHT_PX } from '../scene/projectiles/arc.js';
import type { ShotShape } from '../scene/projectiles/launch.js';
import { type StuckArrowLook, stuckArrowLook } from '../scene/projectiles/stuck.js';
import { WATER_PLANE_SQUASH } from './wake.js';

/**
 * An arrow a shield blocked glances off its target: it flips away to one side of its flight, spins half a
 * turn while it hops and drops to the ground, lies there a moment and fades. One an agile body dodged goes
 * into the ground at its feet, stands there and fades. Open Northland's presentation, timed in sim ticks so
 * it holds still in a pause and keeps the game's speed; extents in world px at zoom 1, tuned by eye.
 */

/** The glance from the strike to the ground, in sim ticks (about 0.4 s). */
export const GLANCE_TICKS = 5;
/** How long it lies on the ground before it fades, and the fade (about 0.6 and 0.4 s). */
const LIE_TICKS = 7;
const FADE_TICKS = 5;
/** How long a dodged arrow drops into the ground (about 0.15 s), and how long it stands there before it
 *  fades (about 5 s). Authored. */
const DROP_TICKS = 2;
const STUCK_SECONDS = 5;
const STUCK_TICKS = STUCK_SECONDS * TICKS_PER_SECOND;
/** How far over the ground the glance flies sideways and back toward the shooter. */
const SIDE_REACH_PX = 20;
const BACK_REACH_PX = 5;
/** How high over the straight drop from the strike the glance hops. */
const HOP_PX = 14;
/** The turn the arrow makes on its way down: half a turn. */
const SPIN_RAD = Math.PI;
/** At most this many such arrows show at once over the whole map; a new one retires the oldest. Room for the
 *  volleys of a large battle, where each death leaves the arrows still on their way in the ground. */
export const MAX_DEFLECTIONS = 256;
/** How long a launch's origin is kept for its arrow's heading, and how many are kept. */
const LAUNCH_MEMORY_SECONDS = 30;
const LAUNCH_MEMORY_TICKS = LAUNCH_MEMORY_SECONDS * TICKS_PER_SECOND;
const MAX_LAUNCHES = 512;

export type DeflectionSide = 1 | -1;

export interface Deflection {
  readonly projectile: number;
  readonly munitionType: number;
  /** The half-cell node the arrow struck or came down at. */
  readonly hx: number;
  readonly hy: number;
  /** The screen angle the arrow flew in at (radians, y down, 0 = screen-east). */
  readonly heading: number;
  /** Which side of its flight it glances to: +1 turns clockwise on screen, -1 counter-clockwise. */
  readonly side: DeflectionSide;
  readonly shape: ShotShape | undefined;
  readonly spawnTick: number;
  /** The point a dodged arrow was aimed at, in tile units, and how it stands there; absent for a blocked
   *  arrow, which glances off. */
  readonly stuck?: StuckArrowLook & { readonly x: number; readonly y: number };
}

/** A blocked arrow at one moment, written in place. */
export interface DeflectionPose {
  /** Screen offset of the point under the arrow from the strike node's ground point. */
  dx: number;
  dy: number;
  /** Height of the arrow's middle over that ground point. */
  lift: number;
  /** The turn from its incoming heading, radians, clockwise on screen. */
  spin: number;
  alpha: number;
}

/** The side a projectile glances to, stable per id so a replay shows the same glance. */
function deflectionSide(projectile: number): DeflectionSide {
  return (projectile & 1) === 0 ? 1 : -1;
}

/** Ticks `d` keeps still on show before it fades. */
function settledTicks(d: Pick<Deflection, 'stuck'>): number {
  return d.stuck === undefined ? GLANCE_TICKS + LIE_TICKS : STUCK_TICKS;
}

/** The whole life of `d` on screen, in sim ticks. */
export function deflectionTicks(d: Pick<Deflection, 'stuck'>): number {
  return settledTicks(d) + FADE_TICKS;
}

/** Arrow `d` at `age` sim ticks after its block or landing, written to `out`. */
export function deflectionPose(d: Deflection, age: number, out: DeflectionPose): void {
  out.alpha = clamp01(1 - (age - settledTicks(d)) / FADE_TICKS);
  if (d.stuck !== undefined) {
    const down = clamp01(age / DROP_TICKS);
    out.dx = d.stuck.dx * down;
    out.dy = d.stuck.dy * down;
    out.lift = lerp(SHOT_STRIKE_HEIGHT_PX, d.stuck.lift, down);
    out.spin = d.stuck.arriving * (1 - down);
    return;
  }
  const t = clamp01(age / GLANCE_TICKS);
  const eased = 1 - (1 - t) * (1 - t);
  // Work on the ground plane, where "sideways" is square to the flight, then squash back to the screen.
  const gx = Math.cos(d.heading);
  const gy = Math.sin(d.heading) / WATER_PLANE_SQUASH;
  const norm = Math.hypot(gx, gy) || 1;
  const ux = gx / norm;
  const uy = gy / norm;
  const groundX = (-uy * d.side * SIDE_REACH_PX - ux * BACK_REACH_PX) * eased;
  const groundY = (ux * d.side * SIDE_REACH_PX - uy * BACK_REACH_PX) * eased;
  out.dx = groundX;
  out.dy = groundY * WATER_PLANE_SQUASH;
  out.lift = SHOT_STRIKE_HEIGHT_PX * (1 - t) + 4 * HOP_PX * t * (1 - t);
  out.spin = d.side * SPIN_RAD * eased;
}

/** The missile a shooter looses, by shooter id and munition; undefined draws the authored frame. */
export type DeflectionShapeOf = (shooter: number, munition: number) => ShotShape | undefined;

/**
 * The blocked and dodged arrows on show, oldest first, and the launch origins the blocked ones' headings are
 * read from. Its work follows the shots: one entry per launch until it lands, one per arrow until it fades.
 */
export class Deflections {
  private readonly launches = new Map<
    number,
    { readonly hx: number; readonly hy: number; readonly tick: number }
  >();
  private live: Deflection[] = [];
  /** Bumped whenever an arrow leaves the list, so a consumer retires its nodes only then. */
  revision = 0;

  get values(): readonly Deflection[] {
    return this.live;
  }

  ingest(events: readonly SimEvent[], tick: number, shapeOf?: DeflectionShapeOf): void {
    for (const [id, launch] of this.launches) {
      if (tick - launch.tick <= LAUNCH_MEMORY_TICKS) break;
      this.launches.delete(id);
    }
    for (const event of events) {
      if (event.kind === 'projectileLaunched') {
        this.launches.set(event.projectile, { ...event.at, tick });
        if (this.launches.size > MAX_LAUNCHES) {
          const oldest = this.launches.keys().next().value;
          if (oldest !== undefined) this.launches.delete(oldest);
        }
      } else if (event.kind === 'projectileMissed') {
        this.launches.delete(event.projectile);
        if (event.stuck !== undefined) this.stick(event, event.stuck, tick, shapeOf);
      } else if (event.kind === 'projectileHit') {
        this.launches.delete(event.projectile);
      } else if (event.kind === 'arrowBlocked') {
        this.block(event, tick, shapeOf);
      }
    }
  }

  /** Drop the arrows faded out by `renderTime`. */
  expire(renderTime: number): void {
    const shown = (d: Deflection): boolean => renderTime - d.spawnTick < deflectionTicks(d);
    if (this.live.every(shown)) return;
    this.live = this.live.filter(shown);
    this.revision++;
  }

  clear(): void {
    this.launches.clear();
    this.live = [];
    this.revision++;
  }

  private block(
    event: Extract<SimEvent, { kind: 'arrowBlocked' }>,
    tick: number,
    shapeOf: DeflectionShapeOf | undefined,
  ): void {
    const { hx, hy } = event.at;
    const from = this.launches.get(event.projectile);
    this.launches.delete(event.projectile);
    const heading =
      from === undefined
        ? 0
        : Math.atan2(
            halfCellToScreenY(hy) - halfCellToScreenY(from.hy),
            halfCellToScreenX(hx, hy) - halfCellToScreenX(from.hx, from.hy),
          );
    this.show({
      projectile: event.projectile,
      munitionType: event.munitionType,
      hx,
      hy,
      heading,
      side: deflectionSide(event.projectile),
      shape: shapeOf?.(event.shooter, event.munitionType),
      spawnTick: tick,
    });
  }

  private stick(
    event: Extract<SimEvent, { kind: 'projectileMissed' }>,
    stuck: StuckArrow,
    tick: number,
    shapeOf: DeflectionShapeOf | undefined,
  ): void {
    const at = { x: stuck.at.x / ONE, y: stuck.at.y / ONE };
    const from = { x: stuck.from.x / ONE, y: stuck.from.y / ONE };
    const look = stuckArrowLook(event.projectile, from, at);
    this.show({
      projectile: event.projectile,
      munitionType: event.munitionType,
      hx: event.at.hx,
      hy: event.at.hy,
      heading: look.heading,
      side: deflectionSide(event.projectile),
      shape: shapeOf?.(event.shooter, event.munitionType),
      spawnTick: tick,
      stuck: { ...at, ...look },
    });
  }

  private show(arrow: Deflection): void {
    if (this.live.length >= MAX_DEFLECTIONS) {
      this.live.shift();
      this.revision++;
    }
    this.live.push(arrow);
  }
}

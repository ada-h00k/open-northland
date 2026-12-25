import type { EntitySnapshot, WorldSnapshot } from '@open-northland/sim';
import { clamp01, lerp } from '../../math.js';
import { ONE, tileToScreen } from '../../projection/index.js';
import { readNumField } from '../../snapshot/index.js';
import { type ElevationField, elevationLiftPerUnit, terrainLiftAt } from '../../terrain/index.js';
import { riddenVehicleFacing } from '../snapshot-readers/index.js';
import { shotFlightTicks } from '../snapshot-readers/projectile-readers.js';

/**
 * A siege shot's drawn flight. The stone covers its release chord in equal steps, reaching the aim the
 * tick before its land tick; the render draws that chord at the frame's own time, from the catapult's
 * spoon ({@link SPOON_OFFSETS}) to the ground at the landing point, and lifts it by a parabola.
 *
 * Original behavior: the lift rises `terrain at the start + 0.1 of the full height scale` above the
 * chord at mid-flight, raised wherever the path would dip under the ground, so on low ground a stone
 * barely lobs. Open Northland keeps that height as a floor and lobs a longer shot higher
 * ({@link LOB_FRACTION}), which reads the range at a glance.
 */

/** A siege projectile as the snapshot carries it: its id, munition and release chord in tile units. */
export interface SiegeShot {
  readonly ref: number;
  readonly munitionType: number;
  readonly launchTick: number;
  readonly flightTicks: number;
  readonly origin: { readonly x: number; readonly y: number };
  readonly aim: { readonly x: number; readonly y: number };
  /** The render facing of the catapult that loosed it, null once its commander is gone. */
  readonly facing: number | null;
  /** The stone flies alight (`Projectile.burning`). */
  readonly burning: boolean;
}

/** The drawn path of one shot, resolved once: the chord's ends on the ground plane, their heights, and
 *  the lob's peak above the chord, all in screen px. */
export interface ShotPath {
  readonly from: { readonly x: number; readonly y: number };
  readonly to: { readonly x: number; readonly y: number };
  readonly fromLift: number;
  readonly toLift: number;
  readonly peak: number;
}

/** Where a shot is at a fraction flown: the chord point (pre-lift screen px) and its height. */
export interface ShotPose {
  readonly x: number;
  readonly y: number;
  readonly lift: number;
}

/** Where the stone lies in the spoon as the arm throws it, per render facing `0 SW, 1 W, 2 NW, 3 NE, 4 E,
 *  5 SE, 6 S, 7 N`: ground-plane px off the catapult's draw anchor. Measured on the second frame of the
 *  catapults' attack clips, within a few px; those draw S as SE and N as NW. */
const SPOON_OFFSETS: readonly { readonly x: number; readonly y: number }[] = [
  { x: -12, y: 7 },
  { x: -22, y: 0 },
  { x: -11, y: -7 },
  { x: 3, y: -7 },
  { x: 14, y: 0 },
  { x: 4, y: 7 },
  { x: 4, y: 7 },
  { x: -11, y: -7 },
];
/** The middle of {@link SPOON_OFFSETS}, for a shot whose catapult is unknown. */
const SPOON_MIDDLE = { x: -4, y: 0 };
/** The spoon's height over the draw anchor in that frame, px. */
const SPOON_HEIGHT_PX = 46;

/** The original's lob floor: a tenth of its 250-step height scale, in elevation units. */
const APEX_CLEARANCE_UNITS = 25;
/** The lob's peak as a fraction of the chord's screen length, clamped to {@link LOB_MIN_PX}..
 *  {@link LOB_MAX_PX}: a 16-point shot east-west peaks near 136 px. */
const LOB_FRACTION = 0.25;
const LOB_MIN_PX = 40;
const LOB_MAX_PX = 150;
/** How many points along the chord the ground-clearance pass samples (the original samples every 5
 *  ticks, 8 or 9 points on a full-range shot). */
const CLEARANCE_SAMPLES = 8;

/** Read siege projectile `entity` of `snapshot`, or null for an arrow or an unreadable one. */
export function readSiegeShot(snapshot: WorldSnapshot, entity: EntitySnapshot): SiegeShot | null {
  const p = entity.components.Projectile as Record<string, unknown> | undefined;
  if (p === undefined || p.impact === null || p.impact === undefined) return null;
  const { originX, originY, aimX, aimY, launchTick, landTick, munitionType } = p;
  if (
    typeof originX !== 'number' ||
    typeof originY !== 'number' ||
    typeof aimX !== 'number' ||
    typeof aimY !== 'number' ||
    typeof launchTick !== 'number' ||
    typeof landTick !== 'number' ||
    typeof munitionType !== 'number'
  ) {
    return null;
  }
  const source = readNumField(entity.components, 'Projectile', 'source');
  return {
    ref: entity.id,
    munitionType,
    launchTick,
    flightTicks: shotFlightTicks(launchTick, landTick),
    origin: { x: originX / ONE, y: originY / ONE },
    aim: { x: aimX / ONE, y: aimY / ONE },
    facing: source === undefined ? null : riddenVehicleFacing(snapshot, source),
    burning: p.burning === true,
  };
}

/** Resolve a shot's drawn path over `elevation`. */
export function shotPath(shot: SiegeShot, elevation: ElevationField | undefined): ShotPath {
  const anchor = tileToScreen(shot.origin.x, shot.origin.y);
  const spoon = (shot.facing === null ? undefined : SPOON_OFFSETS[shot.facing]) ?? SPOON_MIDDLE;
  const from = { x: anchor.x + spoon.x, y: anchor.y + spoon.y };
  const to = tileToScreen(shot.aim.x, shot.aim.y);
  const originLift = terrainLiftAt(elevation, shot.origin.x, shot.origin.y);
  const fromLift = originLift + SPOON_HEIGHT_PX;
  const toLift = terrainLiftAt(elevation, shot.aim.x, shot.aim.y);
  const clearance = APEX_CLEARANCE_UNITS * elevationLiftPerUnit();
  const chord = Math.hypot(to.x - from.x, to.y - from.y);
  let peak = Math.max(
    originLift + clearance,
    Math.min(LOB_MAX_PX, Math.max(LOB_MIN_PX, chord * LOB_FRACTION)),
  );
  for (let i = 1; i < CLEARANCE_SAMPLES; i++) {
    const p = i / CLEARANCE_SAMPLES;
    const ground = terrainLiftAt(
      elevation,
      lerp(shot.origin.x, shot.aim.x, p),
      lerp(shot.origin.y, shot.aim.y, p),
    );
    const bump = 4 * p * (1 - p);
    peak = Math.max(peak, (ground + clearance - lerp(fromLift, toLift, p)) / bump);
  }
  return { from, to, fromLift, toLift, peak };
}

/** The pool draws each entity a tick behind the snapshot, sliding from its previous anchor. */
const POOL_LAG_TICKS = 1;

/** Ticks a shot has flown as drawn at `renderTime`, negative before its launch. It keeps the pool's lag, so
 *  it lands as the snapshot that drops it arrives. */
export function ticksFlownAsDrawn(shot: SiegeShot, renderTime: number): number {
  return renderTime - POOL_LAG_TICKS - shot.launchTick;
}

/** The shot's pose `flown` ticks after launch (fractional), clamped to the chord's ends, written into
 *  `out` when a caller passes one to reuse. */
export function shotPoseAt(
  path: ShotPath,
  shot: SiegeShot,
  flown: number,
  out: { x: number; y: number; lift: number } = { x: 0, y: 0, lift: 0 },
): ShotPose {
  const p = clamp01(flown / shot.flightTicks);
  out.x = lerp(path.from.x, path.to.x, p);
  out.y = lerp(path.from.y, path.to.y, p);
  out.lift = lerp(path.fromLift, path.toLift, p) + 4 * path.peak * p * (1 - p);
  return out;
}

/** The ground height under the shot `flown` ticks after launch, where its shadow falls. */
export function shotGroundLift(
  shot: SiegeShot,
  elevation: ElevationField | undefined,
  flown: number,
): number {
  const p = clamp01(flown / shot.flightTicks);
  return terrainLiftAt(elevation, lerp(shot.origin.x, shot.aim.x, p), lerp(shot.origin.y, shot.aim.y, p));
}

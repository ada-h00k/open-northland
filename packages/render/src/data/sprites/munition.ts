import { TICKS_PER_SECOND } from '@open-northland/sim';

/** One `[particel]` sprite: its family atlas and frame lists, the list index being the valency. */
export interface ParticleRef {
  readonly layer: string;
  readonly valencies: readonly (readonly number[])[];
  /** The frame list repeats for the particle's whole life; otherwise it holds its last frame. */
  readonly loop: boolean;
  /** The valency is the heading: valency 0 points screen-down and the lists turn counter-clockwise. */
  readonly directional: boolean;
}

/** Household particles, independent of the building's sign and its owner colour. */
export interface FamilyEffectsBinding {
  readonly hearts?: ParticleRef | undefined;
  readonly stork?: ParticleRef | undefined;
}

/** What a walker's step leaves on the ground, per footfall kind (`data/effects/footfall.ts`). */
export interface FootfallBinding {
  readonly snowSteps?: ParticleRef | undefined;
  readonly beachSteps?: ParticleRef | undefined;
  readonly dust?: ParticleRef | undefined;
}

/** The sprites a shot draws: itself in flight per `munitionType`, what it leaves behind every flight tick,
 *  and the smoke a landing raises. */
export interface MunitionBinding {
  readonly byMunition: Readonly<Record<number, ParticleRef>>;
  readonly trailByMunition: Readonly<Record<number, ParticleRef>>;
  readonly impactSmoke?: ParticleRef;
}

/** The frame a particle shows `age` ticks into its life at `valency`, or undefined past a one-shot's
 *  end. `age` runs on the caller's clock, in sim ticks (`TICKS_PER_SECOND` a second), one frame a tick. */
export function particleFrame(ref: ParticleRef, age: number, valency = 0): number | undefined {
  const frames = ref.valencies[valency] ?? ref.valencies[0];
  if (frames === undefined || frames.length === 0) return undefined;
  const step = Math.max(0, Math.floor(age));
  if (ref.loop) return frames[step % frames.length];
  return step < frames.length ? frames[step] : undefined;
}

/** Turns a second a spinning shot makes in flight. Our presentation. */
const SHOT_SPIN_TURNS_PER_SECOND = 2;
/** The part of its turn a spinning shot leaves the hand at: a spin's first frame has the haft pointing ahead
 *  and the head going down, so three quarters on it stands head up and edge ahead, as the hand held it. */
const SHOT_SPIN_START_TURN = 0.75;

/** Whether a shot drawn with `ref` spins in flight: a directional sprite whose heading owns several
 *  frames, one turn of the missile round its own axis. */
export function spinsInFlight(ref: ParticleRef, valency: number): boolean {
  return ref.directional && (ref.valencies[valency]?.length ?? 0) > 1;
}

/** The frame a shot drawn with `ref` shows at `valency` and `tick` of the animation clock (sim ticks),
 *  loosed on `launchTick`: a spinning one turns {@link SHOT_SPIN_TURNS_PER_SECOND} times a second whatever
 *  its frame count, from the pose it left the hand in. */
export function shotFrame(
  ref: ParticleRef,
  tick: number,
  valency: number,
  launchTick: number,
): number | undefined {
  if (!spinsInFlight(ref, valency)) return particleFrame(ref, tick, valency);
  const frames = ref.valencies[valency]?.length ?? 1;
  const turns = SHOT_SPIN_START_TURN + ((tick - launchTick) * SHOT_SPIN_TURNS_PER_SECOND) / TICKS_PER_SECOND;
  return particleFrame(ref, turns * frames, valency);
}

/**
 * The valency a directional particle shows flying along screen angle `rotation` (radians, y down, 0 =
 * screen-east). Source basis: the served `test_arrow` frames, whose pale head points screen-down at
 * valency 0 and turns counter-clockwise, a quarter of the lists per quarter turn (8 of 32 points east).
 */
export function headingValency(rotation: number, count: number): number {
  if (count <= 0) return 0;
  const turn = (Math.PI / 2 - rotation) / (2 * Math.PI);
  return ((Math.round(turn * count) % count) + count) % count;
}

/** The screen angle the frame at `valency` points along: {@link headingValency} read backwards. */
export function valencyHeading(valency: number, count: number): number {
  return count <= 0 ? 0 : Math.PI / 2 - (valency / count) * 2 * Math.PI;
}

import type { HoldOperation } from '../../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../../core/loop.js';
import type { Entity } from '../../../../ecs/world.js';
import type { Share } from '../../difficulty.js';
import type { IntentArea } from '../../knowledge/map-intent/index.js';
import type { HoldTuning } from '../../strategy/military.js';
import { WAVE_MIN_SOLDIERS } from '../muster.js';
import { unitPoints } from '../points.js';
import type { OperationEnv } from './lifecycle.js';

// What the hard seat's hold (`hold.ts`) and the lower levels' plain one (`plain-hold.ts`) share. Every figure
// is authored.

const SECONDS_PER_MINUTE = 60;

/** The free men a hold leaves at the barracks door while no rival is near winning: the smallest wave. */
export const HOLD_HOME_FLOOR_MEN = WAVE_MIN_SOLDIERS;
/** How near the door a band that came home counts as there. */
export const HOLD_GATHER_RADIUS_NODES = 10;
/** The most a band walks to where it is sent, or home, before it counts as there: a large map's crossing. */
export const HOLD_MARCH_TIMEOUT_TICKS = 6 * SECONDS_PER_MINUTE * TICKS_PER_SECOND;
/** Every how many of the seat's decisions it looks for a hold to open: the read counts the enemies'
 *  fighters. */
export const HOLD_LOOK_EVERY_DECISIONS = 3;

/** `a` reaches `share` of `b`: integer cross-multiplication. */
export function reaches(a: number, b: number, share: Share): boolean {
  return a * share.den >= b * share.num;
}

export function bandPoints(env: OperationEnv, members: readonly Entity[]): number {
  let points = 0;
  for (const e of members) points += unitPoints(env.world, env.ctx, e);
  return points;
}

export function areaOf(op: HoldOperation): IntentArea {
  return { point: { hx: op.target.hx, hy: op.target.hy }, range: op.range };
}

/** `men` strongest first, then by id. */
export function strongestFirst(env: OperationEnv, men: readonly Entity[]): Entity[] {
  return men
    .map((e) => ({ e, points: unitPoints(env.world, env.ctx, e) }))
    .sort((a, b) => b.points - a.points || a.e - b.e)
    .map(({ e }) => e);
}

/** Of `spare` in order, the men a band of `held` points draws: at least `atLeast` of them, and more until
 *  the band reaches `edge` of `defence`. */
export function draft(
  env: OperationEnv,
  spare: readonly Entity[],
  held: number,
  defence: number,
  atLeast: number,
  edge: Share,
): Entity[] {
  const taken: Entity[] = [];
  let points = held;
  for (const e of spare) {
    if (taken.length >= atLeast && reaches(points, defence, edge)) break;
    taken.push(e);
    points += unitPoints(env.world, env.ctx, e);
  }
  return taken;
}

/** Take `added` out of `free` into the band of `op`. */
export function reinforceBand(op: HoldOperation, free: Entity[], added: readonly Entity[]): void {
  const taken = new Set(added);
  const kept = free.filter((e) => !taken.has(e));
  free.length = 0;
  free.push(...kept);
  op.members = [...op.members, ...added].sort((a, b) => a - b);
  op.sentMen += added.length;
}

/** The plan's share of `spare` men, rounded up. */
export function sharedMen(spare: number, tuning: HoldTuning): number {
  return Math.ceil((spare * tuning.spareShare.num) / tuning.spareShare.den);
}

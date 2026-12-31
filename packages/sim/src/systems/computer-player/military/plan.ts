import { MusterPlan, type MusterPlanState } from '../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { WeaponMix } from '../../ai-shared/military/census.js';
import type { SystemContext } from '../../context.js';
import { type Share, shareOf } from '../difficulty.js';
import { WAVE_MIN_SOLDIERS, waveWorthy } from './muster.js';

/** How long one wave gathers before it marches without its drawn size. Absolute rather than keyed on
 *  reinforcements, which a seat that keeps drafting would renew for the rest of the game. Approximation. */
export const WAVE_GATHER_TICKS = 240 * TICKS_PER_SECOND;

/** The size band a wave is drawn from, inclusive at both ends. */
export interface WaveBand {
  readonly min: number;
  readonly max: number;
}

/** The first waves: a raid-sized band (authored). */
export const OPENING_WAVE: WaveBand = { min: WAVE_MIN_SOLDIERS, max: 10 };

/** The late-game assault the band grows into (authored). */
const LATE_WAVE: WaveBand = { min: 50, max: 100 };

/** The army a seat never holds past (authored): from this many live fighters the door sends the band it has, whatever
 *  size the wave was drawn to, at a higher price (`FULL_ARMY_COST_LIMIT`, `assault-cost.ts`), so a seat whose build
 *  order has settled does not hoard two hundred men at its barracks. It still waits for the men walking in, up to one
 *  gather window from the tick the cap was first reached, so the army leaves as one wave and not in the fives that
 *  form up between decisions. */
export const ARMY_CAP_SOLDIERS = 150;

/** How much of the army it drafts a seat with a cap holds as a full one (authored): it always has a man or two to
 *  replace or to arm. */
const CAPPED_ARMY_SHARE: Share = { num: 9, den: 10 };

/** The men from which a seat's army is full, so it gains nothing by waiting: {@link ARMY_CAP_SOLDIERS}, or most of
 *  what a seat that drafts no more than `cap` drafts, its plan's `draftShare` of that. */
export function fullArmyMen(cap: number | null, draftShare: Share): number {
  return cap === null ? ARMY_CAP_SOLDIERS : shareOf(shareOf(cap, draftShare), CAPPED_ARMY_SHARE);
}

/** The part of the army at home that stands at the door before all of it sets out as one wave, the men out for gear
 *  after it (authored): one wave of all pays a fraction of what the same men pay in parts. */
const MUSTER_SHARE: Share = { num: 3, den: 5 };

const SECONDS_PER_HOUR = 3600;

/** Game time over which the band grows linearly from {@link OPENING_WAVE} to {@link LATE_WAVE}, counted
 *  from the end of the peace, then holds (authored). Three hours of game time is one hour of play at
 *  triple speed. */
const WAVE_RAMP_TICKS = 3 * SECONDS_PER_HOUR * TICKS_PER_SECOND;

/** The wave band `sincePeace` ticks after the peace ended. */
export function waveBandAt(sincePeace: number): WaveBand {
  const elapsed = Math.min(Math.max(sincePeace, 0), WAVE_RAMP_TICKS);
  const grow = (from: number, to: number): number =>
    from + Math.floor(((to - from) * elapsed) / WAVE_RAMP_TICKS);
  return {
    min: grow(OPENING_WAVE.min, LATE_WAVE.min),
    max: grow(OPENING_WAVE.max, LATE_WAVE.max),
  };
}

/** What the launch of a wave is judged by. */
export interface WaveReview {
  /** The men it would be: the whole army at home that could walk to the objective, a man off on an errand included
   *  since he follows. */
  readonly army: WeaponMix;
  /** The men formed up at the door and those a last fight left forward. */
  readonly formed: number;
  /** The free men still walking in, who form up over the next decisions. */
  readonly walkingIn: number;
  /** The front rank a wave wants ({@link waveWorthy}). */
  readonly meleeCore: number;
  readonly peaceEnd: number;
  /** Whether those men can afford some objective (`offensive.ts`). */
  readonly affords: boolean;
  /** The seat's whole army in men, which the army cap counts. */
  readonly ownMen: number;
  readonly armyCap: number;
}

/** Whether `own` points reach `ratio` of `opposing`: the launch edge the seat's plan sets
 *  (`strategy/military.ts`), cross-multiplied so nothing divides. */
export function launchRatioReached(own: number, opposing: number, ratio: Share): boolean {
  return own * ratio.den >= opposing * ratio.num;
}

/** What the door does this decision: send its wave, call the army in for one, or neither. */
export type WaveCall = 'march' | 'gather' | 'wait';

/**
 * Whether the army at home marches this decision. An army that can afford an objective (`offensive.ts`) is called in,
 * and leaves whole once as many men as its wave was drawn to and {@link MUSTER_SHARE} of it stand at the door, or
 * once it has been called for {@link WAVE_GATHER_TICKS}: men out for gear, or drawn into a chase at a near front,
 * would else keep the largest army at home for good. The size is held in {@link MusterPlan} rather than drawn per
 * decision, where the smallest draw would always be the one that decides, and redrawn once the band it was drawn from
 * has grown past it.
 *
 * Nothing marches while the army can afford no objective: the plan is dropped and the men go about their errands. An
 * army at the seat's `armyCap` ({@link fullArmyMen}) waits for no size, only for its men walking in, and no longer
 * than the window.
 */
export function decideWave(
  world: World,
  ctx: SystemContext,
  barracks: Entity,
  { army, formed, walkingIn, meleeCore, peaceEnd, affords, ownMen, armyCap }: WaveReview,
): WaveCall {
  // An army out at a raider comes back to the plan it left.
  if (!waveWorthy(army, meleeCore)) return 'wait';
  if (!affords) {
    abandonWave(world, barracks);
    return 'wait';
  }
  const plan = wavePlan(world, ctx, barracks, peaceEnd);
  const windowOpen = ctx.tick - plan.drawnAt < WAVE_GATHER_TICKS;
  if (ownMen >= armyCap) {
    const cappedAt = plan.cappedAt ?? ctx.tick;
    if (plan.cappedAt === null) world.mut(barracks, MusterPlan).cappedAt = cappedAt;
    if (walkingIn > 0 && ctx.tick - cappedAt < WAVE_GATHER_TICKS) return 'gather';
  } else if (
    windowOpen &&
    (formed < plan.waveSize || formed * MUSTER_SHARE.den < army.total * MUSTER_SHARE.num)
  ) {
    return 'gather';
  }
  abandonWave(world, barracks);
  return 'march';
}

export function abandonWave(world: World, barracks: Entity): void {
  world.remove(barracks, MusterPlan);
}

/** The wave this door is gathering, drawn from the current {@link waveBandAt} on first sight of a worthy
 *  band. A size the band has since outgrown is drawn again from the current band, keeping the window it
 *  started, so an opening raid's draw does not send a late-game army out at ten. */
function wavePlan(world: World, ctx: SystemContext, barracks: Entity, peaceEnd: number): MusterPlanState {
  const { min, max } = waveBandAt(ctx.tick - peaceEnd);
  const held = world.tryGet(barracks, MusterPlan);
  if (held !== undefined && held.waveSize >= min) return { ...held };
  const waveSize = min + ctx.rng.int(max - min + 1);
  const plan = { waveSize, drawnAt: held?.drawnAt ?? ctx.tick, cappedAt: held?.cappedAt ?? null };
  world.add(barracks, MusterPlan, plan);
  return plan;
}

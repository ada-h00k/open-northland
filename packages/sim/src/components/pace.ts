import type { AtomicEffect } from '../core/atomic-effect.js';
import { defineComponent, type Entity, type World } from '../ecs/world.js';
import { hastePacePct } from './agility.js';
import { Frost, frostDragPct } from './frost.js';
import { Hiding } from './hiding.js';
import { Rage } from './rage.js';
import { SandBlown } from './sandstorm.js';
import { tiredAttackDragPct, tirednessOf } from './tiredness.js';

/** What an entity does at a pace of its own. */
export type PacedActivity = 'walk' | 'attack' | 'work';

/** The pace everything runs at unless an {@link ActionPace} says otherwise. */
export const FULL_PACE_PCT = 100;

/**
 * How fast an entity walks, strikes and works, in percent of the full pace: 200 halves the ticks, 50
 * doubles them. An activity it does not name runs at the full pace, frost slows all three, tiredness the
 * swing, a rage draught quickens or slows walking and striking, an agility draught and leaving a hiding
 * quicken walking, and a sandstorm slows walking and striking. A step, a swing, a work action and a craft
 * batch each read it once as they start and keep that pace to their end.
 */
export const ActionPace = defineComponent<ActionPaceState>('ActionPace', 'settlers', { simOnly: true });

export type ActionPaceState = { [K in PacedActivity]?: number | undefined };

/** The pace `e` performs `activity` at, in percent: its own, scaled by `actionPct` (a strike's weapon swing
 *  pace, a work atomic's nation pace, both read in `paceAtomic`), by its rage, by the haste of its agility
 *  or of leaving its hiding and by the sandstorm it stands in, less what the frost on it takes off, and for
 *  a strike less what tiredness takes off too. */
export function actionPacePct(
  world: World,
  e: Entity,
  activity: PacedActivity,
  actionPct = FULL_PACE_PCT,
): number {
  const own = world.tryGet(e, ActionPace)?.[activity];
  let pace = own !== undefined && own > 0 ? own : FULL_PACE_PCT;
  if (actionPct !== FULL_PACE_PCT) pace = scaledPace(pace, actionPct);
  pace = ragedPacePct(world, e, activity, pace);
  if (activity === 'walk') {
    pace = quickened(pace, hastePacePct(world, e));
    pace = quickened(pace, world.tryGet(e, Hiding)?.rushPacePct);
  }
  pace = sandBlownPacePct(world, e, activity, pace);
  const frost = world.tryGet(e, Frost);
  if (frost !== undefined) pace = dragged(pace, frostDragPct(frost.amount));
  if (activity === 'attack') pace = dragged(pace, tiredAttackDragPct(tirednessOf(world, e)));
  return pace;
}

/** `pace` at `pct` percent, rounded down and never below one, so the order of several scalings matters. */
function scaledPace(pace: number, pct: number): number {
  return Math.max(1, Math.floor((pace * pct) / FULL_PACE_PCT));
}

/** `pace` at `pct` percent, unchanged without one. */
function quickened(pace: number, pct: number | undefined): number {
  return pct === undefined ? pace : scaledPace(pace, pct);
}

/** `pace` less `dragPct` percent of it. */
function dragged(pace: number, dragPct: number): number {
  return dragPct === 0 ? pace : scaledPace(pace, FULL_PACE_PCT - dragPct);
}

function ragedPacePct(world: World, e: Entity, activity: PacedActivity, pace: number): number {
  if (activity === 'work') return pace;
  const rage = world.tryGet(e, Rage);
  if (rage === undefined) return pace;
  const ragePct = activity === 'attack' ? rage.attackPacePct : rage.walkPacePct;
  return scaledPace(pace, ragePct);
}

function sandBlownPacePct(world: World, e: Entity, activity: PacedActivity, pace: number): number {
  if (activity === 'work') return pace;
  const blown = world.tryGet(e, SandBlown);
  if (blown === undefined) return pace;
  const leftPct = activity === 'attack' ? blown.attackPacePct : blown.walkPacePct;
  return scaledPace(pace, leftPct);
}

/** The whole ticks a span of `ticks` takes at `pacePct`, rounded up so a faster pace never drops below
 *  one tick. */
export function pacedTicks(ticks: number, pacePct: number): number {
  if (pacePct === FULL_PACE_PCT) return ticks;
  return Math.max(1, Math.ceil((ticks * FULL_PACE_PCT) / pacePct));
}

/**
 * The activity whose pace times an atomic started as `kind`, or undefined for one that starts at its
 * clip's length. A craft is left out: its batch owns the pace (`economy/production`) and the craft atomic
 * shows that batch. A stroke's follow-through is the same atomic re-armed, so it keeps the stroke's pace.
 */
export function atomicActivity(kind: AtomicEffect['kind']): PacedActivity | undefined {
  switch (kind) {
    case 'attack':
      return 'attack';
    case 'harvest':
    case 'fish':
    case 'construct':
    case 'repair':
    case 'sow':
    case 'forage':
    case 'water':
    case 'slay':
      return 'work';
    default:
      return undefined;
  }
}

import type { ContentSet } from '@open-northland/data';
import {
  addCurrentAtomic,
  Building,
  Carrying,
  CurrentAtomic,
  type CurrentAtomicState,
  MoveGoal,
  pullsHaulingCart,
  type SettlerIdentity,
  StandIn,
} from '../../../components/index.js';
import type { AtomicEffect } from '../../../core/atomic-effect.js';
import { contentIndex, jobAllowsAtomic } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId } from '../../../nav/terrain/index.js';
import type { ContentContext, SystemContext } from '../../context.js';
import { clearNavState } from '../../movement/nav-state.js';
import { atomicClipName, atomicDuration } from '../../readviews/animations.js';
import { isCandyMeal } from '../../readviews/food.js';
import { trySettlerIdentity } from '../../readviews/index.js';
import { atomicHoldsSettler } from './busy.js';
import { pickBerry, takeMealUnit } from './effects/goods/consume.js';

// An atomic id is only a content cross-reference and animation join key, pinned to the original's
// `setatomic` bindings; the typed {@link AtomicEffect} carries the behavior the AtomicSystem applies.

/** The three short idle slots (`setatomic <job> 2..4`, `logicdefines.inc` `IDLE_SHORT_A` to `IDLE_SHORT_C`). */
export const IDLE_SHORT_ATOMIC_IDS: readonly number[] = [2, 3, 4];

/** The medium idle slot (`setatomic <job> 5`, `logicdefines.inc` `IDLE_MEDIUM`). */
export const IDLE_MEDIUM_ATOMIC_ID = 5;

/**
 * The eat slot across every tribe's `setatomic <job> 10 "..._eat_slot_food"` bindings.
 */
export const EAT_ATOMIC_ID = 10;

/** The candy eat slot, `setatomic <job> 11 "..._eat_slot_candy"`: its clip pays more food than the plain
 *  slot's and some company on top (`atomicanimations.ini`). */
export const EAT_CANDY_ATOMIC_ID = 11;

/**
 * The eat slot a meal of `goodType` plays. Original behavior: food_extra and candy play the candy slot
 * when the eater's job allows it (`jobtypes.ini` `allowatomic 11`; every soldier forbids it), every other
 * food the plain slot. The candy slot also needs a clip this settler resolves, or the meal would pay
 * nothing.
 */
export function mealAtomicId(content: ContentSet, settler: SettlerIdentity, goodType: number): number {
  const candy =
    isCandyMeal(content, goodType) &&
    jobAllowsAtomic(content, settler.jobType, EAT_CANDY_ATOMIC_ID) &&
    atomicClipName(content, settler, EAT_CANDY_ATOMIC_ID) !== undefined;
  return candy ? EAT_CANDY_ATOMIC_ID : EAT_ATOMIC_ID;
}

/** What a meal eats: one unit of a good off a store or the eater's own back, or a bush's serving. */
export type Serving =
  | { readonly kind: 'eat'; readonly goodType: number; readonly from: Entity | null }
  | { readonly kind: 'forage'; readonly bush: Entity };

/**
 * Start a meal by taking its `serving` off the source: the eat slot {@link mealAtomicId} picks for the
 * good, or the plain slot for a bush's fruit. False, starting nothing, when the source no longer holds
 * the serving, so no clip feeds an eater on a unit somebody else took. The clip is the whole meal
 * (raise, chew, lower), so its length is the atomic's; most working trades bind no eat clip and play
 * the civilian's.
 */
export function startMeal(
  world: World,
  ctx: SystemContext,
  e: Entity,
  settler: SettlerIdentity,
  serving: Serving,
): boolean {
  if (serving.kind === 'forage') {
    if (!pickBerry(world, ctx, serving.bush)) return false;
    const duration = atomicDuration(ctx.content, settler, EAT_ATOMIC_ID);
    startAtomic(world, e, EAT_ATOMIC_ID, { kind: 'forage' }, duration, serving.bush);
    return true;
  }
  if (!takeMealUnit(world, ctx, e, serving.from, serving.goodType)) return false;
  const atomicId = mealAtomicId(ctx.content, settler, serving.goodType);
  // A loose pile eaten to nothing is gone, and the clip faces nothing.
  const source = serving.from ?? e;
  const target = world.isAlive(source) ? source : null;
  startAtomic(world, e, atomicId, serving, atomicDuration(ctx.content, settler, atomicId), target);
  return true;
}

/**
 * Start a sip of the carried draught in misc `slot` on the plain eat slot's clip, for a good that
 * `stopsToDrink`. Its sound cues carry `sip`, since the clip's own sound is chewing and the data has no
 * drinking sound.
 */
export function startDrink(
  world: World,
  ctx: SystemContext,
  e: Entity,
  settler: SettlerIdentity,
  draught: { readonly slot: number; readonly goodType: number },
): void {
  const effect = { kind: 'drink', slot: draught.slot, goodType: draught.goodType } as const;
  startAtomic(world, e, EAT_ATOMIC_ID, effect, atomicDuration(ctx.content, settler, EAT_ATOMIC_ID), e);
}

/**
 * The sleep slot across every tribe's `setatomic <job> 8 "..._sleep"` bindings, which cover the age
 * classes and the civilian/soldier only (jobs 1-6 and 31); a working trade plays the civilian's.
 */
export const SLEEP_ATOMIC_ID = 8;

/**
 * The original's `MAP_MOVEABLES_ATOMIC_ACTION_TYPE_PRAY = 12`, bound `setatomic 6 12 "..._pray"` for the
 * civilian job across tribes.
 */
export const PRAY_ATOMIC_ID = 12;

/** The blessing slot, `setatomic <job> 19 "<nation>_druid_bless"`: the original binds it to its druid, our
 *  pack to the priest too. */
export const BLESS_ATOMIC_ID = 19;

/** The original's generic pickup=22; like {@link PILEUP_ATOMIC_ID} the readable data binds no per-good
 *  pickup. A house may name its own shelf action instead ({@link collectAtomicOf}). */
export const PICKUP_ATOMIC_ID = 22;

/** The build-house slot bound for the builder job across every tribe (source basis
 *  `DataCnmd/tribetypes12/tribetypes.ini` and the builder's `allowatomic 39` in `jobtypes.ini`). */
export const BUILD_HOUSE_ATOMIC_ID = 39;

export {
  BUILD_ROAD_ATOMIC_ID,
  BUILD_WALL_ATOMIC_ID,
  EXERCISE_ATOMIC_ID,
} from '../../../core/content-index/atomics.js';

/** Construction labor belongs to the builder trade. Other jobs may expose the same atomic for their
 *  animation set, so atomic permission alone does not establish the construction role. */
export function jobCanBuild(content: ContentSet, jobType: number): boolean {
  const index = contentIndex(content);
  return (
    index.jobs.get(jobType)?.id === 'builder' &&
    index.atomicsByJob.get(jobType)?.has(BUILD_HOUSE_ATOMIC_ID) === true
  );
}

/** Depositing a carried load into a store. The readable data binds no per-good pileup atomic: harvest and
 *  produce are good-keyed, pickup=22 and pileup are generic. */
export const PILEUP_ATOMIC_ID = 23;

/** Setting a carried load down. Approximation: the readable data binds no putdown clip (no `drop` atomic
 *  in `atomicanimations` or `setatomic`), so the drop reuses the pickup gesture. */
export const DROP_ATOMIC_ID = PICKUP_ATOMIC_ID;

/**
 * Start a settler setting its carried load down. Clearing the nav state is what makes the drop a
 * standstill: a settler interrupted mid-walk halts and sets the load down instead of dropping on the move.
 * A carrier pulling its hauling cart never sets the cart's load down by hand: it stays aboard until a
 * lift unloads it or the cart is set down with it.
 */
export function startDrop(world: World, ctx: SystemContext, settler: Entity): void {
  if (atomicHoldsSettler(world, settler) || pullsHaulingCart(world, settler)) return;
  const s = trySettlerIdentity(world, ctx.content, settler);
  if (s === undefined || !world.has(settler, Carrying)) return;
  clearNavState(world, settler);
  addCurrentAtomic(world, settler, {
    atomicId: DROP_ATOMIC_ID,
    duration: atomicDuration(ctx.content, s, DROP_ATOMIC_ID),
    effect: { kind: 'drop' },
    targetEntity: null,
    targetTile: null,
  });
}

/**
 * Start a {@link CurrentAtomic} on a settler. `duration` is the animation length in ticks, clamped to at
 * least 1 by the executor; `target` is the action's object, recorded for render and inspection, and null
 * for a self-directed action. `clipTicks` is the clip's own length when `duration` plays it stretched or
 * compressed.
 */
export function startAtomic(
  world: World,
  settler: Entity,
  atomicId: number,
  effect: AtomicEffect,
  duration: number,
  target: Entity | null,
  clipTicks = duration,
): void {
  const atomic: CurrentAtomicState = { atomicId, duration, effect, targetEntity: target, targetTile: null };
  if (clipTicks !== duration) atomic.clipTicks = clipTicks;
  addCurrentAtomic(world, settler, atomic);
}

/** Whether `e` has come to `cell`. A walker routing stood in beside an occupied `cell` acts from where it
 *  stands, since the node will not free up for it. */
export function standsAt(world: World, e: Entity, here: NodeId, cell: NodeId): boolean {
  if (cell === here) return true;
  const stood = world.tryGet(e, StandIn);
  return stood !== undefined && stood.goal === cell && stood.at === here;
}

/** Run `start` on `cell`, or walk there ({@link standsAt}). */
export function atOrWalk(world: World, e: Entity, here: NodeId, cell: NodeId, start: () => void): void {
  if (standsAt(world, e, here, cell)) {
    world.remove(e, StandIn);
    start();
  } else {
    world.add(e, MoveGoal, { cell });
  }
}

/** The action lifting goods off `store`'s shelf: the house's own `collectAtomic` (the well pump, the hive
 *  pick-up), else the generic pick-up; a store that is no building has only the generic one. */
export function collectAtomicOf(world: World, ctx: ContentContext, store: Entity): number {
  const building = world.tryGet(store, Building);
  if (building === undefined) return PICKUP_ATOMIC_ID;
  return contentIndex(ctx.content).buildings.get(building.buildingType)?.collectAtomic ?? PICKUP_ATOMIC_ID;
}

/**
 * Issue the `pickup` atomic against the store or pile `from`. The `pickup` effect caps the move at what
 * the source actually holds, so `amount` is a request, not a guarantee. Only an `opened` one takes a part-used
 * unit.
 */
export function startPickup(
  world: World,
  ctx: SystemContext,
  e: Entity,
  settler: SettlerIdentity,
  from: Entity,
  goodType: number,
  amount: number,
  opened = false,
): void {
  const atomicId = collectAtomicOf(world, ctx, from);
  startAtomic(
    world,
    e,
    atomicId,
    { kind: 'pickup', goodType, amount, from, ...(opened ? { opened } : {}) },
    atomicDuration(ctx.content, settler, atomicId),
    from,
  );
}

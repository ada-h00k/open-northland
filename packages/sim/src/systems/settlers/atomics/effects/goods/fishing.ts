import {
  AtomicClock,
  Carrying,
  type CurrentAtomic,
  FishSwarm,
  HarvestedBy,
  ownerOf,
  Position,
  paceAtomic,
  recordFoodLanded,
  recordGoods,
  recordWorkerOutput,
  seatBonusOf,
  spendProductionCount,
} from '../../../../../components/index.js';
import type { Entity, World } from '../../../../../ecs/world.js';
import type { SystemContext } from '../../../../context.js';
import {
  FISH_CAST_ATOMIC,
  FISH_CAUGHT_ATOMIC,
  FISH_FAILED_ATOMIC,
  takeFishNear,
} from '../../../../economy/fish.js';
import { OUTPUT_TENTHS_PER_UNIT } from '../../../../economy/production/bonus-output.js';
import { strokeWearsTool } from '../../../../economy/work-slowdown.js';
import { wearWornTool } from '../../../../equipment/index.js';
import {
  CARRIED_UNIT_WORK_TICKS,
  grantWorkExperience,
  jobExperienceSteps,
  strokeWorkShare,
  takeExtraParts,
  type WorkShare,
  workRepeatsFor,
} from '../../../../progression/index.js';
import { atomicDuration } from '../../../../readviews/animations.js';
import { edibleGoodFormOf } from '../../../../readviews/food.js';
import { settlerIdentity } from '../../../../readviews/index.js';
import { recordWorkUnits } from '../../../../statistics/experience.js';
import { CATCH_SIGHT_NODES, exploreAround } from '../../../../vision/index.js';
import { harvestUnitCost, settleHarvestUnit } from './harvest.js';
import { dropGroundPile } from './piles.js';

type RunningAtomic = NonNullable<(typeof CurrentAtomic)['__value']>;
type FishingEffect = Extract<RunningAtomic['effect'], { kind: 'fish' }>;

const PERCENT = 100;

/** Units one catch puts in the fisher's hands. */
const CATCH_UNITS = 1;

/**
 * Advance cast -> failed retry -> cast, then finish on the caught/failed result clip. Original
 * behavior: atomics 36/38 on each retry, then 37 on success.
 */
export function advanceFishingAtomic(
  world: World,
  ctx: SystemContext,
  fisher: Entity,
  atomic: RunningAtomic,
  effect: FishingEffect,
): boolean {
  if (effect.phase === 'result') return false;
  // A cast wears the rod's tool, hit or miss; under the work slowdown one cast in N does.
  if (effect.phase === 'cast' && strokeWearsTool(world, effect.repeatsLeft)) wearWornTool(world, ctx, fisher);
  if (effect.phase === 'retry') {
    transition(world, ctx, fisher, atomic, FISH_CAST_ATOMIC, {
      ...effect,
      phase: 'cast',
    });
    return true;
  }
  if (effect.repeatsLeft > 1) {
    transition(world, ctx, fisher, atomic, FISH_FAILED_ATOMIC, {
      ...effect,
      repeatsLeft: effect.repeatsLeft - 1,
      phase: 'retry',
    });
    return true;
  }

  const swarm = world.tryGet(effect.swarm, FishSwarm);
  const waterContinent = ctx.terrain?.waterContinents?.[effect.water] ?? swarm?.continent;
  const caughtFrom =
    waterContinent !== undefined && ctx.terrain !== undefined && !world.has(fisher, Carrying)
      ? takeFishNear(world, ctx.terrain, effect.water, waterContinent)
      : null;
  const caught = caughtFrom !== null;
  if (caught) {
    // The original catch puts good 16 (`food_simple`) in the fisher's hands, while the raw fish
    // id remains the work/experience specialization and the counter the catch spends. Resolve by slug so
    // modded numeric ids stay valid.
    const catchGood = edibleGoodFormOf(ctx.content, effect.goodType);
    world.add(fisher, Carrying, { goodType: catchGood, amount: CATCH_UNITS });
    recordGoods(world, ownerOf(world, fisher), 'goodsProduced', catchGood, CATCH_UNITS);
    recordFoodLanded(world, ownerOf(world, fisher), effect.goodType, CATCH_UNITS);
    recordWorkerOutput(world, fisher, ctx.tick, catchGood, CATCH_UNITS);
    landSecondFish(world, ctx, fisher, effect.goodType, catchGood);
    const cost = harvestUnitCost(world, ctx, fisher, effect.goodType);
    grantWorkExperience(
      world,
      ctx,
      fisher,
      effect.goodType,
      1,
      catchWorkShare(world, ctx, fisher, effect.goodType, cost.strokes),
    );
    settleHarvestUnit(world, ctx, fisher, effect.goodType, cost);
    spendProductionCount(world, fisher, effect.goodType, CATCH_UNITS);
    // Original behavior: a catch explores around the swarm it came from.
    const swarmAt = world.tryGet(caughtFrom, Position);
    if (swarmAt !== undefined)
      exploreAround(world, ctx.fog, ownerOf(world, fisher), swarmAt, CATCH_SIGHT_NODES);
  }
  transition(world, ctx, fisher, atomic, caught ? FISH_CAUGHT_ATOMIC : FISH_FAILED_ATOMIC, {
    ...effect,
    phase: 'result',
  });
  return true;
}

/** Of a fisher's experience percent, the part that counts toward a second fish: one on every other catch at
 *  100. Our rule. */
export const SECOND_FISH_PCT_AT_FULL = 50;

/** Now and then a `fisher` of some skill, or of a computer seat whose level gives more, lands a second fish with
 *  the first: it lies on the shore by him, his to come back for, and the swarm loses only the one. */
function landSecondFish(
  world: World,
  ctx: SystemContext,
  fisher: Entity,
  fishGood: number,
  catchGood: number,
): void {
  const steps = jobExperienceSteps(world, ctx, fisher, fishGood);
  const at = world.tryGet(fisher, Position);
  if (steps === null || at === undefined) return;
  const [skill = 0, level = 0] = takeExtraParts(world, fisher, [
    Math.trunc((steps.withNation * SECOND_FISH_PCT_AT_FULL) / PERCENT),
    seatBonusOf(world, ownerOf(world, fisher)).outputPct,
  ]);
  const units = skill + level;
  recordWorkUnits(world, fisher, steps.track, catchGood, CATCH_UNITS * OUTPUT_TENTHS_PER_UNIT, 1, {
    skill: skill * OUTPUT_TENTHS_PER_UNIT,
    nationSkill: 0,
    tool: 0,
    goldenAge: 0,
    level: level * OUTPUT_TENTHS_PER_UNIT,
  });
  if (units <= 0) return;
  const pile = dropGroundPile(world, at.x, at.y, catchGood, units);
  world.add(pile, HarvestedBy, { by: fisher });
  recordGoods(world, ownerOf(world, fisher), 'goodsProduced', catchGood, units);
  recordFoodLanded(world, ownerOf(world, fisher), fishGood, units);
  recordWorkerOutput(world, fisher, ctx.tick, catchGood, units);
  spendProductionCount(world, fisher, fishGood, units);
}

/** What a catch of `casts` teaches: its casts with the misses between them, landing it and carrying it home,
 *  against a bare-handed novice's. */
function catchWorkShare(
  world: World,
  ctx: SystemContext,
  fisher: Entity,
  fishGood: number,
  casts: number,
): WorkShare {
  const identity = settlerIdentity(world, ctx.content, fisher);
  const ticksOf = (atomic: number): number => atomicDuration(ctx.content, identity, atomic);
  const miss = ticksOf(FISH_FAILED_ATOMIC);
  return strokeWorkShare({
    strokes: casts,
    baseStrokes: workRepeatsFor(ctx, identity.jobType, fishGood),
    strokeTicks: ticksOf(FISH_CAST_ATOMIC) + miss,
    // The last cast has the catch after it, not a miss.
    restTicks: Math.max(0, ticksOf(FISH_CAUGHT_ATOMIC) - miss) + CARRIED_UNIT_WORK_TICKS,
  });
}

function transition(
  world: World,
  ctx: SystemContext,
  fisher: Entity,
  atomic: RunningAtomic,
  atomicId: number,
  effect: FishingEffect,
): void {
  const settler = settlerIdentity(world, ctx.content, fisher);
  atomic.atomicId = atomicId;
  world.add(fisher, AtomicClock, { startedAt: ctx.tick });
  atomic.duration = atomicDuration(ctx.content, settler, atomicId);
  atomic.clipTicks = undefined;
  atomic.effect = effect;
  paceAtomic(world, fisher, atomic);
}

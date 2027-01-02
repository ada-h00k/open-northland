import type { ContentSet } from '@open-northland/data';
import { CARRY_CAPACITY, Carrying, Settler } from '../../components/index.js';
import { carriesPairs } from '../../core/content-index/nation-traits.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { isTraderJob } from '../readviews/jobs.js';
import { personJobOf } from '../readviews/people/stage.js';
import { isCarrierJob } from '../stores/index.js';
import { tradeExperiencePercent } from './bonus.js';
import { creditOf, keepCredit } from './credit.js';

/**
 * The pair a practised carrier or trader lifts. Our rule: each trip adds his experience percent, and once they
 * make a whole trip his next lift may be a pair. One such right waits at most, so an hour of single loads does
 * not pay for an hour of pairs. A job its nation names in `carryPairs` takes two every time and earns no right.
 */

/** The units of one good a pair lift takes. */
export const PAIR_UNITS = 2;

const WHOLE_TRIP = 100;
/** One right waiting, and the next one just short of whole. */
const MOST_TRIP_CREDIT = 2 * WHOLE_TRIP - 1;

/** Whether `jobType` is a trade whose experience is in carrying. */
function liftsPairs(content: ContentSet, jobType: number | null): boolean {
  return jobType !== null && (isCarrierJob({ content }, jobType) || isTraderJob(content, jobType));
}

/** The most units of one good `settler`'s hands hold on the trip he is on. It changes only as a trip ends. */
export function handsUnitsOf(world: World, content: ContentSet, settler: Entity): number {
  const job = personJobOf(world, content, settler);
  const tribe = world.tryGet(settler, Settler)?.tribe;
  if (job !== null && tribe !== undefined && carriesPairs(content, tribe, job)) return PAIR_UNITS;
  if (creditOf(world, settler, 'trips') < WHOLE_TRIP) return CARRY_CAPACITY;
  return liftsPairs(content, job) ? PAIR_UNITS : CARRY_CAPACITY;
}

/** Settle a trip on which `settler` moved `units`, or a talk in which he struck that many deals: a pair spends
 *  its right, and the trip counts toward the next one. */
export function settleTrip(world: World, ctx: SystemContext, settler: Entity, units: number): void {
  if (units <= 0 || !liftsPairs(ctx.content, personJobOf(world, ctx.content, settler))) return;
  if (units >= PAIR_UNITS) spendPair(world, settler);
  countTrip(world, ctx, settler);
}

/** Settle what `settler`'s hands have just given up out of the `held` units they had: a pair spends its right
 *  as it breaks up, and the trip counts once they are empty, so one that ends a unit at a time counts once. */
export function settleHands(world: World, ctx: SystemContext, settler: Entity, held: number): void {
  if (held <= 0 || !liftsPairs(ctx.content, personJobOf(world, ctx.content, settler))) return;
  const left = world.tryGet(settler, Carrying)?.amount ?? 0;
  if (held >= PAIR_UNITS && left < PAIR_UNITS) spendPair(world, settler);
  if (left === 0) countTrip(world, ctx, settler);
}

function countTrip(world: World, ctx: SystemContext, settler: Entity): void {
  const earned = creditOf(world, settler, 'trips') + tradeExperiencePercent(world, ctx, settler);
  keepCredit(world, settler, 'trips', Math.min(MOST_TRIP_CREDIT, earned));
}

function spendPair(world: World, settler: Entity): void {
  const credit = creditOf(world, settler, 'trips');
  if (credit >= WHOLE_TRIP) keepCredit(world, settler, 'trips', credit - WHOLE_TRIP);
}

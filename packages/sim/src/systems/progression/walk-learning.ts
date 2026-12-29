import { Settler, TradeRoute } from '../../components/index.js';
import { TICKS_PER_MINUTE } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext, SystemContext } from '../context.js';
import { isScoutJob } from '../readviews/jobs.js';
import { tradeExperiencePercent } from './bonus.js';
import { creditOf, keepCredit } from './credit.js';
import { grantPartialWork, type WorkShare } from './experience.js';

/**
 * What a scout and a trader learn on the way. Our rule: their work is the walking, so it teaches by the ticks
 * of the steps they set out on, a trader's only while he has a route. The rate is above a craftsman's because
 * they stand a part of the day; over a match it comes to about a whole work a minute, as in other trades.
 */

/** Hundredths of a whole work a minute's walk teaches. */
export const WALK_LESSON_PER_MINUTE = 130;
/** The lessons a minute's walk is paid in, so a step writes no experience of its own. */
const LESSONS_PER_MINUTE = 10;
const LESSON_TICKS = TICKS_PER_MINUTE / LESSONS_PER_MINUTE;
const WORK_HUNDREDTHS = 100;

/** The walk a scout must have behind him since his last paid signpost, so a row of them teaches no more than
 *  the way between. */
const POST_WALK_TICKS = TICKS_PER_MINUTE;
/** What a signpost teaches: a whole work of the trade. */
const POST_LESSON: WorkShare = { numerator: 1, denominator: 1 };

/** Sight nodes a scout of full experience gains. Owner's ruling. */
export const SCOUT_SIGHT_AT_FULL_NODES = 8;

const PERCENT = 100;

/** The nodes a scout's experience of `percent` adds to his sight. */
export const scoutSightBonusAt = (percent: number): number =>
  Math.trunc((SCOUT_SIGHT_AT_FULL_NODES * percent) / PERCENT);

/** The nodes `scout`'s experience adds to his sight. */
export const scoutSightBonusNodes = (world: World, ctx: ContentContext, scout: Entity): number =>
  scoutSightBonusAt(tradeExperiencePercent(world, ctx, scout));

/** Teach `walker`, a scout or a trader, by the step of `ticks` he sets out on. */
export function learnFromStep(world: World, ctx: SystemContext, walker: Entity, ticks: number): void {
  const scout = isScoutJob(ctx.content, world.tryGet(walker, Settler)?.jobType ?? null);
  if (!scout && !world.has(walker, TradeRoute)) return;
  if (scout) {
    const since = creditOf(world, walker, 'sincePost') + ticks;
    keepCredit(world, walker, 'sincePost', Math.min(POST_WALK_TICKS, since));
  }
  const walked = creditOf(world, walker, 'walked') + ticks;
  keepCredit(world, walker, 'walked', walked % LESSON_TICKS);
  const lessons = Math.floor(walked / LESSON_TICKS);
  if (lessons <= 0) return;
  const share = {
    numerator: lessons * WALK_LESSON_PER_MINUTE,
    denominator: LESSONS_PER_MINUTE * WORK_HUNDREDTHS,
  };
  if (scout) teachScout(world, ctx, walker, share);
  else grantPartialWork(world, ctx, walker, share);
}

/** Teach `scout` by the signpost he has just erected, when he walked far enough since the last. */
export function learnFromSignpost(world: World, ctx: SystemContext, scout: Entity): void {
  if (creditOf(world, scout, 'sincePost') < POST_WALK_TICKS) return;
  keepCredit(world, scout, 'sincePost', 0);
  teachScout(world, ctx, scout, POST_LESSON);
}

/** Teach `scout` a `share` of a work. His sight follows his experience, which no feed of the vision pass
 *  watches, so a step of it is reported as a write to the scout himself. */
function teachScout(world: World, ctx: SystemContext, scout: Entity, share: WorkShare): void {
  const before = scoutSightBonusNodes(world, ctx, scout);
  grantPartialWork(world, ctx, scout, share);
  if (scoutSightBonusNodes(world, ctx, scout) !== before) world.mut(scout, Settler);
}

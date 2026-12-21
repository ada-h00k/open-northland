import type { ContentSet } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import { entityById, systems, TICKS_PER_MINUTE, type WorldSnapshot } from '@open-northland/sim';
import {
  buildingTypeOf,
  customRulesIn,
  practisingNow,
  settlerExperienceOf,
  settlerJobType,
  settlerPracticeOf,
  settlerTribeOf,
} from '@open-northland/world/game/snapshot/index';

/** The school dialog's "Hone craft" row: who may start a practice session at the house now, and why
 *  nobody may while that list is empty. */
export interface PracticeOffer {
  readonly pupils: readonly number[];
  readonly reason: string | undefined;
}

/**
 * The practice row `house` offers `students`, read through the sim's own gate at the snapshot's tick;
 * undefined when none of their nations practises in that house, so the dialog shows no row. With nobody
 * able, the reason names a session already under way first, then the soonest end of a break, then a trade mastered by work, then a trade at
 * the cap, then a trade the school cannot raise.
 */
export function practiceOffer(
  content: ContentSet,
  snapshot: WorldSnapshot,
  house: number,
  students: readonly number[],
): PracticeOffer | undefined {
  const building = entityById(snapshot, house);
  const buildingType = building === undefined ? undefined : buildingTypeOf(building);
  if (buildingType === undefined) return undefined;
  const slowdown = customRulesIn(snapshot).learningSlowdownFactor;
  const pupils: number[] = [];
  let practises = false;
  let capped = false;
  let mastered = false;
  let underway = false;
  let readyAt: number | undefined;
  for (const id of students) {
    const learner = entityById(snapshot, id);
    const tribe = learner === undefined ? undefined : settlerTribeOf(learner);
    if (learner === undefined || tribe === undefined) continue;
    const progress = {
      ...settlerPracticeOf(learner.components),
      experience: settlerExperienceOf(learner.components),
    };
    const settler = { tribe, jobType: settlerJobType(learner) ?? null };
    const refusal = systems.practiceRefusal(
      content,
      settler,
      progress,
      buildingType,
      slowdown,
      snapshot.tick,
    );
    if (refusal === 'house') continue;
    practises = true;
    if (practisingNow(learner.components)) underway = true;
    else if (refusal === undefined) pupils.push(id);
    else if (refusal === 'cap') capped = true;
    else if (refusal === 'mastered') mastered = true;
    else if (refusal === 'cooldown') {
      const until = systems.practiceCoolingUntil(progress, snapshot.tick);
      if (until !== undefined) readyAt = Math.min(readyAt ?? until, until);
    }
  }
  if (!practises) return undefined;
  return {
    pupils,
    reason: pupils.length > 0 ? undefined : refusalText(underway, readyAt, mastered, capped, snapshot.tick),
  };
}

function refusalText(
  underway: boolean,
  readyAt: number | undefined,
  mastered: boolean,
  capped: boolean,
  tick: number,
): string {
  const copy = messages().hud;
  if (underway) return copy.practiceUnderway;
  if (readyAt !== undefined)
    return formatMessage(copy.practiceCooldown, { minutes: minutesUntil(readyAt, tick) });
  if (mastered) return copy.practiceMastered;
  if (capped) return formatMessage(copy.practiceCapped, { cap: systems.PRACTICE_CAP_PCT });
  return copy.practiceNoTrade;
}

/** Whole game minutes from `tick` until `readyAt`, rounded up so a break never reads as over early. */
export function minutesUntil(readyAt: number, tick: number): number {
  return Math.ceil(Math.max(0, readyAt - tick) / TICKS_PER_MINUTE);
}

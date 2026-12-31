import type { ContentSet } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import { entityById, systems, TICKS_PER_SECOND, type WorldSnapshot } from '@open-northland/sim';
import {
  buildingTypeOf,
  customRulesIn,
  practisedTradesOf,
  practisingNow,
  settlerJobType,
  settlerSkillOf,
  settlerTribeOf,
} from '@open-northland/world/game/snapshot/index';

/** The school dialog's row of the practice course: who may take it at the house now, and why nobody may
 *  while that list is empty. */
export interface PracticeOffer {
  readonly pupils: readonly number[];
  readonly reason: string | undefined;
  /** The seconds the course takes under the match's learning slowdown. */
  readonly seconds: number;
}

type Refusal = Exclude<systems.PracticeRefusal, 'house'> | 'underway';

/** What a dialog with nobody able names first when its people are refused for different reasons. */
const TOLD_FIRST: readonly Refusal[] = ['underway', 'practised', 'mastered', 'trade'];

/**
 * The practice row `house` offers `students`, read through the sim's own gate; undefined when none of their
 * nations practises in that house, so the dialog shows no row.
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
  const pupils: number[] = [];
  const refused = new Set<Refusal>();
  for (const id of students) {
    const learner = entityById(snapshot, id);
    const tribe = learner === undefined ? undefined : settlerTribeOf(learner);
    if (learner === undefined || tribe === undefined) continue;
    const { components } = learner;
    const progress = { practised: practisedTradesOf(components), skill: settlerSkillOf(components) };
    const settler = { tribe, jobType: settlerJobType(learner) ?? null };
    const refusal = systems.practiceRefusal(content, settler, progress, buildingType);
    if (refusal === 'house') continue;
    if (practisingNow(components)) refused.add('underway');
    else if (refusal === undefined) pupils.push(id);
    else refused.add(refusal);
  }
  const seconds =
    (systems.PRACTICE_COURSE_TICKS * customRulesIn(snapshot).learningSlowdownFactor) / TICKS_PER_SECOND;
  if (pupils.length > 0) return { pupils, reason: undefined, seconds };
  const told = TOLD_FIRST.find((refusal) => refused.has(refusal));
  return told === undefined ? undefined : { pupils, reason: refusalText(told), seconds };
}

function refusalText(refusal: Refusal): string {
  const copy = messages().hud;
  switch (refusal) {
    case 'underway':
      return copy.practiceUnderway;
    case 'practised':
      return copy.practiceTaken;
    case 'mastered':
      return copy.practiceMastered;
    case 'trade':
      return copy.practiceNoTrade;
  }
}

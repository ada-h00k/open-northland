import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { type CombatTarget, targetName } from '../combat.js';
import { shownJobName } from '../entry-blocks.js';
import type { DifferenceSubject } from './model.js';

/** What a rule applies to where that has no page of its own: a march, a drill. */
export const plainSubject = (text: string): DifferenceSubject => ({ text, entry: null });

export function goodSubject(base: KnowledgeBase, goodType: number): DifferenceSubject {
  const good = base.goodByType.get(goodType);
  return good === undefined
    ? { text: String(goodType), entry: null }
    : { text: good.name, entry: { kind: 'good', id: good.id } };
}

export function jobSubject(base: KnowledgeBase, jobType: number): DifferenceSubject {
  const job = base.jobByType.get(jobType);
  return job === undefined
    ? { text: String(jobType), entry: null }
    : { text: shownJobName(job), entry: { kind: 'job', id: job.id } };
}

export function houseSubject(base: KnowledgeBase, houseType: number): DifferenceSubject {
  const house = base.buildingByType.get(houseType);
  return house === undefined
    ? { text: String(houseType), entry: null }
    : { text: house.name, entry: { kind: 'building', id: house.id } };
}

/** What a blow lands on: the armour a person wears, or the target by name. */
export function armourSubject(base: KnowledgeBase, target: CombatTarget): DifferenceSubject {
  const good = target.good === null ? undefined : base.goodById.get(target.good);
  return good === undefined
    ? { text: targetName(target), entry: null }
    : { text: good.name, entry: { kind: 'good', id: good.id } };
}

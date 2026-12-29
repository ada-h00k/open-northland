import { isCivilianJob } from '@open-northland/content/catalog/jobs';
import { countedBy, indexesOf, type WorldSnapshot } from '@open-northland/sim';
import {
  assistantBarracksOf,
  isAdult,
  isFemale,
  ownerPlayerOf,
  type SnapshotEntity,
  settlerJobType,
  trainingHouseOf,
} from '@open-northland/world/game/snapshot/index';

/** A settler the player sent to a school or barracks keeps its trade until the course ends, but is spoken
 *  for. A drill the assistant booked does not count, so the player can still pick him and send him elsewhere
 *  until he enlists. */
export function outsidePlayerCourse(ent: SnapshotEntity): boolean {
  const house = trainingHouseOf(ent);
  return house === undefined || house === assistantBarracksOf(ent);
}

const CIVILIANS_ON_COURSE = countedBy(
  (e) =>
    !outsidePlayerCourse(e) && isAdult(e) && !isFemale(e) && isCivilianJob(settlerJobType(e) ?? null)
      ? ownerPlayerOf(e)
      : undefined,
  'civilians on a course by owner',
  {
    values: ['Owner', 'Settler', 'TrainingOrder', 'AssistantRecruit'],
    presence: ['Age', 'Female'],
  },
);

/** `player`'s men without a trade that a course the player sent them to already claims: the civilians the
 *  "next civilian" key steps over. */
export function civiliansOnCourse(snapshot: WorldSnapshot, player: number): number {
  return indexesOf(snapshot).get(CIVILIANS_ON_COURSE).get(player) ?? 0;
}

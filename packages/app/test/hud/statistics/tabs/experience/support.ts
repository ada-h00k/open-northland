import type { ContentSet, HumanJobExperienceType } from '@open-northland/data';
import { sandboxContent } from '@open-northland/world/game/sandbox/index';

const base = sandboxContent();
const jobOf = (id: string): number => base.jobs.find((job) => job.id === id)?.typeId ?? -1;
const WOOD_GOOD = base.goods.find((good) => good.id === 'wood')?.typeId ?? -1;

function track(typeId: number, id: string, job: string, goodTypes: number[] = []): HumanJobExperienceType {
  return { typeId, id, jobType: jobOf(job), goodTypes, experienceFactor: 100, baseRepeatCounter: 10 };
}

export const BUILDER = track(1, 'builder_general', 'builder');
export const WOOD = track(2, 'collector_wood', 'collector', [WOOD_GOOD]);
export const JOINER = track(3, 'carpenter_general', 'joiner');
/** A trade whose experience no work reads. */
export const CARRIER = track(4, 'carrier_general', 'carrier');

/** The sandbox content with four of the real content's tracks. */
export const experienceContent: ContentSet = { ...base, jobExperience: [BUILDER, WOOD, JOINER, CARRIER] };

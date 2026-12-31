import { BYZANTINE } from '@open-northland/content/catalog/civilizations';
import { BUILDING_SCHOOL } from '@open-northland/content/catalog/ids/index';
import { JOB_COLLECTOR, JOB_SOLDIER_UNARMED } from '@open-northland/content/catalog/jobs';
import { messages } from '@open-northland/i18n';
import { systems, TICKS_PER_SECOND } from '@open-northland/sim';
import { sandboxContent } from '@open-northland/world/game/sandbox/index';
import { describe, expect, it } from 'vitest';
import { snapshotOf } from '../../../../../world/test/support/snapshot.js';
import { practiceOffer } from '../../../../src/view/unit-controls/panels/school-practice.js';

const VIKING = 1;
const SCHOOL = 100;
const COURSE_SECONDS = systems.PRACTICE_COURSE_TICKS / TICKS_PER_SECOND;

/** A school and one settler per entry, numbered from 1, each with the given trade, nation and learning. */
function offerFor(
  people: readonly {
    readonly tribe?: number;
    readonly jobType?: number;
    readonly practised?: boolean;
    readonly workXp?: number;
    readonly atCourse?: boolean;
  }[],
) {
  const content = sandboxContent();
  const track = content.jobExperience.find((row) => row.jobType === JOB_COLLECTOR);
  if (track === undefined) throw new Error('the collector needs a track');
  const settlers = people.map((p, i) => ({
    id: i + 1,
    components: {
      Settler: { tribe: p.tribe ?? BYZANTINE, jobType: p.jobType ?? JOB_COLLECTOR },
      Owner: { player: 0 },
      SettlerProgress: {
        skill: p.workXp === undefined ? [] : [[track.typeId, p.workXp]],
        ...(p.practised === true ? { practised: [p.jobType ?? JOB_COLLECTOR] } : {}),
      },
      ...(p.atCourse === true
        ? { TrainingOrder: { lesson: { kind: 'practice', typeId: p.jobType ?? JOB_COLLECTOR } } }
        : {}),
    },
  }));
  const school = {
    id: SCHOOL,
    components: { Building: { buildingType: BUILDING_SCHOOL }, Owner: { player: 0 } },
  };
  const snapshot = snapshotOf([...settlers, school]);
  return practiceOffer(
    content,
    snapshot,
    SCHOOL,
    settlers.map((s) => s.id),
  );
}

describe('the school dialog practice row', () => {
  it('is not offered to a nation that does not practise at the school', () => {
    expect(offerFor([{ tribe: VIKING }])).toBeUndefined();
  });

  it('sends only the settlers who may take the course', () => {
    expect(offerFor([{}, { practised: true }, { tribe: VIKING }])).toEqual({
      pupils: [1],
      reason: undefined,
      seconds: COURSE_SECONDS,
    });
  });

  it('names a course under way first, then one already served, a mastered trade and one without experience', () => {
    const copy = messages().hud;
    const full = systems.EXPERIENCE_MASTERY_XP;
    const soldier = { jobType: JOB_SOLDIER_UNARMED };
    expect(offerFor([{ practised: true }, { atCourse: true }])?.reason).toBe(copy.practiceUnderway);
    expect(offerFor([{ workXp: full }, { practised: true }])).toEqual({
      pupils: [],
      reason: copy.practiceTaken,
      seconds: COURSE_SECONDS,
    });
    expect(offerFor([soldier, { workXp: full }])?.reason).toBe(copy.practiceMastered);
    expect(offerFor([soldier])?.reason).toBe(copy.practiceNoTrade);
    expect(offerFor([{ workXp: full - 1 }])?.pupils).toEqual([1]);
  });
});

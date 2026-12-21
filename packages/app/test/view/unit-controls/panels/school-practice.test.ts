import { BYZANTINE } from '@open-northland/content/catalog/civilizations';
import { BUILDING_SCHOOL } from '@open-northland/content/catalog/ids/index';
import { JOB_CARRIER, JOB_COLLECTOR } from '@open-northland/content/catalog/jobs';
import { formatMessage, messages } from '@open-northland/i18n';
import { systems, TICKS_PER_MINUTE } from '@open-northland/sim';
import { sandboxContent } from '@open-northland/world/game/sandbox/index';
import { describe, expect, it } from 'vitest';
import { snapshotOf } from '../../../../../world/test/support/snapshot.js';
import { practiceOffer } from '../../../../src/view/unit-controls/panels/school-practice.js';

const VIKING = 1;
const SCHOOL = 100;
const TICK = 1000;
const PERCENT = 100;
const CAP_POINTS = Math.ceil((systems.PRACTICE_CAP_PCT * systems.PRACTICE_POINTS_TO_MASTERY) / PERCENT);

/** A school and one settler per entry, numbered from 1, each with the given trade, nation and practice. */
function offerFor(
  people: readonly {
    readonly tribe?: number;
    readonly jobType?: number;
    readonly points?: number;
    readonly readyAt?: number;
    readonly workXp?: number;
    readonly inSession?: boolean;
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
        experience: p.workXp === undefined ? [] : [[track.typeId, p.workXp]],
        ...(p.points === undefined ? {} : { practice: [[p.jobType ?? JOB_COLLECTOR, p.points]] }),
        ...(p.readyAt === undefined ? {} : { practiceReadyAt: p.readyAt }),
      },
      ...(p.inSession === true
        ? {
            TrainingOrder: {
              lesson: { kind: 'practice', typeId: p.jobType ?? JOB_COLLECTOR, untilPoints: 1 },
            },
          }
        : {}),
    },
  }));
  const school = {
    id: SCHOOL,
    components: { Building: { buildingType: BUILDING_SCHOOL }, Owner: { player: 0 } },
  };
  const snapshot = snapshotOf([...settlers, school], TICK);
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

  it('sends only the settlers who may practise now', () => {
    expect(offerFor([{}, { points: CAP_POINTS }, { tribe: VIKING }])).toEqual({
      pupils: [1],
      reason: undefined,
    });
  });

  it('names a session under way, then the soonest end of a break, before a mastered, capped or practice-less trade', () => {
    const copy = messages().hud;
    const inBreak = TICK + TICKS_PER_MINUTE;
    expect(offerFor([{ readyAt: inBreak, inSession: true }, { readyAt: inBreak }])?.reason).toBe(
      copy.practiceUnderway,
    );
    expect(
      offerFor([
        { readyAt: TICK + 2 * TICKS_PER_MINUTE + 1 },
        { readyAt: TICK + TICKS_PER_MINUTE },
        { points: CAP_POINTS },
      ]),
    ).toEqual({ pupils: [], reason: formatMessage(copy.practiceCooldown, { minutes: 1 }) });
    expect(offerFor([{ points: CAP_POINTS }, { jobType: JOB_CARRIER }])?.reason).toBe(
      formatMessage(copy.practiceCapped, { cap: systems.PRACTICE_CAP_PCT }),
    );
    expect(offerFor([{ jobType: JOB_CARRIER }])?.reason).toBe(copy.practiceNoTrade);
    const master = systems.EXPERIENCE_MASTERY_XP;
    expect(offerFor([{ workXp: master }, { points: CAP_POINTS }])?.reason).toBe(copy.practiceMastered);
    expect(offerFor([{ workXp: master - 1 }])?.pupils).toEqual([1]);
  });
});

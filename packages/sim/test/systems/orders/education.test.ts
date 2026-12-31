import { parseContentSet } from '@open-northland/data';
import { expect, it } from 'vitest';
import { knowsCourse, schoolCoursePoints, schoolLessonTicks } from '../../../src/systems/orders/education.js';
import { playedIdentity } from '../../../src/systems/readviews/index.js';
import { EXERCISE_ATOMIC_ID } from '../../../src/systems/settlers/atomics/start.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { testContent } from '../../fixtures/content.js';
import { BREEDER, COW_GOOD, FULL_MIXED_HERD, livestockContent } from '../livestock/support.js';

const TRIBE = 1;
const CIVILIST = 6;
const WOODCUTTER = 1;
const CARPENTER = 2;
const PLANK = 2;
const SHIP = 9;
const TRADE_POINTS = 10;
const SHIP_POINTS = 30;
const LOG = 3;
const ORE = 7;
const ORE_POINTS = 10;
const GET_TRAINING = 29;
const CLIP_TICKS = 28;
const TRAINING_EXPERIENCE_TYPE = 77;
const NO_SLOWDOWN = 1;
const SHIP_WORKS = 30;
/** A counter no track record backs, so its points are works. */
const UNTRACKED_COUNTER = 98;

function content() {
  const base = testContent();
  return parseContentSet(
    withLooks({
      ...base,
      atomicAnimations: [
        ...base.atomicAnimations,
        {
          id: 'exercise',
          name: 'exercise',
          length: CLIP_TICKS,
          events: [{ at: 22, type: GET_TRAINING, value: 1 }],
        },
      ],
      tribes: base.tribes.map((t) => ({
        ...t,
        atomicBindings: [
          ...t.atomicBindings,
          { jobType: CIVILIST, atomicId: EXERCISE_ATOMIC_ID, animation: 'exercise' },
        ],
        jobEnables: [
          { jobType: CARPENTER, kind: 'good', targetId: PLANK },
          { jobType: CARPENTER, kind: 'good', targetId: SHIP },
          { jobType: WOODCUTTER, kind: 'good', targetId: LOG },
          { jobType: WOODCUTTER, kind: 'good', targetId: ORE },
        ],
        jobRequirements: [
          {
            target: 'job',
            targetId: CARPENTER,
            requirement: 'train',
            amount: TRADE_POINTS,
            experienceTypes: [TRAINING_EXPERIENCE_TYPE],
          },
          {
            target: 'good',
            targetId: SHIP,
            requirement: 'train',
            amount: SHIP_POINTS,
            experienceTypes: [TRAINING_EXPERIENCE_TYPE],
          },
          {
            target: 'good',
            targetId: ORE,
            requirement: 'train',
            amount: ORE_POINTS,
            experienceTypes: [TRAINING_EXPERIENCE_TYPE],
          },
        ],
      })),
    }),
  );
}

it('charges a course its trade and its good, whether or not the pupil holds the trade', () => {
  const c = content();
  expect(schoolCoursePoints(c, TRIBE, 'job', CARPENTER, null)).toBe(TRADE_POINTS);
  expect(schoolCoursePoints(c, TRIBE, 'good', PLANK, null)).toBe(TRADE_POINTS);
  expect(schoolCoursePoints(c, TRIBE, 'good', SHIP, null)).toBe(TRADE_POINTS + SHIP_POINTS);
  expect(schoolCoursePoints(c, TRIBE, 'good', SHIP, CARPENTER)).toBe(TRADE_POINTS + SHIP_POINTS);
});

it('holds no course in a good that would cost nothing', () => {
  expect(schoolCoursePoints(content(), TRIBE, 'good', ORE, null)).toBe(ORE_POINTS);
  expect(schoolCoursePoints(content(), TRIBE, 'good', LOG, null)).toBeUndefined();
});

it('ends a course on the repetition after its points are earned', () => {
  const pupil = playedIdentity(TRIBE, CIVILIST);
  expect(schoolLessonTicks(content(), pupil, TRADE_POINTS)).toBe((TRADE_POINTS + 1) * CLIP_TICKS);
  expect(schoolLessonTicks(content(), pupil, 0)).toBe(CLIP_TICKS);
});

it('counts a good without a lesson as known with its trade, and a taught good only once learned', () => {
  const c = content();
  const knows = (jobType: number, taught: readonly number[], good: number): boolean => {
    const pupil = { tribe: TRIBE, jobType, learned: { job: [], good: taught }, experience: new Map() };
    return knowsCourse(c, pupil, 'good', good, NO_SLOWDOWN);
  };
  expect(knows(CARPENTER, [], PLANK)).toBe(true);
  expect(knows(CARPENTER, [], SHIP)).toBe(false);
  expect(knows(WOODCUTTER, [], PLANK)).toBe(false);
  expect(knows(CARPENTER, [SHIP], SHIP)).toBe(true);
});

it('counts a course as known once its works are done', () => {
  const base = content();
  const c = {
    ...base,
    tribes: base.tribes.map((tribe) => ({
      ...tribe,
      jobRequirements: [
        ...tribe.jobRequirements,
        {
          target: 'good' as const,
          targetId: SHIP,
          requirement: 'need' as const,
          amount: SHIP_WORKS,
          experienceTypes: [UNTRACKED_COUNTER],
        },
      ],
    })),
  };
  const carpenterWith = (works: number) => ({
    tribe: TRIBE,
    jobType: CARPENTER,
    learned: undefined,
    experience: new Map([[UNTRACKED_COUNTER, works]]),
  });
  expect(knowsCourse(c, carpenterWith(SHIP_WORKS), 'good', SHIP, NO_SLOWDOWN)).toBe(true);
  expect(knowsCourse(c, carpenterWith(SHIP_WORKS - 1), 'good', SHIP, NO_SLOWDOWN)).toBe(false);
  expect(knowsCourse(c, carpenterWith(SHIP_WORKS), 'good', SHIP, 2 * NO_SLOWDOWN)).toBe(false);
});

it('teaches the breeder his trade alone where one feeding breeds every species', () => {
  const taught = (mixedHerd: boolean): number | undefined => {
    const base = livestockContent(mixedHerd ? { mixedHerd: FULL_MIXED_HERD } : {});
    const tribes = base.tribes.map((t) => ({
      ...t,
      jobEnables: [{ jobType: BREEDER, kind: 'good' as const, targetId: COW_GOOD }],
      jobRequirements: [
        {
          target: 'job' as const,
          targetId: BREEDER,
          requirement: 'train' as const,
          amount: TRADE_POINTS,
          experienceTypes: [TRAINING_EXPERIENCE_TYPE],
        },
      ],
    }));
    return schoolCoursePoints({ ...base, tribes }, TRIBE, 'good', COW_GOOD, null);
  };
  expect(taught(false)).toBe(TRADE_POINTS);
  expect(taught(true)).toBeUndefined();
});

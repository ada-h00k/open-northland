import { type ContentSet, parseContentSet } from '@open-northland/data';
import { aiContent } from './ai-content.js';
import { withLooks } from './content/looks.js';

/** The shared pair's lower tower, which rises to the fixture's `tower_01`, and the tower without levels. */
export const LOWER_TOWER_TYPE = 40;
export const UPPER_TOWER_TYPE = 15;
export const SINGLE_TOWER_TYPE = 68;
/** The posts of the tower without levels, between the shared pair's. */
export const SINGLE_TOWER_ARCHERS = 5;
/** What each tower shelters on alarm: the upper one more than the single one, so that a share of it shows. */
const LOWER_GARRISON = 10;
export const UPPER_GARRISON = 20;
export const SINGLE_GARRISON = 15;

const VIKING = 1;
const BOWMAN = 40;
const CARRIER = 24;
/** A trade nobody follows at the start, which the upper tower waits for. */
export const UPPER_TOWER_JOB = 19;
/** A track nobody has worked on, so that trade stays undiscovered while the progression runs. */
const UPPER_TOWER_TRACK = 4;

/** `base` with both kinds of tower. */
export function towerContent(base: ContentSet = aiContent()): ContentSet {
  const upper = base.buildings.find((b) => b.typeId === UPPER_TOWER_TYPE);
  if (upper === undefined) throw new Error('setup: the fixture has no upper tower');
  return parseContentSet(
    withLooks({
      ...base,
      buildings: [
        ...base.buildings.map((b) => (b === upper ? { ...b, shelterCapacity: UPPER_GARRISON } : b)),
        {
          ...upper,
          typeId: LOWER_TOWER_TYPE,
          id: 'tower_00',
          upgradeTarget: UPPER_TOWER_TYPE,
          shelterCapacity: LOWER_GARRISON,
        },
        {
          ...upper,
          typeId: SINGLE_TOWER_TYPE,
          id: 'tower',
          shelterCapacity: SINGLE_GARRISON,
          workers: [
            { jobType: BOWMAN, count: SINGLE_TOWER_ARCHERS },
            { jobType: CARRIER, count: 4 },
          ],
        },
      ],
    }),
  );
}

/** The level above the upper tower that one nation of the content has. */
export const TOP_TOWER_TYPE = 69;
const TOP_GARRISON = 30;

/** {@link towerContent} where the upper tower rises once more. */
export function topTowerContent(): ContentSet {
  const content = towerContent();
  return parseContentSet(
    withLooks({
      ...content,
      buildings: content.buildings.flatMap((b) =>
        b.typeId === UPPER_TOWER_TYPE
          ? [
              { ...b, upgradeTarget: TOP_TOWER_TYPE },
              { ...b, typeId: TOP_TOWER_TYPE, id: 'tower_02', shelterCapacity: TOP_GARRISON },
            ]
          : [b],
      ),
    }),
  );
}

/** {@link towerContent} whose nation raises the tower without levels, which stands in for the shared pair, and
 *  only keeps those two. */
export function singleTowerContent(base?: ContentSet): ContentSet {
  const content = towerContent(base);
  const kept = [LOWER_TOWER_TYPE, UPPER_TOWER_TYPE];
  return parseContentSet({
    ...content,
    buildings: content.buildings.map((b) =>
      b.typeId === SINGLE_TOWER_TYPE ? { ...b, standsInFor: kept } : b,
    ),
    tribes: content.tribes.map((tribe) =>
      tribe.typeId !== VIKING
        ? tribe
        : {
            ...tribe,
            permissions: {
              job: content.jobs.map((job) => job.typeId),
              good: content.goods.map((good) => good.typeId),
              house: content.buildings.map((b) => b.typeId).filter((type) => !kept.includes(type)),
            },
            technology: {
              houses: [
                { house: LOWER_TOWER_TYPE, jobs: [], goods: [] },
                { house: UPPER_TOWER_TYPE, jobs: [UPPER_TOWER_JOB], goods: [] },
                { house: SINGLE_TOWER_TYPE, jobs: [], goods: [] },
              ],
            },
            jobRequirements: [
              ...tribe.jobRequirements,
              {
                requirement: 'need',
                target: 'job',
                targetId: UPPER_TOWER_JOB,
                amount: 1,
                experienceTypes: [UPPER_TOWER_TRACK],
              },
            ],
          },
    ),
  });
}

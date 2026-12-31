import { type ContentSet, FIGHT_EXPERIENCE_FULL, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { CIVILIST_JOB } from '../../../src/core/content-index/jobs.js';
import { experiencePercent } from '../../../src/systems/progression/bonus.js';
import { EXPERIENCE_MASTERY_XP } from '../../../src/systems/progression/experience.js';
import {
  FIGHT_EXPERIENCE_TYPE,
  fightUnitsOfPoints,
  PRACTICE_POINTS_TO_MASTERY,
  type RaiseTaker,
  underExperienceLimit,
} from '../../../src/systems/progression/index.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { testContent } from '../../fixtures/content.js';
import { HOUSE_GAME } from '../../fixtures/hunter-house.js';

/** Fixture jobs and tracks: the woodcutter's wood track, and the general one of the other trades. */
const WOODCUTTER = 1;
const CARPENTER = 2;
const SOLDIER = 31;
const HUNTER = 15;
const CARRIER = 24;
const TRADER = 25;
const WOOD = 1;
const WOOD_TRACK = 1;
const CARPENTER_TRACK = 3;
const HUNTER_TRACK = 37;
const CARRIER_TRACK = 6;
const TRADER_TRACK = 63;
const HEADQUARTERS = 1;
const HUT = 2;
/** An atomic whose clip counts no strokes. */
const PICKUP_ATOMIC = 22;
const VIKING = 1;
const FULL_PCT = 100;
const MASTER_NATION_PCT = 125;
const NO_SLOWDOWN = 1;

/** The least raw XP whose percent is at least `pct`. */
function xpFor(pct: number): number {
  let xp = 0;
  while (experiencePercent(xp) < pct) xp++;
  return xp;
}

function under(taker: Partial<RaiseTaker>, limit: number, content: ContentSet = testContent()): boolean {
  const novice = {
    tribe: VIKING,
    jobType: CARPENTER,
    progress: { experience: new Map() },
    counters: undefined,
    workplaceType: undefined,
  };
  return underExperienceLimit(content, { ...novice, ...taker }, limit, NO_SLOWDOWN);
}

const skilled = (track: number, xp: number) => ({ experience: new Map(), skill: new Map([[track, xp]]) });

describe("the assistant's experience limit", () => {
  it('stops a worker at the percent his trade reads', () => {
    const at = xpFor(80);
    expect(under({}, 80)).toBe(true);
    expect(under({ progress: skilled(CARPENTER_TRACK, at - 1) }, 80)).toBe(true);
    expect(under({ progress: skilled(CARPENTER_TRACK, at) }, 80)).toBe(false);
    expect(under({ progress: skilled(CARPENTER_TRACK, at) }, 90)).toBe(true);
  });

  it('counts the practice his panel adds', () => {
    const practice = new Map([[CARPENTER, PRACTICE_POINTS_TO_MASTERY / 2]]);
    const progress = { ...skilled(CARPENTER_TRACK, xpFor(40)), practice };
    expect(under({ progress }, 90)).toBe(false);
    expect(under({ progress }, 91)).toBe(true);
  });

  it('leaves out the track of a good a gatherer is set not to gather', () => {
    const cutter = { jobType: WOODCUTTER, progress: skilled(WOOD_TRACK, EXPERIENCE_MASTERY_XP) };
    expect(under(cutter, 80)).toBe(false);
    expect(under({ ...cutter, counters: { counters: [[WOOD, 0]], cursor: 0 } }, 80)).toBe(true);
  });

  it('stops a fighter by his fight experience alone', () => {
    const fighter = (points: number): Partial<RaiseTaker> => ({
      jobType: SOLDIER,
      progress: {
        experience: new Map([[FIGHT_EXPERIENCE_TYPE.PERSONAL, fightUnitsOfPoints(points)]]),
        skill: new Map([[CARPENTER_TRACK, EXPERIENCE_MASTERY_XP]]),
      },
    });
    expect(under(fighter(79), 80)).toBe(true);
    expect(under(fighter(80), 80)).toBe(false);
  });

  it('at 100 stops only those it can neither teach nor help as a tool', () => {
    const master = { progress: skilled(CARPENTER_TRACK, EXPERIENCE_MASTERY_XP) };
    expect(under(master, FULL_PCT)).toBe(true);
    expect(under(master, FULL_PCT - 1)).toBe(false);
    for (const [jobType, track] of [
      [CARRIER, CARRIER_TRACK],
      [TRADER, TRADER_TRACK],
      [HUNTER, HUNTER_TRACK],
    ] as const) {
      expect(under({ jobType, progress: skilled(track, EXPERIENCE_MASTERY_XP - 1) }, FULL_PCT)).toBe(true);
      expect(under({ jobType, progress: skilled(track, EXPERIENCE_MASTERY_XP) }, FULL_PCT)).toBe(false);
    }
    // In a hunters' house he dresses his kills, as craftsmen work a recipe; elsewhere a post changes nothing.
    const base = testContent();
    const content: ContentSet = {
      ...base,
      buildings: base.buildings.map((b) => (b.typeId === HUT ? { ...b, game: HOUSE_GAME } : b)),
    };
    const hunter = { jobType: HUNTER, progress: skilled(HUNTER_TRACK, EXPERIENCE_MASTERY_XP) };
    expect(under({ ...hunter, workplaceType: HUT }, FULL_PCT, content)).toBe(true);
    expect(under({ ...hunter, workplaceType: HEADQUARTERS }, FULL_PCT, content)).toBe(false);
    const fighter = (points: number): Partial<RaiseTaker> => ({
      jobType: SOLDIER,
      progress: { experience: new Map([[FIGHT_EXPERIENCE_TYPE.PERSONAL, fightUnitsOfPoints(points)]]) },
    });
    expect(under(fighter(FIGHT_EXPERIENCE_FULL - 1), FULL_PCT)).toBe(true);
    expect(under(fighter(FIGHT_EXPERIENCE_FULL), FULL_PCT)).toBe(false);
  });

  it('at 100 stops a full gatherer held to goods he picks up whole', () => {
    const base = testContent();
    const PICKED = 2;
    const PICKED_TRACK = 170;
    const wood = base.jobExperience.find((t) => t.typeId === WOOD_TRACK);
    if (wood === undefined) throw new Error('expected the wood track');
    const content: ContentSet = {
      ...base,
      goods: base.goods.map((g) =>
        g.typeId === PICKED ? { ...g, atomics: { ...g.atomics, harvest: PICKUP_ATOMIC } } : g,
      ),
      jobExperience: [...base.jobExperience, { ...wood, typeId: PICKED_TRACK, goodTypes: [PICKED] }],
    };
    const gatherer = (xp: number) => ({ jobType: WOODCUTTER, progress: skilled(PICKED_TRACK, xp) });
    const noWood = { counters: { counters: [[WOOD, 0]], cursor: 0 } } as const;
    expect(under(gatherer(EXPERIENCE_MASTERY_XP), FULL_PCT, content)).toBe(true);
    expect(under({ ...gatherer(EXPERIENCE_MASTERY_XP), ...noWood }, FULL_PCT, content)).toBe(false);
    expect(under({ ...gatherer(EXPERIENCE_MASTERY_XP - 1), ...noWood }, FULL_PCT, content)).toBe(true);
  });

  it('reads a nation that learns past 100 by its own percent', () => {
    const base = testContent();
    const content = parseContentSet(
      withLooks({
        ...base,
        tribes: base.tribes.map((tribe) =>
          tribe.typeId === VIKING
            ? { ...tribe, nation: { experienceMaxPct: { [CARPENTER]: MASTER_NATION_PCT } } }
            : tribe,
        ),
      }),
    );
    const at = { progress: skilled(CARPENTER_TRACK, xpFor(80)) };
    expect(under(at, 90)).toBe(true);
    expect(under(at, 90, content)).toBe(false);
  });

  it('knows no limit for a man without a trade', () => {
    const progress = skilled(CARPENTER_TRACK, EXPERIENCE_MASTERY_XP);
    expect(under({ jobType: CIVILIST_JOB, progress }, 1)).toBe(true);
  });
});

import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { SettlerProgress } from '../../../src/components/index.js';
import { Simulation } from '../../../src/index.js';
import {
  EXPERIENCE_MASTERY_XP,
  experiencePercent,
  jobExperiencePercent,
  raisedPiecesPct,
} from '../../../src/systems/progression/index.js';
import { withNationTraits } from '../../fixtures/content/nation.js';
import { carryParchment, withParchment } from '../../fixtures/content/parchment.js';
import { testContent } from '../../fixtures/content.js';
import { setTrackXp } from '../../fixtures/skill.js';
import { CARPENTER, ctxOf, PLANK, sawmill } from '../economy/production/system/support.js';

/** The tribe the sawmill fixture spawns its carpenter as. */
const OPERATOR_TRIBE = 1;
const CARPENTER_GENERAL_TRACK = 3;
const COMMON_MAX_PCT = 100;
const RAISED_MAX_PCT = 125;

function raisedCarpenterContent(): ContentSet {
  return withNationTraits(testContent(), OPERATOR_TRIBE, {
    experienceMaxPct: { [CARPENTER]: RAISED_MAX_PCT },
  });
}

describe('experiencePercent up to a raised most', () => {
  it('reads a quarter more than the common one all the way, whole at mastery', () => {
    const readAt = (share: number) => {
      const xp = share * EXPERIENCE_MASTERY_XP;
      return [experiencePercent(xp), experiencePercent(xp, RAISED_MAX_PCT)];
    };
    expect([0, 0.2, 0.4, 0.8, 1, 2].map(readAt)).toEqual([
      [0, 0],
      [28, 35],
      [52, 65],
      [88, 110],
      [100, 125],
      [100, 125],
    ]);
    expect(experiencePercent(EXPERIENCE_MASTERY_XP, RAISED_MAX_PCT)).toBe(RAISED_MAX_PCT);
    expect(experiencePercent(EXPERIENCE_MASTERY_XP - 1, RAISED_MAX_PCT)).toBeLessThan(RAISED_MAX_PCT);
  });
});

describe('jobExperiencePercent', () => {
  it("reads the track up to the most of the worker's nation, leaving the stored XP", () => {
    const sim = new Simulation({ seed: 1, content: raisedCarpenterContent() });
    const { worker } = sawmill(sim, []);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    setTrackXp(sim.world, worker, CARPENTER_GENERAL_TRACK, EXPERIENCE_MASTERY_XP);
    expect(experiencePercent(EXPERIENCE_MASTERY_XP)).toBe(COMMON_MAX_PCT);
    expect(jobExperiencePercent(sim.world, ctxOf(sim), worker, PLANK)).toBe(RAISED_MAX_PCT);
    expect(sim.world.get(worker, SettlerProgress).experience.get(CARPENTER_GENERAL_TRACK)).toBe(
      EXPERIENCE_MASTERY_XP,
    );
  });
});

describe('raisedPiecesPct', () => {
  it('pays only one who carries a parchment and reads the most of his nation', () => {
    const BONUS_PCT = 20;
    const sim = new Simulation({ seed: 1, content: withParchment(raisedCarpenterContent(), 100, BONUS_PCT) });
    const { worker } = sawmill(sim, []);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    const paid = () => raisedPiecesPct(sim.world, ctxOf(sim), worker, PLANK);
    setTrackXp(sim.world, worker, CARPENTER_GENERAL_TRACK, EXPERIENCE_MASTERY_XP);
    expect(paid()).toBe(0);
    carryParchment(sim, worker);
    expect(paid()).toBe(BONUS_PCT);
    setTrackXp(sim.world, worker, CARPENTER_GENERAL_TRACK, EXPERIENCE_MASTERY_XP - 1);
    expect(paid()).toBe(0);
  });
});

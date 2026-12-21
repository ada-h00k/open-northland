import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { SettlerProgress } from '../../../src/components/index.js';
import { Simulation } from '../../../src/index.js';
import { experiencePercent, jobExperiencePercent } from '../../../src/systems/progression/index.js';
import { withNationTraits } from '../../fixtures/content/nation.js';
import { testContent } from '../../fixtures/content.js';
import { setTrackXp } from '../../fixtures/skill.js';
import { CARPENTER, ctxOf, PLANK, sawmill } from '../economy/production/system/support.js';

/** The tribe the sawmill fixture spawns its carpenter as. */
const OPERATOR_TRIBE = 1;
const CARPENTER_GENERAL_TRACK = 3;
const DOUBLE_CURVE_PCT = 200;
const STORED_XP = 500;
/** {@link STORED_XP} as a 200 percent curve reads it. */
const CURVE_XP = 1000;

function fastCarpenterContent(): ContentSet {
  return withNationTraits(testContent(), OPERATOR_TRIBE, {
    experienceCurvePct: { [CARPENTER]: DOUBLE_CURVE_PCT },
  });
}

describe('jobExperiencePercent', () => {
  it("reads the track at the share the worker's nation's curve takes, leaving the stored XP", () => {
    const sim = new Simulation({ seed: 1, content: fastCarpenterContent() });
    const { worker } = sawmill(sim, []);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    setTrackXp(sim.world, worker, CARPENTER_GENERAL_TRACK, STORED_XP);
    expect(experiencePercent(CURVE_XP)).toBeGreaterThan(experiencePercent(STORED_XP));
    expect(jobExperiencePercent(sim.world, ctxOf(sim), worker, PLANK)).toBe(experiencePercent(CURVE_XP));
    expect(sim.world.get(worker, SettlerProgress).experience.get(CARPENTER_GENERAL_TRACK)).toBe(STORED_XP);
  });
});

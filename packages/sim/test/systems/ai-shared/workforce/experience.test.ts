import { DEFENCE_TRACK } from '@open-northland/data';
import { expect, it } from 'vitest';
import { SettlerProgress } from '../../../../src/components/index.js';
import { Simulation } from '../../../../src/index.js';
import { tradeExperience } from '../../../../src/systems/ai-shared/workforce/experience.js';
import { FIGHT_EXPERIENCE_TYPE, fightUnitsOfPoints } from '../../../../src/systems/progression/index.js';
import { testContent } from '../../../fixtures/content.js';
import { ctxOf } from '../../../fixtures/context.js';
import { settlerAt } from '../../../fixtures/settler.js';
import { grassCellMap } from '../../../fixtures/terrain.js';

const FIGHT_POINTS = 5;
const DEFENCE_POINTS = 30;

it("counts a person's fight points towards his trade's experience, not what he learned defending", () => {
  const sim = new Simulation({ seed: 1, content: testContent(), map: grassCellMap(4, 4) });
  const e = settlerAt(sim, { jobType: null });
  sim.world.mut(e, SettlerProgress).experience = new Map([
    [FIGHT_EXPERIENCE_TYPE.PERSONAL, fightUnitsOfPoints(FIGHT_POINTS)],
    [DEFENCE_TRACK, fightUnitsOfPoints(DEFENCE_POINTS)],
  ]);
  expect(tradeExperience(sim.world, ctxOf(sim), e)).toBe(FIGHT_POINTS);
});

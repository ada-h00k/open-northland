import { expect, it } from 'vitest';
import { SettlerProgress } from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { Simulation } from '../../../../src/index.js';
import {
  builderRank,
  greenestFirst,
  postingRank,
} from '../../../../src/systems/ai-shared/workforce/experience.js';
import { EXPERIENCE_MASTERY_XP } from '../../../../src/systems/progression/index.js';
import { testContent } from '../../../fixtures/content.js';
import { ctxOf } from '../../../fixtures/context.js';
import { settlerAt } from '../../../fixtures/settler.js';
import { grassCellMap } from '../../../fixtures/terrain.js';

const BUILDER = 7;
const SMITH = 13;
const BUILDER_TRACK = 1;
const SMITH_TRACK = 28;

it('weighs what a man knows of a post against what he leaves in the trade he holds', () => {
  const base = testContent();
  const track = { goodTypes: [], experienceFactor: 100, baseRepeatCounter: 0 };
  const content = {
    ...base,
    jobExperience: [
      { ...track, typeId: BUILDER_TRACK, id: 'builder_general', jobType: BUILDER },
      { ...track, typeId: SMITH_TRACK, id: 'smith_general', jobType: SMITH },
    ],
  };
  const sim = new Simulation({ seed: 1, content, map: grassCellMap(4, 4) });
  const builder = (skill: [number, number][]) => {
    const e = settlerAt(sim, { jobType: BUILDER });
    sim.world.mut(e, SettlerProgress).skill = new Map(skill);
    return e;
  };
  const master = builder([[BUILDER_TRACK, EXPERIENCE_MASTERY_XP]]);
  const smith = builder([[SMITH_TRACK, EXPERIENCE_MASTERY_XP / 2]]);
  const green = builder([]);
  const byRank = (rank: (e: Entity) => number) => [master, smith, green].sort((a, b) => rank(b) - rank(a));
  expect(byRank(postingRank(sim.world, ctxOf(sim), SMITH))).toEqual([smith, green, master]);
  expect(byRank(builderRank(sim.world, ctxOf(sim), BUILDER))).toEqual([master, green, smith]);
  expect(greenestFirst(sim.world, ctxOf(sim), [master, smith, green])).toEqual([green, smith, master]);
});

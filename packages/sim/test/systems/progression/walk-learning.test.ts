import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { SettlerProgress, TradeRoute } from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { Simulation, TICKS_PER_MINUTE } from '../../../src/index.js';
import {
  learnFromSignpost,
  learnFromStep,
  SCOUT_SIGHT_AT_FULL_NODES,
  scoutSightBonusNodes,
  WALK_LESSON_PER_MINUTE,
} from '../../../src/systems/progression/index.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { FULL_TRADE_XP } from '../../fixtures/pair-lift.js';
import { settlerAt } from '../../fixtures/settler.js';
import { setTrackXp } from '../../fixtures/skill.js';

const SCOUT = 27;
const SCOUT_TRACK = 900;
const TRADER = 25;
const TRADER_TRACK = 63;
/** A factor-100 track's whole work. */
const WHOLE_WORK_XP = 100;
const STEP_TICKS = 6;

function walker(jobType: number): { sim: Simulation; e: Entity } {
  const base = testContent();
  const content = parseContentSet({
    ...base,
    jobExperience: [
      ...base.jobExperience,
      {
        typeId: SCOUT_TRACK,
        id: 'scout_general',
        name: 'scout general',
        jobType: SCOUT,
        experienceFactor: 100,
      },
    ],
  });
  const sim = new Simulation({ seed: 1, content });
  return { sim, e: settlerAt(sim, { jobType }) };
}

function walk(sim: Simulation, e: Entity, ticks: number): void {
  for (let walked = 0; walked < ticks; walked += STEP_TICKS)
    learnFromStep(sim.world, ctxOf(sim), e, STEP_TICKS);
}

const skillOf = (sim: Simulation, e: Entity, track: number): number =>
  sim.world.get(e, SettlerProgress).skill?.get(track) ?? 0;

describe('learning on the way', () => {
  it('teaches a scout by the minute he walks', () => {
    const { sim, e } = walker(SCOUT);
    walk(sim, e, 2 * TICKS_PER_MINUTE);
    expect(skillOf(sim, e, SCOUT_TRACK)).toBe(2 * WALK_LESSON_PER_MINUTE);
  });

  it('teaches a trader only while he has a route', () => {
    const { sim, e } = walker(TRADER);
    walk(sim, e, TICKS_PER_MINUTE);
    expect(skillOf(sim, e, TRADER_TRACK)).toBe(0);
    sim.world.add(e, TradeRoute, {
      stops: [],
      current: -1,
      offer: null,
      given: 0,
      received: 0,
      giveKeep: 0,
      takeUpTo: 0,
    });
    walk(sim, e, TICKS_PER_MINUTE);
    expect(skillOf(sim, e, TRADER_TRACK)).toBe(WALK_LESSON_PER_MINUTE);
  });

  it('pays a signpost once a minute walked, however many stand in a row', () => {
    const { sim, e } = walker(SCOUT);
    learnFromSignpost(sim.world, ctxOf(sim), e);
    expect(skillOf(sim, e, SCOUT_TRACK)).toBe(0);
    walk(sim, e, 3 * TICKS_PER_MINUTE);
    const walked = skillOf(sim, e, SCOUT_TRACK);
    for (let post = 0; post < 3; post++) learnFromSignpost(sim.world, ctxOf(sim), e);
    expect(skillOf(sim, e, SCOUT_TRACK)).toBe(walked + WHOLE_WORK_XP);
  });
});

describe('scoutSightBonusNodes', () => {
  it('grows from nothing to its most', () => {
    const { sim, e } = walker(SCOUT);
    const ctx = ctxOf(sim);
    expect(scoutSightBonusNodes(sim.world, ctx, e)).toBe(0);
    setTrackXp(sim.world, e, SCOUT_TRACK, FULL_TRADE_XP);
    expect(scoutSightBonusNodes(sim.world, ctx, e)).toBe(SCOUT_SIGHT_AT_FULL_NODES);
  });
});

import { describe, expect, it } from 'vitest';
import { ProductionBonus, SettlerProgress, Stockpile } from '../../../../../src/components/index.js';
import type { Entity } from '../../../../../src/ecs/world.js';
import { Simulation } from '../../../../../src/index.js';
import {
  EXPERIENCE_MASTERY_POINTS,
  EXPERIENCE_XP_PER_POINT,
  experienceBonusTenths,
  experiencePercent,
  OUTPUT_TENTHS_PER_UNIT,
  productionSystem,
} from '../../../../../src/systems/index.js';
import { testContent } from '../../../../fixtures/content.js';
import { nextTickCtxOf } from '../../../../fixtures/context.js';
import { CYCLE_TICKS, PLANK, SKILL_PER_BATCH, sawmill, WOOD, WOOD_TRACK, XP_PER_BATCH } from './support.js';

const CARPENTER_GENERAL_TRACK = 3; // fixture jobExperience typeId for "carpenter general" (factor 100)

describe('productionSystem grants the operator profession XP per completed batch', () => {
  it('one completed cycle accrues the carpenter general track once', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const { mill, worker } = sawmill(sim, [[WOOD, 1]]);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    for (let t = 0; t <= CYCLE_TICKS; t++) productionSystem(sim.world, nextTickCtxOf(sim));
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK)).toBe(1); // the batch really finished
    const xp = sim.world.get(worker, SettlerProgress).experience;
    expect(xp.get(CARPENTER_GENERAL_TRACK)).toBe(XP_PER_BATCH); // one batch = one experienceFactor grant
    // A short clip of one input teaches less than a standard work.
    expect(sim.world.get(worker, SettlerProgress).skill?.get(CARPENTER_GENERAL_TRACK)).toBe(SKILL_PER_BATCH);
    expect(SKILL_PER_BATCH).toBeLessThan(XP_PER_BATCH);
    // The seeded plank-gate entry and the trade's track.
    expect([...xp.keys()].sort()).toEqual([WOOD_TRACK, CARPENTER_GENERAL_TRACK]);
  });
});

describe('productionSystem accrues the experience bonus in tenths of a unit', () => {
  /** Seed the worker so the cycle's own grant lands his skill on exactly `points` curve points. */
  function seedPoints(sim: Simulation, worker: Entity, points: number): void {
    sim.world.mut(worker, SettlerProgress).skill = new Map([
      [CARPENTER_GENERAL_TRACK, points * EXPERIENCE_XP_PER_POINT - SKILL_PER_BATCH],
    ]);
  }
  const QUARTER_MASTERY = EXPERIENCE_MASTERY_POINTS / 4;
  const tenthsAt = (points: number) =>
    experienceBonusTenths(experiencePercent(points * EXPERIENCE_XP_PER_POINT));

  it('a mid-experience carpenter banks its tenths toward the next whole plank', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const { mill, worker } = sawmill(sim, [[WOOD, 1]]);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    seedPoints(sim, worker, QUARTER_MASTERY);
    for (let t = 0; t <= CYCLE_TICKS; t++) productionSystem(sim.world, nextTickCtxOf(sim));
    // The cycle's own grant lands first, so the credit is the curve at a quarter of mastery, short of a plank.
    expect(tenthsAt(QUARTER_MASTERY)).toBeLessThan(OUTPUT_TENTHS_PER_UNIT);
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK)).toBe(1); // no whole bonus unit yet
    expect(sim.world.get(mill, ProductionBonus).remainders.get(PLANK)).toBe(tenthsAt(QUARTER_MASTERY));
  });

  it('a mastered carpenter (100%) makes two and a half planks: two shelved, five tenths banked', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const { mill, worker } = sawmill(sim, [[WOOD, 1]]);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    seedPoints(sim, worker, EXPERIENCE_MASTERY_POINTS);
    for (let t = 0; t <= CYCLE_TICKS; t++) productionSystem(sim.world, nextTickCtxOf(sim));
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK)).toBe(2); // 1 base + 1 whole bonus
    expect(sim.world.get(mill, ProductionBonus).remainders.get(PLANK)).toBe(5);
  });

  it('shelves the whole bonus past the capacity when the cycle started one short of full', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    // Plank capacity is 20 (fixture sawmill): the cycle starts at 19, its base unit fills the shelf and
    // the master's fifteen tenths still land, one whole plank over the capacity.
    const { mill, worker } = sawmill(sim, [
      [WOOD, 1],
      [PLANK, 19],
    ]);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    seedPoints(sim, worker, EXPERIENCE_MASTERY_POINTS);
    for (let t = 0; t <= CYCLE_TICKS; t++) productionSystem(sim.world, nextTickCtxOf(sim));
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK)).toBe(21);
    expect(sim.world.get(mill, ProductionBonus).remainders.get(PLANK)).toBe(5);
  });
});

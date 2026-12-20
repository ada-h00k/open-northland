import { expect, it } from 'vitest';
import { setPlayerPlacementTribes } from '../../../src/components/index.js';
import { Simulation } from '../../../src/index.js';
import { trainingSeats } from '../../../src/systems/orders/training-seats.js';
import { ctxOf } from '../../fixtures/context.js';
import {
  PLAIN_TRIBE,
  PRACTICE_TRIBE,
  PRACTICE_TRIBE_SEATS,
  placeSchool,
  practiceContent,
  SCHOOL_SEATS,
} from '../../fixtures/practice.js';

const BYZANTINE_SEAT = 0;
const OTHER_SEAT = 1;

it("seats a school by its owner's tribe override, else by the house's own size", () => {
  const sim = new Simulation({ seed: 1, content: practiceContent() });
  setPlayerPlacementTribes(sim.world, sim.content, BYZANTINE_SEAT, [PRACTICE_TRIBE]);
  setPlayerPlacementTribes(sim.world, sim.content, OTHER_SEAT, [PLAIN_TRIBE]);
  const own = placeSchool(sim, BYZANTINE_SEAT, { x: 2, y: 2 });
  const other = placeSchool(sim, OTHER_SEAT, { x: 6, y: 6 });
  expect(trainingSeats(sim.world, ctxOf(sim), own)).toBe(PRACTICE_TRIBE_SEATS);
  expect(trainingSeats(sim.world, ctxOf(sim), other)).toBe(SCHOOL_SEATS);
});

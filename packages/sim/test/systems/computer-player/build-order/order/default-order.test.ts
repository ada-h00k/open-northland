import { describe, expect, it } from 'vitest';
import type { Simulation } from '../../../../../src/index.js';
import { DEFAULT_BUILD_ORDER } from '../../../../../src/systems/computer-player/build-order/order/default-order.js';
import { orderSteps } from '../../../../../src/systems/computer-player/build-order/order/entries.js';
import { placing } from '../../../../fixtures/buildings.js';
import {
  ANIMAL_FARM_TYPE,
  aiSim,
  BAKERY_TYPE,
  BREWERY_TYPE,
  ctxOf,
  husbandryContent,
  placeHq,
  SEAT,
  stepStatus,
  VIKING,
  WELL_TYPE,
} from '../../support.js';

const WELL = 'work_well_00';
/** As many wells as a grown seat raises for its other drinkers. */
const WELLS_ELSEWHERE = 15;
const AMONG_THE_WELLS = { x: 54, y: 16 };
const FAR_FROM_WELLS = [
  { x: 6, y: 16 },
  { x: 6, y: 6 },
];

/** A seat with {@link WELLS_ELSEWHERE} wells at one end of the map and a `drinker` at each of `spots`. */
function seat(drinker: number, spots: readonly { x: number; y: number }[]): Simulation {
  const WELLS_IN_ROW = 5;
  const sim = aiSim(1, husbandryContent());
  placeHq(sim);
  const wells = Array.from({ length: WELLS_ELSEWHERE }, (_, i) => ({
    buildingType: WELL_TYPE,
    x: 46 + 3 * (i % WELLS_IN_ROW),
    y: 10 + 6 * Math.floor(i / WELLS_IN_ROW),
  }));
  for (const { buildingType, ...at } of [...wells, ...spots.map((at) => ({ buildingType: drinker, ...at }))])
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, buildingType, VIKING),
      ...at,
      owner: SEAT,
      force: true,
    });
  sim.step();
  return sim;
}

/** The statuses of the steps raising a well beside `building`. */
function wellsBeside(sim: Simulation, building: string): readonly string[] {
  const steps = [...orderSteps(DEFAULT_BUILD_ORDER)].filter(
    (step) => step.kind === 'place' && step.building === WELL && step.unlessWithin?.building === building,
  );
  expect(steps.length, building).toBeGreaterThan(0);
  return [...new Set(steps.map((step) => stepStatus(sim, step, { ...ctxOf(sim), content: sim.content })))];
}

describe('the default build order', () => {
  it.each([
    ['work_bakery_00', BAKERY_TYPE],
    ['work_brewery', BREWERY_TYPE],
    ['work_animal_farm', ANIMAL_FARM_TYPE],
  ] as const)(
    'raises a well beside every %s without one in reach, however many stand elsewhere',
    (id, type) => {
      expect(wellsBeside(seat(type, [AMONG_THE_WELLS]), id)).not.toContain('unmet');
      expect(wellsBeside(seat(type, FAR_FROM_WELLS.slice(0, 1)), id)).toEqual(['unmet']);
      expect(wellsBeside(seat(type, [AMONG_THE_WELLS, ...FAR_FROM_WELLS]), id)).toEqual(['unmet']);
    },
  );
});

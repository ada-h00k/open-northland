import { describe, expect, it } from 'vitest';
import { DEFAULT_BUILD_ORDER } from '../../../../../src/systems/computer-player/build-order/order/default-order.js';

/** The wells a seat may own before a step raising one beside `building` counts as met, the lowest of them. */
function wellsCapBeside(building: string): number {
  const caps = DEFAULT_BUILD_ORDER.lines
    .flatMap(({ steps }) => steps)
    .flatMap((step) =>
      step.kind === 'place' && step.building === 'work_well_00' && step.unlessWithin?.building === building
        ? [step.count]
        : [],
    );
  expect(caps.length, building).toBeGreaterThan(0);
  return Math.min(...caps);
}

describe('the default build order', () => {
  it('gives the first brewery its well past those of the mill, the bakeries and the animal farm', () => {
    const before = ['work_mill_00', 'work_bakery_00', 'work_animal_farm'].map(wellsCapBeside);
    expect(wellsCapBeside('work_brewery')).toBeGreaterThan(Math.max(...before));
  });
});

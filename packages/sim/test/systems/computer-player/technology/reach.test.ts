import { describe, expect, it } from 'vitest';
import { setMapPermission } from '../../../../src/components/index.js';
import type { Simulation } from '../../../../src/index.js';
import type { BuildOrderEntry } from '../../../../src/systems/computer-player/index.js';
import { aiSim, ctxOf, MILLER, placeHq, SEAT, stepStatus, technologyContent, VIKING } from '../support.js';

const MILL_STEP: BuildOrderEntry = { kind: 'place', building: 'work_mill_00', count: 1 };

describe('technology reach', () => {
  it('skips a step whose discovery can never come, and waits on one that can', () => {
    const content = technologyContent();
    const sim = aiSim(1, content);
    placeHq(sim);
    sim.step();
    const ctx = { ...ctxOf(sim), content };
    // No farmer has earned the miller yet, but a farmer could: the step waits, not skipped.
    expect(stepStatus(sim, MILL_STEP, ctx)).toBe('unmet');
    banMiller(sim);
    expect(stepStatus(sim, MILL_STEP, ctx)).toBe('skip');
  });
});

function banMiller(sim: Simulation): void {
  setMapPermission(sim.world, { player: SEAT, tribe: VIKING, kind: 'job', typeId: MILLER, allowed: false });
}

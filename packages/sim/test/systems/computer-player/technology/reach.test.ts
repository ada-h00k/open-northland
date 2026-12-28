import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { setMapPermission } from '../../../../src/components/index.js';
import type { Simulation } from '../../../../src/index.js';
import type { BuildOrderEntry } from '../../../../src/systems/computer-player/index.js';
import {
  aiSim,
  ctxOf,
  FARMER_TRACK,
  MILLER,
  MILLER_GATE_REPEATS,
  placeHq,
  SEAT,
  stepStatus,
  technologyContent,
  VIKING,
} from '../support.js';

/** The miller's own track, which only a mill's work credits. */
const MILLER_TRACK = 947;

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

  it('waits on a house for works its lower trades do, and skips one whose works only it could give', () => {
    const statusWith = (track: number): string => {
      const base = technologyContent();
      const content = parseContentSet({
        ...base,
        jobExperience: [
          ...base.jobExperience,
          { typeId: MILLER_TRACK, id: 'miller_general', jobType: MILLER, goodTypes: [], experienceFactor: 1 },
        ],
        tribes: base.tribes.map((tribe) => ({
          ...tribe,
          ...(tribe.technology === undefined
            ? {}
            : {
                technology: {
                  houses: tribe.technology.houses.map((row) => ({
                    ...row,
                    works: [{ amount: MILLER_GATE_REPEATS, experienceTypes: [track] }],
                  })),
                },
              }),
        })),
      });
      const sim = aiSim(1, content);
      placeHq(sim);
      sim.step();
      return stepStatus(sim, MILL_STEP, { ...ctxOf(sim), content });
    };
    expect(statusWith(FARMER_TRACK)).toBe('unmet');
    expect(statusWith(MILLER_TRACK)).toBe('skip');
  });
});

function banMiller(sim: Simulation): void {
  setMapPermission(sim.world, { player: SEAT, tribe: VIKING, kind: 'job', typeId: MILLER, allowed: false });
}

import { describe, expect, it } from 'vitest';
import { appendDeathRecord, type DeathCause } from '../../../../../src/components/index.js';
import type { Simulation } from '../../../../../src/index.js';
import type { HalfCellNode } from '../../../../../src/nav/halfcell.js';
import { attackedSpots } from '../../../../../src/systems/ai-shared/military/approach/attacked-spots.js';
import { minutesToTicks } from '../../../../../src/systems/computer-player/game-phase.js';
import { aiSim, CIVILIST, ctxOf, SEAT, VIKING } from '../../../computer-player/support.js';

const RIVAL = SEAT + 1;
const FIELD: HalfCellNode = { hx: 20, hy: 20 };
const FOREST: HalfCellNode = { hx: 60, hy: 20 };
const NOW = minutesToTicks(100);

function dies(
  sim: Simulation,
  minute: number,
  at: HalfCellNode,
  killer = RIVAL,
  cause: DeathCause = 'combat',
) {
  appendDeathRecord(sim.world, SEAT, {
    tick: minutesToTicks(minute),
    settler: sim.world.create(),
    tribe: VIKING,
    jobType: CIVILIST,
    kind: 'civilian',
    cause,
    at,
    killer,
  });
}

const spotsOf = (sim: Simulation) => attackedSpots(sim.world, ctxOf(sim, NOW), SEAT, () => true);

describe('attackedSpots', () => {
  it('names a spot enemies came back to, and none for one fight however many fell', () => {
    const sim = aiSim();
    for (let i = 0; i < 10; i++) dies(sim, 80, FOREST);
    dies(sim, 80, FIELD);
    expect(spotsOf(sim)).toEqual([]);
    dies(sim, 90, { hx: FIELD.hx + 4, hy: FIELD.hy });
    expect(spotsOf(sim)).toEqual([{ node: { hx: FIELD.hx + 2, hy: FIELD.hy }, attacks: 2 }]);
  });

  it('forgets old attacks and counts no death an enemy did not deal', () => {
    const sim = aiSim();
    const WILD = -1;
    dies(sim, 60, FIELD);
    dies(sim, 90, FIELD);
    dies(sim, 80, FOREST);
    dies(sim, 90, FOREST, WILD);
    dies(sim, 95, FOREST, RIVAL, 'starvation');
    expect(spotsOf(sim)).toEqual([]);
  });
});

import { type ContentSet, parseContentSet } from '@open-northland/data';
import { expect, it } from 'vitest';
import { JobAssignment, Settler, TrainingOrder } from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import type { Simulation } from '../../../../src/index.js';
import { ASSISTANT_DECISION_PERIOD_TICKS } from '../../../../src/systems/assistant/index.js';
import {
  PRACTICE_DISPATCH_EVERY_BEATS,
  PRACTICE_IDLE_TICKS,
} from '../../../../src/systems/assistant/practice.js';
import { EXERCISE_ATOMIC_ID } from '../../../../src/systems/settlers/atomics/start.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { placing } from '../../../fixtures/buildings.js';
import { withLooks } from '../../../fixtures/content/looks.js';
import { aiSim, entityOfBuilding, HQ_X, HQ_Y, JOINER, placeHq, SEAT, spawnMen, VIKING } from '../support.js';

/** The computer seat of a nation with a practice house: its assistant sends the idle to practise, and the
 *  seat's own allocator leaves them to it. */

const SCHOOL = 92;
/** The fixture's lowest joinery. */
const JOINERY_00_TYPE = 91;
const SCHOOL_SEATS = 5;
const JOINER_TRACK = 70;
const EXERCISE_CLIP = 'joiner_exercise';
const EXERCISE_TICKS = 28;
const GET_TRAINING_EVENT = 29;

function practisingContent(practiceHouses: readonly number[]): ContentSet {
  const base = aiContent();
  return parseContentSet(
    withLooks({
      ...base,
      buildings: [
        ...base.buildings,
        { typeId: SCHOOL, id: 'school', kind: 'training', schoolSize: SCHOOL_SEATS },
      ],
      jobExperience: [
        ...base.jobExperience,
        { typeId: JOINER_TRACK, id: 'joiner_general', jobType: JOINER, goodTypes: [], experienceFactor: 100 },
      ],
      atomicAnimations: [
        ...base.atomicAnimations,
        {
          id: EXERCISE_CLIP,
          name: EXERCISE_CLIP,
          length: EXERCISE_TICKS,
          events: [{ at: 2, type: GET_TRAINING_EVENT, value: 1 }],
        },
      ],
      tribes: base.tribes.map((t) =>
        t.typeId === VIKING
          ? {
              ...t,
              practiceHouses: [...practiceHouses],
              atomicBindings: [
                ...t.atomicBindings,
                { jobType: JOINER, atomicId: EXERCISE_ATOMIC_ID, animation: EXERCISE_CLIP },
              ],
            }
          : t,
      ),
    }),
  );
}

/** A computer seat with a school and a joinery that has no wood, its joiner posted there. */
function starvedJoinery(practiceHouses: readonly number[]): {
  sim: Simulation;
  joiner: Entity;
  joinery: Entity;
} {
  const sim = aiSim(1, practisingContent(practiceHouses));
  placeHq(sim);
  const place = (typeId: number, x: number): void =>
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, typeId, VIKING),
      x,
      y: HQ_Y,
      owner: SEAT,
    });
  place(JOINERY_00_TYPE, HQ_X + 8);
  place(SCHOOL, HQ_X - 8);
  spawnMen(sim, 1, JOINER);
  sim.step();
  const joiner = [...sim.world.query(Settler)][0] as Entity;
  const joinery = entityOfBuilding(sim, JOINERY_00_TYPE);
  sim.enqueueSetup({ kind: 'assignWorker', entity: joiner, building: joinery, jobPriority: [JOINER] });
  sim.enqueueSetup({ kind: 'setAiControl', player: SEAT, enabled: true });
  sim.step();
  return { sim, joiner, joinery };
}

/** Ticks past the idle wait that give the assistant's dispatch several turns. */
const LONG_ENOUGH =
  2 * PRACTICE_IDLE_TICKS + 4 * PRACTICE_DISPATCH_EVERY_BEATS * ASSISTANT_DECISION_PERIOD_TICKS;

it('practises an operator without inputs, who keeps his post through the lesson', () => {
  const { sim, joiner, joinery } = starvedJoinery([SCHOOL]);
  let waited = 0;
  while (!sim.world.has(joiner, TrainingOrder) && waited++ < LONG_ENOUGH) sim.step();
  expect(sim.assistantPractisesTrades(SEAT)).toBe(true);
  expect(sim.world.tryGet(joiner, TrainingOrder)?.lesson).toMatchObject({ kind: 'practice', typeId: JOINER });
  let served = 0;
  while (sim.world.has(joiner, TrainingOrder) && served++ < 10 * LONG_ENOUGH) {
    expect(sim.world.tryGet(joiner, JobAssignment)?.workplace).toBe(joinery);
    sim.step();
  }
  expect(sim.world.has(joiner, TrainingOrder)).toBe(false);
  expect(served).toBeGreaterThan(EXERCISE_TICKS);
  expect(sim.world.get(joiner, Settler).jobType).toBe(JOINER);
});

it('leaves the practice switch off for a nation without a practice house', () => {
  const { sim } = starvedJoinery([]);
  sim.run(PRACTICE_IDLE_TICKS);
  expect(sim.assistantPractisesTrades(SEAT)).toBe(false);
});

it('has its assistant post the men who leave school, whatever its nation, until the computer lets the seat go', () => {
  const { sim } = starvedJoinery([]);
  sim.run(PRACTICE_IDLE_TICKS);
  expect(sim.assistantPostsGraduates(SEAT)).toBe(true);
  sim.enqueueSetup({ kind: 'setAiControl', player: SEAT, enabled: false });
  sim.step();
  expect(sim.assistantPostsGraduates(SEAT)).toBe(false);
});

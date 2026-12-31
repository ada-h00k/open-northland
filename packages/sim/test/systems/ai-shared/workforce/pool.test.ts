import { expect, it } from 'vitest';
import { Settler, TrainingOrder } from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { classifyWorkforce } from '../../../../src/systems/ai-shared/workforce/pool.js';
import {
  aiSim,
  BUILDER,
  COLLECTOR,
  ctxOf,
  HQ_X,
  HQ_Y,
  placeHq,
  SCOUT,
  SEAT,
  spawnMen,
} from '../../computer-player/support.js';

it('counts a gatherer and a scout at their practice course in place, and never as spare', () => {
  const sim = aiSim();
  placeHq(sim);
  spawnMen(sim, 1, COLLECTOR);
  spawnMen(sim, 1, BUILDER);
  spawnMen(sim, 1, SCOUT);
  sim.step();
  const men = [...sim.world.query(Settler)] as Entity[];
  const holding = (job: number) => men.filter((e) => sim.world.get(e, Settler).jobType === job);
  const [gatherer] = holding(COLLECTOR);
  const [spare] = holding(BUILDER);
  const [scout] = holding(SCOUT);
  if (gatherer === undefined || spare === undefined || scout === undefined)
    throw new Error('a man is missing');
  sim.enqueueSetup({ kind: 'setWorkFlag', entity: gatherer, x: HQ_X + 4, y: HQ_Y + 4 });
  sim.step();
  const read = () => classifyWorkforce(sim.world, ctxOf(sim), SEAT, []);
  expect(read()).toMatchObject({ genericCollectors: [gatherer], scouts: [scout], pool: [spare] });
  const order = (kind: 'practice' | 'job') => {
    for (const e of [gatherer, spare, scout])
      sim.world.add(e, TrainingOrder, {
        house: gatherer,
        drillTicksLeft: 1,
        enrolled: 0,
        seated: true,
        lesson: { kind, typeId: COLLECTOR },
      });
  };
  order('practice');
  expect(read()).toMatchObject({ genericCollectors: [gatherer], scouts: [scout], pool: [] });
  // A course for a new trade takes the man out of the one he holds.
  order('job');
  expect(read()).toMatchObject({ genericCollectors: [], scouts: [], pool: [] });
});

import { expect, it } from 'vitest';
import { JobAssignment } from '../../../../src/components/index.js';
import { foodSourcesAtWork } from '../../../../src/systems/computer-player/workforce/food.js';
import { ctxOf } from '../../../fixtures/context.js';
import { houseAt, hunterAt, hunterHouseSim, WAREHOUSE } from '../../../fixtures/hunter-house.js';

const P0 = 0;

it('counts a hunters’ house as one source of food and its hunters as none beside it', () => {
  const sim = hunterHouseSim();
  const house = houseAt(sim, 40, 40, P0);
  const store = houseAt(sim, 60, 40, P0, WAREHOUSE);
  const hunters = [hunterAt(sim, 40, 44, house), hunterAt(sim, 42, 44, house)];
  const sources = () => foodSourcesAtWork(sim.world, ctxOf(sim), P0, [house, store]);
  expect(sources()).toEqual({ staples: 1, hunters: 0 });
  for (const e of hunters) sim.world.add(e, JobAssignment, { workplace: store });
  expect(sources()).toEqual({ staples: 0, hunters: 2 });
});

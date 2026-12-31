import { type ContentSet, parseContentSet } from '@open-northland/data';
import { expect, it } from 'vitest';
import {
  noteSettlerProgress,
  Settler,
  SettlerProgress,
  Stockpile,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { parchmentOrders } from '../../../../src/systems/computer-player/workforce/parchments.js';
import { EXPERIENCE_MASTERY_XP } from '../../../../src/systems/progression/index.js';
import { placing } from '../../../fixtures/buildings.js';
import {
  aiSim,
  BUILDER,
  ctxOf,
  entityOfBuilding,
  FARM_TYPE,
  FARMER,
  FARMER_TRACK,
  HQ_TYPE,
  HQ_X,
  HQ_Y,
  placeHq,
  SEAT,
  spawnMen,
  technologyContent,
  VIKING,
} from '../support.js';

const PARCHMENT = 62;
const BUILDER_TRACK = 1;

function parchmentContent(): ContentSet {
  const base = technologyContent();
  const equip = { category: 'misc' as const, wears: true, uses: 100, experienceGainPct: 200 };
  return parseContentSet({
    ...base,
    goods: [...base.goods, { typeId: PARCHMENT, id: 'parchment', weight: 1, equip }],
    jobExperience: [
      ...base.jobExperience,
      { typeId: BUILDER_TRACK, id: 'builder_general', jobType: BUILDER, goodTypes: [] },
    ],
  });
}

it('hands a parchment to the greenest craftsman, then to the masters of the workshops, then to the other trades', () => {
  const content = parchmentContent();
  const sim = aiSim(1, content);
  placeHq(sim);
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, FARM_TYPE, VIKING),
    x: HQ_X + 8,
    y: HQ_Y + 6,
    owner: SEAT,
  });
  spawnMen(sim, 3, BUILDER);
  sim.step();
  const men = [...sim.world.query(Settler)].sort((a, b) => a - b);
  const [practised, green, builder] = men as [Entity, Entity, Entity];
  for (const entity of [practised, green])
    sim.enqueueSetup({
      kind: 'assignWorker',
      entity,
      building: entityOfBuilding(sim, FARM_TYPE),
      jobPriority: [FARMER],
    });
  sim.step();
  const learnt = (e: Entity, xp: number): void => {
    sim.world.mut(e, SettlerProgress).skill = new Map([[FARMER_TRACK, xp]]);
    noteSettlerProgress(sim.world, e);
  };
  const takers = (units: number, commanded: readonly Entity[] = []): Entity[] => {
    sim.world.mut(entityOfBuilding(sim, HQ_TYPE), Stockpile).amounts.set(PARCHMENT, units);
    return parchmentOrders(sim.world, { ...ctxOf(sim), content }, SEAT, new Set(commanded)).flatMap((c) =>
      c.kind === 'equipGood' ? [c.entity] : [],
    );
  };
  learnt(practised, EXPERIENCE_MASTERY_XP / 10);
  expect(takers(1)).toEqual([green]);
  expect(takers(3)).toEqual([green, practised, builder]);
  expect(takers(3, [green])).toEqual([practised, builder]);
  learnt(practised, EXPERIENCE_MASTERY_XP);
  expect(takers(2)).toEqual([green, practised]);
});

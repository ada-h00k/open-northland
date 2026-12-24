import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  discoverTechnology,
  JobAssignment,
  Settler,
  setStockAmount,
  TrainingOrder,
} from '../../../../src/components/index.js';
import type { PlayerCommand } from '../../../../src/core/commands/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import type { Simulation } from '../../../../src/index.js';
import { ownedBuildings } from '../../../../src/systems/ai-shared/seat-roster.js';
import { AI_PROFILES } from '../../../../src/systems/computer-player/difficulty.js';
import { DEFAULT_BUILD_ORDER } from '../../../../src/systems/computer-player/index.js';
import { supplyLines } from '../../../../src/systems/computer-player/workforce/index.js';
import { releaseSurplusOperators } from '../../../../src/systems/computer-player/workforce/staffing.js';
import { SeatSupply } from '../../../../src/systems/computer-player/workforce/supply.js';
import { buildStaffingTally } from '../../../../src/systems/computer-player/workforce/tally.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { placing } from '../../../fixtures/buildings.js';
import { withLooks } from '../../../fixtures/content/looks.js';
import {
  aiSim,
  BUILDER,
  collectModule,
  ctxOf,
  entityOfBuilding,
  HQ_TYPE,
  HQ_X,
  HQ_Y,
  JOINER,
  JOINERY_TYPE,
  MILL_TYPE,
  MILLER,
  placeHq,
  placeResources,
  SEAT,
  spawnMen,
  technologyContent,
  VIKING,
} from '../support.js';

/** A good the technology content leaves free. */
const FLOUR = 60;

/** The technology content with flour, which its mill makes. */
function flourContent(): ContentSet {
  const base = technologyContent();
  return parseContentSet(
    withLooks({
      ...base,
      goods: [...base.goods, { typeId: FLOUR, id: 'flour', weight: 1 }],
      buildings: base.buildings.map((b) => (b.typeId === MILL_TYPE ? { ...b, produces: [FLOUR] } : b)),
    }),
  );
}

/** A seat whose map gave it a mill and one man, a miller, though it has not discovered his trade. */
function givenMiller(): { sim: Simulation; miller: Entity; mill: Entity; run: () => PlayerCommand[] } {
  const content = flourContent();
  const sim = aiSim(1, content);
  placeHq(sim);
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, MILL_TYPE, VIKING),
    x: HQ_X - 8,
    y: HQ_Y + 6,
    owner: SEAT,
    force: true,
  });
  placeResources(sim);
  spawnMen(sim, 1, { jobType: MILLER });
  sim.step();
  const [miller] = sim.world.query(Settler);
  if (miller === undefined) throw new Error('setup: no miller');
  const mill = entityOfBuilding(sim, MILL_TYPE);
  const run = (): PlayerCommand[] => [...collectModule.run(sim.world, { ...ctxOf(sim), content }, SEAT)];
  return { sim, miller, mill, run };
}

/** Stock all the flour the seat has a use for, so its plan runs the mill with nobody. */
function fillWithFlour(sim: Simulation): void {
  const lines = supplyLines(sim.content, DEFAULT_BUILD_ORDER, 'opening').get(FLOUR);
  if (lines === undefined) throw new Error('setup: flour is not managed');
  setStockAmount(sim.world, entityOfBuilding(sim, HQ_TYPE), FLOUR, lines.glut);
}

const ordersOf = (commands: readonly PlayerCommand[], e: Entity): PlayerCommand[] =>
  commands.filter((c) => 'entity' in c && c.entity === e);

describe('staffing with a trade the seat has not discovered', () => {
  it('posts the craftsman the map gave in his workshop ahead of every other work', () => {
    const { miller, mill, run } = givenMiller();
    expect(ordersOf(run(), miller)).toEqual([
      { kind: 'assignWorker', entity: miller, building: mill, jobPriority: [MILLER] },
    ]);
  });

  it('keeps him in the trade while his workshop has nothing to make, until the seat knows the trade', () => {
    const { sim, miller, mill, run } = givenMiller();
    fillWithFlour(sim);
    const post: PlayerCommand = {
      kind: 'assignWorker',
      entity: miller,
      building: mill,
      jobPriority: [MILLER],
    };
    expect(ordersOf(run(), miller)).toEqual([post]);

    sim.enqueueSetup(post);
    sim.step();
    expect(sim.world.get(miller, JobAssignment).workplace).toBe(mill);
    expect(ordersOf(run(), miller)).toEqual([]);

    discoverTechnology(sim.world, SEAT, VIKING, 'job', MILLER);
    expect(ordersOf(run(), miller)).toEqual([{ kind: 'setJob', entity: miller, jobType: BUILDER }]);
  });

  it('gives him other work once he left the trade, which no post would take him back into', () => {
    const { sim, miller, mill, run } = givenMiller();
    sim.enqueueSetup({ kind: 'setJob', entity: miller, jobType: BUILDER });
    sim.step();
    expect(sim.world.get(miller, Settler).jobType).toBe(BUILDER);
    const orders = ordersOf(run(), miller);
    expect(orders.filter((c) => c.kind === 'assignWorker' && c.building === mill)).toEqual([]);
  });
});

it('makes a craftsman past the plan a builder, but not while he is at a lesson', () => {
  const base = aiContent();
  // The lower joinery's plan keeps one joiner.
  const content = parseContentSet({
    ...base,
    buildings: base.buildings.map((b) => (b.typeId === JOINERY_TYPE ? { ...b, id: 'work_joinery_00' } : b)),
  });
  const sim = aiSim(1, content);
  placeHq(sim);
  const at = { x: 40, y: HQ_Y, owner: SEAT };
  sim.enqueueSetup({ kind: 'placeBuilding', ...placing(content, JOINERY_TYPE, VIKING), ...at });
  spawnMen(sim, 2, JOINER);
  sim.step();
  const joinery = entityOfBuilding(sim, JOINERY_TYPE);
  const joiners = [...sim.world.query(Settler)].filter((e) => sim.world.get(e, Settler).jobType === JOINER);
  for (const entity of joiners)
    sim.enqueueSetup({ kind: 'assignWorker', entity, building: joinery, jobPriority: [JOINER] });
  sim.step();
  const released = (): Entity[] => {
    const ctx = { ...ctxOf(sim), content };
    const owned = ownedBuildings(sim.world, SEAT);
    const supply = SeatSupply.of(sim.world, ctx, SEAT, owned, DEFAULT_BUILD_ORDER);
    const seat = { player: SEAT, owned, supply, profile: AI_PROFILES.hard };
    const tally = buildStaffingTally(sim.world, ctx, SEAT, owned);
    return releaseSurplusOperators(sim.world, ctx, seat, tally, BUILDER).flatMap((c) =>
      c.kind === 'setJob' ? [c.entity] : [],
    );
  };
  const [spare, ...others] = released();
  if (spare === undefined) throw new Error('setup: one joiner past the plan');
  expect(others).toEqual([]);
  sim.world.add(spare, TrainingOrder, { house: joinery, drillTicksLeft: 1, enrolled: 0, seated: true });
  expect(released()).toEqual([]);
});

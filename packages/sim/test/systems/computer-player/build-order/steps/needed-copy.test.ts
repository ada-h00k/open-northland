import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  appendHistorySamples,
  emptyHistoryKeyed,
  HISTORY_SAMPLE_TICKS,
  JobAssignment,
  Settler,
  Stockpile,
  zeroHistoryTotals,
} from '../../../../../src/components/index.js';
import type { Simulation } from '../../../../../src/index.js';
import { ownedBuildings } from '../../../../../src/systems/ai-shared/seat-roster.js';
import type { BuildOrderEntry } from '../../../../../src/systems/computer-player/build-order/order/entries.js';
import { decisionMemo } from '../../../../../src/systems/computer-player/build-order/steps/memo.js';
import { entryStatus } from '../../../../../src/systems/computer-player/build-order/steps/status.js';
import { SITES_GROW_FROM_TICKS } from '../../../../../src/systems/computer-player/game-phase.js';
import { buildOrderModule } from '../../../../../src/systems/computer-player/index.js';
import { nextChildrenCost } from '../../../../../src/systems/computer-player/workforce/food.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing } from '../../../../fixtures/buildings.js';
import { withLooks } from '../../../../fixtures/content/looks.js';
import { WOMAN_FIELDS } from '../../../../fixtures/settler.js';
import {
  aiSim,
  BAKERY_TYPE,
  ctxOf,
  entityOfBuilding,
  HOME_TYPE,
  HQ_X,
  HQ_Y,
  IRON,
  MILL_TYPE,
  makeAiSeat,
  oneLine,
  placeHq,
  SEAT,
  STONE,
  spawnMen,
  TOOL_IRON,
  VIKING,
  WOOD,
} from '../../support.js';

const FOOD = 3;
const MILLER_JOB = 19;
const BAKER_JOB = 20;
const CARRIER_JOB = 24;
const SHELF = 10;
/** As many as a stock is read over. */
const SAMPLES = 5;
/** Enough that their next children cost more than the food in store. */
const WOMEN = 2;
/** Food for more children than they bear while a house rises. */
const PLENTY = 5 * WOMEN;

const base = aiContent();
/** Behind a trade nobody of the seat holds. */
const UNEARNED_RECIPE = {
  inputs: [{ goodType: WOOD, amount: 1 }],
  outputs: [{ goodType: TOOL_IRON, amount: 1 }],
  ticks: 180,
};
/** The mill grinds iron into stone, and wood into a tool the seat may not make yet; the bakery bakes stone into
 *  food. */
const content = parseContentSet(
  withLooks({
    ...base,
    buildings: base.buildings.map((b) => {
      const recipe = { [MILL_TYPE]: [IRON, STONE], [BAKERY_TYPE]: [STONE, FOOD] }[b.typeId];
      if (recipe === undefined) return b;
      const [input, output] = recipe as [number, number];
      const own = [
        {
          inputs: [{ goodType: input, amount: 1 }],
          outputs: [{ goodType: output, amount: 1 }],
          ticks: 180,
        },
      ];
      return {
        ...b,
        stock: [
          { goodType: input, capacity: SHELF, input: true },
          { goodType: output, capacity: SHELF, input: false },
          ...(b.typeId === MILL_TYPE ? [{ goodType: WOOD, capacity: SHELF, input: true }] : []),
        ],
        recipes: b.typeId === MILL_TYPE ? [...own, UNEARNED_RECIPE] : own,
      };
    }),
    tribes: base.tribes.map((t) =>
      t.typeId === VIKING
        ? {
            ...t,
            jobEnables: [...t.jobEnables, { jobType: BAKER_JOB, kind: 'good' as const, targetId: TOOL_IRON }],
          }
        : t,
    ),
  }),
);

const MORE_MILLS: BuildOrderEntry = { kind: 'place', building: 'work_mill_00', count: 3, asNeeded: true };

/** A seat with a mill crewed by `jobs`, a bakery holding `food` beside it, and `stock` held at each of the last
 *  samples. */
function seat(jobs: readonly number[], stock: ReadonlyMap<number, number>, food = 0): Simulation {
  const sim = aiSim(1, content);
  placeHq(sim);
  for (const [i, type] of [MILL_TYPE, BAKERY_TYPE].entries())
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, type, VIKING),
      x: HQ_X - 12 + 8 * i,
      y: HQ_Y + 8,
      owner: SEAT,
      initialGoods: type === BAKERY_TYPE ? [{ good: FOOD, amount: food }] : [],
    });
  for (const [i, jobType] of jobs.entries())
    sim.enqueueSetup({ kind: 'spawnSettler', jobType, x: 4 + 2 * i, y: 6, tribe: VIKING, owner: SEAT });
  spawnMen(sim, WOMEN, WOMAN_FIELDS);
  sim.step();
  for (const e of [...sim.world.query(Settler)].slice(0, jobs.length))
    sim.world.add(e, JobAssignment, { workplace: entityOfBuilding(sim, MILL_TYPE) });
  hold(sim, stock);
  return sim;
}

function hold(sim: Simulation, stock: ReadonlyMap<number, number>): void {
  for (let i = 1; i <= SAMPLES; i++)
    appendHistorySamples(
      sim.world,
      i * HISTORY_SAMPLE_TICKS,
      new Map([
        [
          SEAT,
          {
            totals: zeroHistoryTotals(),
            ...emptyHistoryKeyed<number>(),
            stock,
            buildingTypes: new Map(),
            soldierKits: new Map(),
          },
        ],
      ]),
    );
}

const status = (sim: Simulation, entry = MORE_MILLS) =>
  entryStatus(
    sim.world,
    { ...ctxOf(sim), content, tick: SITES_GROW_FROM_TICKS },
    SEAT,
    ownedBuildings(sim.world, SEAT),
    entry,
    decisionMemo(),
  );

const FULL = [MILLER_JOB, MILLER_JOB, CARRIER_JOB];
const GRAIN_ONLY = new Map([[IRON, SHELF]]);

describe('a further copy as needed', () => {
  it('is wanted once a full crew leaves its product and the food short', () => {
    expect(status(seat(FULL, GRAIN_ONLY))).toBe('unmet');
  });

  it('waits for every post, the porter’s too', () => {
    expect(status(seat([MILLER_JOB, CARRIER_JOB], GRAIN_ONLY))).toBe('satisfied');
    expect(status(seat([MILLER_JOB, MILLER_JOB], GRAIN_ONLY))).toBe('satisfied');
  });

  it('is not wanted while what its kind works up runs short itself', () => {
    expect(status(seat(FULL, new Map()))).toBe('satisfied');
  });

  it('is not wanted while the product lies in store or the seat has food enough', () => {
    expect(status(seat(FULL, new Map([...GRAIN_ONLY, [STONE, SHELF]])))).toBe('satisfied');
    expect(status(seat(FULL, GRAIN_ONLY, PLENTY))).toBe('satisfied');
  });

  it('goes up as soon as it is needed, no razed house to wait for', () => {
    const sim = seat(FULL, GRAIN_ONLY, PLENTY);
    makeAiSeat(sim, SEAT, { houseBuild: false });
    sim.step();
    const order = buildOrderModule(oneLine([MORE_MILLS], 'moreFood'));
    const decide = () =>
      [...order.run(sim.world, { ...ctxOf(sim, SITES_GROW_FROM_TICKS), content }, SEAT)][0]?.kind;
    expect(decide()).toBeUndefined();
    sim.world.mut(entityOfBuilding(sim, BAKERY_TYPE), Stockpile).amounts.clear();
    expect(decide()).toBe('placeBuilding');
  });

  it('counts the food in a larder once', () => {
    const sim = seat(FULL, GRAIN_ONLY);
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, HOME_TYPE, VIKING),
      x: HQ_X - 12,
      y: HQ_Y - 12,
      owner: SEAT,
    });
    sim.step();
    const cost = nextChildrenCost(sim.world, { ...ctxOf(sim), content }, SEAT);
    const statusWith = (food: number) => {
      sim.world.mut(entityOfBuilding(sim, HOME_TYPE), Stockpile).amounts.set(FOOD, food);
      return status(sim);
    };
    expect(statusWith(2 * cost - 1)).toBe('unmet');
    expect(statusWith(2 * cost)).toBe('satisfied');
  });
});

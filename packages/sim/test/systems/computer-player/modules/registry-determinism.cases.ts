import { describe, expect, it } from 'vitest';
import {
  Building,
  JobAssignment,
  ProductionCounters,
  productionCountOf,
  Settler,
  UnderConstruction,
} from '../../../../src/components/index.js';
import { replay, type Simulation } from '../../../../src/index.js';
import { COMPUTER_DECISION_INTERVAL_TICKS } from '../../../../src/systems/ai-shared/cadence.js';
import { DEFAULT_BUILD_ORDER } from '../../../../src/systems/computer-player/build-order/order/default-order.js';
import { seatBuildOrder } from '../../../../src/systems/computer-player/build-order/order/seat-order.js';
import { computerProfileOf } from '../../../../src/systems/computer-player/difficulty.js';
import { BUILDER_CAP } from '../../../../src/systems/computer-player/index.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { placing } from '../../../fixtures/buildings.js';
import { WOMAN_FIELDS } from '../../../fixtures/settler.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';
import {
  aiSim,
  BAKERY_TOP_TYPE,
  BUILDER,
  CARRIER,
  ctxOf,
  entityOfBuilding,
  FARM_TYPE,
  FARMER,
  HOME_TYPE,
  HQ_TYPE,
  HQ_X,
  HQ_Y,
  JOINER,
  JOINERY_TYPE,
  MILL_TYPE,
  placeHq,
  placeResources,
  RESOURCE_SPOTS,
  SEAT,
  spawnMen,
  stepStatus,
  TOOL_IRON,
  TOOL_WOODEN,
  VIKING,
  WELL_TYPE,
} from '../support.js';

describe('the full strategic registry - replay', () => {
  /** Three decisions: the ticks 0, one interval and two intervals in. */
  const TICKS = (5 * COMPUTER_DECISION_INTERVAL_TICKS) / 2;

  function liveRun(): Simulation {
    const sim = aiSim(11);
    placeHq(sim);
    placeResources(sim);
    spawnMen(sim, 5);
    sim.enqueueSetup({
      kind: 'spawnSettler',
      ...WOMAN_FIELDS,
      x: 20,
      y: 8,
      tribe: VIKING,
      owner: SEAT,
    });
    sim.enqueueSetup({ kind: 'setAiControl', player: SEAT, enabled: true });
    sim.run(TICKS);
    return sim;
  }

  it('carries the opening list to completion unattended (stocked HQ + a large crew)', () => {
    const sim = aiSim(21);
    // Needs are off because this fixture cannot restore them: a tired or lonely settler parks for good,
    // so with them on the list closes only if the crew happens to outrun that. The run budget is the
    // construction throughput guard instead.
    sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, HQ_TYPE, VIKING),
      x: HQ_X,
      y: HQ_Y,
      owner: SEAT,
      fillStock: true,
    });
    // Deep deposits: a whole ladder of gatherers works these spots for the length of the run, and a
    // 5-unit deposit would run dry long before the list closes.
    placeResources(sim, Object.values(RESOURCE_SPOTS), 40);
    // The crew covers the ladder's essentials - the collectors (with top-ups), the scout, the
    // minimum staffing of every workshop the list raises, and the builder reserve that
    // actually raises it - with enough left over to reach the first target-tier posts. The rest
    // waits for grown sons, which this run doesn't simulate. The list closes once the cadenced
    // gathering has fed every site; the budget keeps slack without dragging the suite (per-tick cost
    // here is dominated by the settler micro-planner, not the strategic AI).
    spawnMen(sim, 18);
    sim.enqueueSetup({ kind: 'setAiControl', player: SEAT, enabled: true });
    sim.run(9000);
    // The military line alone still waits, for its deadline. A `satisfied` step may still be a site, so no
    // site is left either.
    const order = seatBuildOrder(
      sim.world,
      ctxOf(sim),
      SEAT,
      DEFAULT_BUILD_ORDER,
      computerProfileOf(sim.world, SEAT),
    );
    const peacetime = order.lines.filter((line) => line.id !== 'military').flatMap((line) => line.steps);
    expect(peacetime.filter((step) => stepStatus(sim, step) === 'unmet')).toEqual([]);
    expect([...sim.world.query(UnderConstruction)]).toEqual([]);
    // A step the seat skips counts as no `unmet` one, so what the opening cannot do without stands by name.
    const standing = [...sim.world.query(Building)].map((e) => sim.world.get(e, Building).buildingType);
    expect(standing).toEqual(expect.arrayContaining([HOME_TYPE, WELL_TYPE, MILL_TYPE]));
    // The crew clears the reserve, so the farm reaches its target-tier hands and the bakery keeps
    // its carrier; the joinery's joiners, the seat gathering no iron, make wooden tools only; and the
    // builder crew never exceeds its reserve.
    const farm = entityOfBuilding(sim, FARM_TYPE);
    const posts = [...sim.world.query(Settler, JobAssignment)].map((e) => ({
      entity: e,
      workplace: sim.world.get(e, JobAssignment).workplace,
      jobType: sim.world.get(e, Settler).jobType,
    }));
    expect(posts.filter((p) => p.workplace === farm && p.jobType === FARMER).length).toBeGreaterThanOrEqual(
      2,
    );
    const bakeries = [...sim.world.query(Building)].filter(
      (e) => sim.world.get(e, Building).buildingType === BAKERY_TOP_TYPE,
    );
    expect(bakeries.some((b) => posts.some((p) => p.workplace === b && p.jobType === CARRIER))).toBe(true);
    const joinery = entityOfBuilding(sim, JOINERY_TYPE);
    const joiners = posts.filter((p) => p.workplace === joinery && p.jobType === JOINER);
    expect(joiners.length).toBeGreaterThan(0);
    for (const { entity } of joiners) {
      const selection = sim.world.tryGet(entity, ProductionCounters);
      expect(productionCountOf(selection, TOOL_IRON)).toBe(0);
      expect(productionCountOf(selection, TOOL_WOODEN)).not.toBe(0);
    }
    const builders = [...sim.world.query(Settler)].filter(
      (e) => sim.world.get(e, Settler).jobType === BUILDER && !sim.world.has(e, JobAssignment),
    );
    expect(builders.length).toBeLessThanOrEqual(BUILDER_CAP);
  });

  it('replaying the log reproduces the state', () => {
    const a = liveRun();
    const replayed = replay({
      content: aiContent(),
      seed: 11,
      map: grassNodeMap(64, 32),
      log: a.commands.log,
      untilTick: TICKS,
    });
    expect(replayed.hashState()).toBe(a.hashState());
    // The seat's live re-emissions are discarded during reconstruction and so take no sequence: the
    // replayed log is numbered exactly like the run it rebuilds, and a bug report's entry index means
    // the same thing in both.
    const order = (sim: Simulation): Array<readonly [number, number, string]> =>
      sim.commands.log.map((e) => [e.applyTick, e.sequence, e.origin] as const);
    expect(order(replayed)).toEqual(order(a));
    expect(order(a).some(([, , origin]) => origin === 'ai')).toBe(true);
  });
});

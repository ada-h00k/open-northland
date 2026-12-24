import { describe, expect, it } from 'vitest';
import { Settler } from '../../../../../src/components/index.js';
import type { Simulation } from '../../../../../src/index.js';
import type { BuildOrderEntry } from '../../../../../src/systems/computer-player/build-order/order/entries.js';
import { placing } from '../../../../fixtures/buildings.js';
import {
  aiSim,
  BAKERY_TOP_TYPE,
  BAKERY_TYPE,
  COLLECTOR,
  entityOfBuilding,
  HQ_TYPE,
  HQ_X,
  HQ_Y,
  IRON,
  makeAiSeat,
  placeResources,
  RESOURCE_SPOTS,
  SEAT,
  spawnMen,
  stepStatus,
  VIKING,
} from '../../support.js';

function seat(ironStock = 0, ironOnMap = true): Simulation {
  const sim = aiSim();
  sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT, tribes: [VIKING] });
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, HQ_TYPE, VIKING),
    x: HQ_X,
    y: HQ_Y,
    owner: SEAT,
    initialGoods: [{ good: IRON, amount: ironStock }],
  });
  if (ironOnMap) placeResources(sim, [RESOURCE_SPOTS.iron]);
  makeAiSeat(sim, SEAT, { houseBuild: false });
  sim.step();
  return sim;
}

describe('build order progress', () => {
  it("counts a building rising to a placement step's tier, so no copy goes up beside the upgrade", () => {
    const entry: BuildOrderEntry = { kind: 'place', building: 'work_bakery_01', count: 1 };
    const sim = seat();
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, BAKERY_TYPE, VIKING),
      x: HQ_X + 8,
      y: HQ_Y,
      owner: SEAT,
    });
    sim.step();
    expect(stepStatus(sim, entry)).toBe('unmet');
    const bakery = entityOfBuilding(sim, BAKERY_TYPE);
    sim.enqueueSetup({ kind: 'upgradeBuilding', building: bakery, target: BAKERY_TOP_TYPE });
    sim.step();
    expect(stepStatus(sim, entry)).toBe('satisfied');
  });

  it('passes a collector over while its good lies stocked, hiring again under half of it', () => {
    const STOCKED = 10;
    const gatherer: BuildOrderEntry = { kind: 'collector', good: 'iron', stockedAt: STOCKED };
    const status = (stock: number) => stepStatus(seat(stock), gatherer);
    expect(status(STOCKED)).toBe('skip');
    expect(status(STOCKED / 2)).toBe('skip');
    expect(status(STOCKED / 2 - 1)).toBe('unmet');
  });

  it('hires a second gatherer back under half the stock too, while the first keeps his post', () => {
    const STOCKED = 10;
    const second: BuildOrderEntry = { kind: 'collector', good: 'iron', count: 2, stockedAt: STOCKED };
    const status = (stock: number) => {
      const sim = seat(stock);
      spawnMen(sim, 1, COLLECTOR);
      sim.step();
      const [gatherer] = [...sim.world.query(Settler)];
      if (gatherer === undefined) throw new Error('setup: no gatherer');
      sim.enqueueSetup({ kind: 'setWorkFlag', entity: gatherer, ...RESOURCE_SPOTS.iron });
      sim.enqueueSetup({ kind: 'setGatherGood', entity: gatherer, goodType: IRON });
      sim.step();
      return stepStatus(sim, second);
    };
    expect(status(STOCKED - 1)).toBe('skip');
    expect(status(STOCKED / 2)).toBe('skip');
    expect(status(STOCKED / 2 - 1)).toBe('unmet');
  });
});

import { expect, it } from 'vitest';
import { setOpenedDegree, setStockAmount } from '../../../../src/components/index.js';
import { fx, ONE } from '../../../../src/index.js';
import { ownedBuildings } from '../../../../src/systems/ai-shared/seat-roster.js';
import type {
  BuildOrder,
  BuildOrderEntry,
} from '../../../../src/systems/computer-player/build-order/order/entries.js';
import { DEFAULT_BUILD_ORDER } from '../../../../src/systems/computer-player/index.js';
import { supplyLines } from '../../../../src/systems/computer-player/workforce/index.js';
import { SeatSupply } from '../../../../src/systems/computer-player/workforce/supply.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { aiSim, BARRACKS_TYPE, ctxOf, entityOfBuilding, HQ_TYPE, placeHq, SEAT, STONE } from '../support.js';

it('sizes no supply line by a one-off building', () => {
  const base = aiContent();
  const content = {
    ...base,
    buildings: base.buildings.map((type) =>
      type.typeId === BARRACKS_TYPE ? { ...type, construction: [{ goodType: STONE, amount: 30 }] } : type,
    ),
  };
  const orderOf = (...steps: BuildOrderEntry[]): BuildOrder => ({
    lines: [{ id: 'opening', steps }],
    priority: [],
  });
  const linesOf = (order: BuildOrder) => [...supplyLines(content, order, 'mid')];
  const home: BuildOrderEntry = { kind: 'place', building: 'home_level_00', count: 1 };
  const barracks: BuildOrderEntry = { kind: 'place', building: 'barracks', count: 1 };
  expect(linesOf(orderOf(home, barracks))).not.toEqual(linesOf(orderOf(home)));
  expect(linesOf(orderOf(home, { ...barracks, oneOff: true }))).toEqual(linesOf(orderOf(home)));
});

it('leaves a part-used unit out of what a craft may use up, not out of what the seat holds', () => {
  const sim = aiSim();
  placeHq(sim);
  sim.step();
  const store = entityOfBuilding(sim, HQ_TYPE);
  setStockAmount(sim.world, store, STONE, 1);
  const supply = () =>
    SeatSupply.of(sim.world, ctxOf(sim), SEAT, ownedBuildings(sim.world, SEAT), DEFAULT_BUILD_ORDER);
  expect([supply().units(STONE), supply().wholeUnits(STONE)]).toEqual([1, 1]);
  setOpenedDegree(sim.world, store, STONE, fx.div(ONE, fx.fromInt(2)));
  expect([supply().units(STONE), supply().wholeUnits(STONE)]).toEqual([1, 0]);
});

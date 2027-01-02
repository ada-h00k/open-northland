import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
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
import { placing } from '../../../fixtures/buildings.js';
import {
  aiSim,
  BAKERY_TYPE,
  BARRACKS_TYPE,
  ctxOf,
  entityOfBuilding,
  HQ_TYPE,
  HQ_X,
  HQ_Y,
  IRON,
  placeHq,
  SEAT,
  STONE,
  VIKING,
  WOOD,
} from '../support.js';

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

describe('a workshop whose nation makes its good of another input', () => {
  const SHELF = 20;
  /** A bakery of wood, and of stone in Viking hands. */
  const content = (() => {
    const base = aiContent();
    const baking = (goodType: number) => ({
      inputs: [{ goodType, amount: 1 }],
      outputs: [{ goodType: IRON, amount: 1 }],
      ticks: 20,
    });
    return parseContentSet({
      ...base,
      buildings: base.buildings.map((type) =>
        type.typeId === BAKERY_TYPE
          ? {
              ...type,
              recipes: [baking(WOOD)],
              nationRecipes: [{ nations: [VIKING], recipe: baking(STONE) }],
              stock: [WOOD, STONE, IRON].map((goodType) => ({
                goodType,
                capacity: SHELF,
                input: goodType !== IRON,
              })),
            }
          : type,
      ),
    });
  })();

  it('counts as a consumer of that input alone, with what lies on its shelf', () => {
    const sim = aiSim(1, content);
    placeHq(sim);
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(content, BAKERY_TYPE, VIKING),
      x: HQ_X + 10,
      y: HQ_Y,
      owner: SEAT,
    });
    sim.step();
    setStockAmount(sim.world, entityOfBuilding(sim, BAKERY_TYPE), STONE, SHELF);
    const ctx = { ...ctxOf(sim), content };
    const supply = SeatSupply.of(sim.world, ctx, SEAT, ownedBuildings(sim.world, SEAT), DEFAULT_BUILD_ORDER);
    expect(supply.plannedConsumers(STONE)).toBeGreaterThan(0);
    expect(supply.plannedConsumers(WOOD)).toBe(0);
    expect(supply.freeUnits(STONE)).toBe(supply.units(STONE) - SHELF);
  });

  it('sizes the supply lines of that nation by the shelf of its own input', () => {
    const order: BuildOrder = {
      lines: [
        {
          id: 'opening',
          steps: [
            { kind: 'collector', good: 'stone' },
            { kind: 'place', building: 'work_bakery_00', count: 1 },
          ],
        },
      ],
      priority: ['opening'],
    };
    const comfortOf = (nation?: number) => {
      const lines = supplyLines(content, order, 'mid', new Map(), nation).get(STONE);
      if (lines === undefined) throw new Error('setup: stone has no supply lines');
      return lines.comfort - lines.short;
    };
    expect(comfortOf(VIKING)).toBe(SHELF);
    expect(comfortOf()).toBeLessThan(SHELF);
  });
});

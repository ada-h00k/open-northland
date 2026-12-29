import { grassTerrain } from '@open-northland/content/catalog/buildings';
import {
  BUILDING_FARM,
  BUILDING_HEADQUARTERS,
  BUILDING_POTTERY_01,
  GOOD_BRICK,
  GOOD_TILE,
  GOOD_TOOL_WOODEN,
  GOOD_WOOD,
} from '@open-northland/content/catalog/ids/index';
import { components, type Entity, fx, type Simulation, systems } from '@open-northland/sim';
import { HUMAN_PLAYER, PRIMARY_TRIBE } from '@open-northland/world/game/rules';
import {
  placeBuiltSandboxBuilding,
  placeSandboxSite,
  sandboxContent,
} from '@open-northland/world/game/sandbox/index';
import { describe, expect, it } from 'vitest';
import { buildUnitPanelModel } from '../../../../src/hud/details-panel/index.js';
import { createSceneSim } from '../../../../src/scenes/index.js';
import { ctxOf } from '../../../support/sandbox.js';

/** A storage factor the lobby offers. */
const STORAGE_FACTOR = 3;
/** A building cost factor the lobby offers. */
const COST_FACTOR = 5;

describe('the stock rows of a building panel', () => {
  it('size a storehouse slot by the storage factor the sim plays', () => {
    let hq = -1;
    const sim = createSceneSim({
      seed: 1,
      terrain: grassTerrain(24, 16),
      build: (s) => {
        hq = placeBuiltSandboxBuilding(s, BUILDING_HEADQUARTERS, 12, 6, HUMAN_PLAYER);
      },
    });
    sim.enqueueSetup({ kind: 'setStorageCapacity', factor: STORAGE_FACTOR });
    sim.step();
    const model = buildUnitPanelModel(sim.snapshot(), new Set([hq]), ctxOf(sim));
    if (model.kind !== 'building') throw new Error('expected a building model');
    const declared =
      sim.content.buildings
        .find((b) => b.typeId === BUILDING_HEADQUARTERS)
        ?.stock.find((slot) => slot.goodType === GOOD_WOOD)?.capacity ?? 0;
    expect(declared).toBeGreaterThan(0);
    expect(model.stock.find((row) => row.goodType === GOOD_WOOD)?.capacity).toBe(STORAGE_FACTOR * declared);
  });

  it('name what is left of the part-used unit on a shelf', () => {
    let hq: Entity | undefined;
    const sim = createSceneSim({
      seed: 1,
      terrain: grassTerrain(24, 16),
      build: (s) => {
        hq = placeBuiltSandboxBuilding(s, BUILDING_HEADQUARTERS, 12, 6, HUMAN_PLAYER);
      },
    });
    if (hq === undefined) throw new Error('setup: a headquarters');
    const QUARTER_USED = fx.div(fx.fromInt(1), fx.fromInt(4));
    components.setStockAmount(sim.world, hq, GOOD_TOOL_WOODEN, 3);
    components.setOpenedDegree(sim.world, hq, GOOD_TOOL_WOODEN, QUARTER_USED);
    sim.step();
    const model = buildUnitPanelModel(sim.snapshot(), new Set([hq]), ctxOf(sim));
    if (model.kind !== 'building') throw new Error('expected a building model');
    expect(model.stock.find((row) => row.goodType === GOOD_TOOL_WOODEN)).toMatchObject({
      amount: 3,
      openedPct: 75,
    });
    expect(model.stock.find((row) => row.goodType === GOOD_WOOD)?.openedPct).toBeUndefined();
  });

  it('leave out a product the nation may not make, until the workshop holds one', () => {
    let pottery: Entity | undefined;
    const sim = createSceneSim({
      seed: 1,
      terrain: grassTerrain(24, 16),
      build: (s) => {
        pottery = placeBuiltSandboxBuilding(s, BUILDING_POTTERY_01, 12, 6, HUMAN_PLAYER);
      },
    });
    sim.step();
    if (pottery === undefined) throw new Error('setup: a pottery');
    const house = pottery;
    const shelved = (allowed: boolean): number[] => {
      const ctx = { ...ctxOf(sim), goodAllowed: (good: number) => allowed || good !== GOOD_TILE };
      const model = buildUnitPanelModel(sim.snapshot(), new Set([house]), ctx);
      if (model.kind !== 'building') throw new Error('expected a building model');
      return model.stock.map((row) => row.goodType);
    };
    expect(shelved(true)).toEqual(expect.arrayContaining([GOOD_BRICK, GOOD_TILE]));
    expect(shelved(false)).toContain(GOOD_BRICK);
    expect(shelved(false)).not.toContain(GOOD_TILE);
    sim.world.mut(house, components.Stockpile).amounts.set(GOOD_TILE, 1);
    sim.step();
    expect(shelved(false)).toContain(GOOD_TILE);
  });
});

describe('the construction rows of a site panel', () => {
  it('ask for the bill the building cost factor charges', () => {
    let site = -1;
    const sim = createSceneSim({
      seed: 1,
      terrain: grassTerrain(24, 16),
      build: (s) => {
        site = placeSandboxSite(s, BUILDING_FARM, 12, 6, HUMAN_PLAYER);
      },
    });
    sim.enqueueSetup({ kind: 'setCustomRules', buildingCostFactor: COST_FACTOR });
    sim.step();
    const model = buildUnitPanelModel(sim.snapshot(), new Set([site]), ctxOf(sim));
    if (model.kind !== 'building') throw new Error('expected a building model');
    const bill = systems.houseCostOf(sim.content, sim.world.get(site as Entity, components.Building));
    expect(bill.length).toBeGreaterThan(0);
    expect(model.construction?.rows.map((row) => [row.goodType, row.needed])).toEqual(
      bill.map((line) => [line.goodType, line.amount * COST_FACTOR]),
    );
  });

  it('ask for the bill of the house the site stands as, not what its type costs', () => {
    const OWN_BRICKS = 7;
    const content = sandboxContent();
    const own = systems.placingHouse(content, BUILDING_FARM, PRIMARY_TRIBE).look;
    const priced = {
      ...content,
      buildingLooks: content.buildingLooks.map((row, look) =>
        look === own ? { ...row, construction: [{ goodType: GOOD_BRICK, amount: OWN_BRICKS }] } : row,
      ),
    };
    let site = -1;
    const scene = {
      seed: 1,
      terrain: grassTerrain(24, 16),
      build: (s: Simulation) => {
        site = placeSandboxSite(s, BUILDING_FARM, 12, 6, HUMAN_PLAYER);
      },
    };
    const sim = createSceneSim(scene, { content: priced });
    sim.step();
    const model = buildUnitPanelModel(sim.snapshot(), new Set([site]), ctxOf(sim));
    if (model.kind !== 'building') throw new Error('expected a building model');
    expect(model.construction?.rows.map((row) => [row.goodType, row.needed])).toEqual([
      [GOOD_BRICK, OWN_BRICKS],
    ]);
  });
});

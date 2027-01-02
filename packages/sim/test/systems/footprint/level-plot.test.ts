import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  BerryBush,
  Building,
  Felling,
  LevelPlot,
  Position,
  Resource,
  TreeGrowth,
  Upgrading,
} from '../../../src/components/index.js';
import { ONE } from '../../../src/core/fixed.js';
import type { Entity } from '../../../src/ecs/world.js';
import {
  exportSaveGame,
  parseSaveGame,
  restoreSimulation,
  Simulation,
  serializeSaveGame,
} from '../../../src/index.js';
import { positionOfNode } from '../../../src/nav/halfcell.js';
import {
  nothingToUpgrade,
  upgradeCandidate,
} from '../../../src/systems/computer-player/build-order/steps/status.js';
import { liftTarget } from '../../../src/systems/computer-player/top-tier.js';
import { stampResourceFootprintData } from '../../../src/systems/footprint/index.js';
import { fieldZones } from '../../../src/systems/settlers/targets/field-zones.js';
import { placing } from '../../fixtures/buildings.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { terrainOf } from '../../fixtures/terrain.js';
import { ctxOf, grassMap, placementContent, VIKING } from './building-placement/support.js';

/** A house placed for its own level alone stands where a chain would not fit, and rises only while the
 *  ground of its next level is free. */

const STORE = 81;
const GREAT_STORE = 82;
const TIMBER = 5;
const SEAT = 0;
/** The first level stands on one node and the second on four in a row; the margin goes round all four. */
const WALLS = [0, 1, 2, 3].map((dx) => ({ dx, dy: 0 }));
const CHAIN = {
  familyBody: WALLS,
  reserved: [-1, 0, 1].flatMap((dy) => [-1, 0, 1, 2, 3, 4].map((dx) => ({ dx, dy }))),
  door: { dx: 0, dy: 1 },
};

/** A house whose upgrade puts a wall on either side of its door, which then opens downwards alone, onto a
 *  row its records leave out of its margin, as the extracted ones do. A third level changes only the back. */
const ALCOVE = 83;
const DEEP_ALCOVE = 84;
const TALL_ALCOVE = 85;
const ALCOVE_FRONT = [0, 1, 2].map((dx) => ({ dx, dy: 0 }));
const ALCOVE_DEEP = [...ALCOVE_FRONT, { dx: 0, dy: 1 }, { dx: 2, dy: 1 }];
const ALCOVE_TALL = [...ALCOVE_DEEP, { dx: 1, dy: -1 }];
const ALCOVE_PLOT = {
  familyBody: ALCOVE_TALL,
  reserved: [-2, -1, 0, 1].flatMap((dy) => [-1, 0, 1, 2, 3].map((dx) => ({ dx, dy }))),
  door: { dx: 1, dy: 1 },
};
/** A row of walls whose records give it no margin, so it may stand right against another house. */
const SLAB = 86;
const LONG_SLAB = 87;
const SLAB_WALLS = [0, 1, 2, 3, 4, 5].map((dx) => ({ dx, dy: 0 }));
const SLAB_PLOT = {
  familyBody: SLAB_WALLS,
  reserved: [...SLAB_WALLS, { dx: 0, dy: 1 }],
  door: { dx: 0, dy: 1 },
};
const ALCOVE_AT = { hx: 12, hy: 6 };
/** Its long walls close the row below the alcove's door; its short ones stop before it. */
const SLAB_AT = { hx: 9, hy: 8 };

const FIRST = { hx: 6, hy: 6 };
/** On the first store's later walls, clear of the ground its present level needs. */
const OVER_GROWTH = { hx: 9, hy: 6 };

function content() {
  const base = placementContent();
  const store = { kind: 'storage', workers: [], stock: [], recipes: [] };
  return parseContentSet(
    withLooks({
      ...base,
      buildings: [
        ...base.buildings,
        {
          ...store,
          typeId: STORE,
          id: 'store',
          upgradeTarget: GREAT_STORE,
          footprint: { ...CHAIN, blocked: WALLS.slice(0, 1) },
        },
        {
          ...store,
          typeId: GREAT_STORE,
          id: 'great_store',
          construction: [{ goodType: TIMBER, amount: 1 }],
          footprint: { ...CHAIN, blocked: WALLS },
        },
        {
          ...store,
          typeId: ALCOVE,
          id: 'alcove',
          upgradeTarget: DEEP_ALCOVE,
          footprint: { ...ALCOVE_PLOT, blocked: ALCOVE_FRONT },
        },
        {
          ...store,
          typeId: DEEP_ALCOVE,
          id: 'deep_alcove',
          upgradeTarget: TALL_ALCOVE,
          construction: [{ goodType: TIMBER, amount: 1 }],
          footprint: { ...ALCOVE_PLOT, blocked: ALCOVE_DEEP },
        },
        {
          ...store,
          typeId: TALL_ALCOVE,
          id: 'tall_alcove',
          construction: [{ goodType: TIMBER, amount: 1 }],
          footprint: { ...ALCOVE_PLOT, blocked: ALCOVE_TALL },
        },
        {
          ...store,
          typeId: SLAB,
          id: 'slab',
          upgradeTarget: LONG_SLAB,
          footprint: { ...SLAB_PLOT, blocked: SLAB_WALLS.slice(0, 1) },
        },
        {
          ...store,
          typeId: LONG_SLAB,
          id: 'long_slab',
          construction: [{ goodType: TIMBER, amount: 1 }],
          footprint: { ...SLAB_PLOT, blocked: SLAB_WALLS },
        },
      ],
    }),
  );
}

function newSim(): Simulation {
  return new Simulation({ seed: 1, content: content(), map: grassMap(16, 8) });
}

interface Placing {
  readonly type?: number;
  readonly overUpgradeGround?: boolean;
  /** As a map puts it down, past the ground rule. */
  readonly force?: boolean;
}

function placeAs(sim: Simulation, at: { hx: number; hy: number }, how: Placing): Entity | null {
  const { type = STORE, ...rule } = how;
  const before = new Set(sim.world.query(Building));
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, type, VIKING),
    x: at.hx,
    y: at.hy,
    owner: SEAT,
    ignoreTechnology: true,
    ...rule,
  });
  sim.step();
  expect(sim.world.verifyCaches()).toEqual([]);
  return [...sim.world.query(Building)].find((e) => !before.has(e)) ?? null;
}

function place(sim: Simulation, at: { hx: number; hy: number }, overUpgradeGround?: boolean): Entity | null {
  return placeAs(sim, at, overUpgradeGround === undefined ? {} : { overUpgradeGround });
}

function placed(sim: Simulation, at: { hx: number; hy: number }, overUpgradeGround?: boolean): Entity {
  const e = place(sim, at, overUpgradeGround);
  if (e === null) throw new Error(`no store at ${at.hx},${at.hy}`);
  return e;
}

function stands(sim: Simulation, at: { hx: number; hy: number }, how: Placing): Entity {
  const e = placeAs(sim, at, how);
  if (e === null) throw new Error(`no house at ${at.hx},${at.hy}`);
  return e;
}

function upgrade(sim: Simulation, building: Entity): boolean {
  sim.enqueueSetup({ kind: 'upgradeBuilding', building });
  sim.step();
  expect(sim.world.verifyCaches()).toEqual([]);
  return sim.world.has(building, Upgrading);
}

function demolish(sim: Simulation, building: Entity): void {
  sim.enqueueSetup({ kind: 'demolish', building });
  sim.step();
}

describe('a house over upgrade ground', () => {
  it('stands on ground another keeps for its upgrade only when told to', () => {
    const sim = newSim();
    placed(sim, FIRST);
    expect(place(sim, OVER_GROWTH)).toBeNull();
    const probe = (overUpgradeGround: boolean) =>
      sim
        .placementProbe(placing(sim.content, STORE, VIKING).look, { gated: false, overUpgradeGround })
        ?.canPlace(OVER_GROWTH.hx, OVER_GROWTH.hy);
    expect([probe(false), probe(true)]).toEqual([false, true]);
    expect(sim.world.has(placed(sim, OVER_GROWTH, true), LevelPlot)).toBe(true);
  });

  it('never stands on the ground another needs for its present level', () => {
    const sim = newSim();
    placed(sim, FIRST);
    expect(place(sim, { hx: FIRST.hx + 1, hy: FIRST.hy }, true)).toBeNull();
    expect(place(sim, { hx: FIRST.hx + 2, hy: FIRST.hy }, true)).toBeNull();
  });

  it('keeps no ground for itself, so a normal house may follow beside it', () => {
    const plain = newSim();
    placed(plain, FIRST);
    expect(place(plain, OVER_GROWTH)).toBeNull();
    const level = newSim();
    placed(level, FIRST, true);
    expect(place(level, OVER_GROWTH)).not.toBeNull();
  });

  it('refuses the upgrade of either house until the other is gone', () => {
    const sim = newSim();
    const first = placed(sim, FIRST);
    const second = placed(sim, OVER_GROWTH, true);
    expect(sim.tierWithoutRoom(first)).toBe(GREAT_STORE);
    expect(upgrade(sim, first)).toBe(false);
    expect(sim.world.get(first, Building).built).toBe(ONE);

    demolish(sim, second);
    expect(sim.tierWithoutRoom(first)).toBeNull();
    expect(upgrade(sim, first)).toBe(true);
  });

  it('holds the ground of the level it rises to from the start of the upgrade, and frees it on a cancel', () => {
    const sim = newSim();
    const first = placed(sim, FIRST, true);
    expect(upgrade(sim, first)).toBe(true);
    expect(place(sim, OVER_GROWTH, true)).toBeNull();
    sim.enqueueSetup({ kind: 'cancelUpgrade', building: first });
    sim.step();
    expect(place(sim, OVER_GROWTH, true)).not.toBeNull();
    expect(upgrade(sim, first)).toBe(false);
  });

  it('leaves the computer nothing to upgrade while the ground is taken', () => {
    const sim = newSim();
    const first = placed(sim, FIRST);
    const target = sim.content.buildings.find((type) => type.typeId === GREAT_STORE);
    if (target === undefined) throw new Error('no great store');
    const ctx = ctxOf(sim);
    const asks = () => [
      upgradeCandidate(sim.world, ctx, [first], target),
      nothingToUpgrade(sim.world, ctx, [first], target),
      liftTarget(sim.world, ctx, SEAT, first)?.typeId,
    ];
    expect(asks()).toEqual([first, false, GREAT_STORE]);
    placed(sim, OVER_GROWTH, true);
    expect(asks()).toEqual([null, true, undefined]);
  });

  it('survives a save, and both runs go on alike', () => {
    const sim = newSim();
    const first = placed(sim, FIRST, true);
    const second = placed(sim, OVER_GROWTH, true);
    const restored = restoreSimulation(parseSaveGame(JSON.parse(serializeSaveGame(exportSaveGame(sim)))), {
      content: sim.content,
      map: grassMap(16, 8),
    });
    expect(restored.world.has(first, LevelPlot)).toBe(true);
    for (const run of [sim, restored]) {
      expect(upgrade(run, first)).toBe(false);
      demolish(run, second);
      expect(upgrade(run, first)).toBe(true);
    }
    expect(restored.hashState()).toBe(sim.hashState());
  });
});

describe('the doors round a tight house', () => {
  const over = true;

  it('refuses the upgrade that would close its own door, until the other house is gone', () => {
    const sim = newSim();
    const alcove = stands(sim, ALCOVE_AT, { type: ALCOVE });
    const slab = stands(sim, SLAB_AT, { type: LONG_SLAB, overUpgradeGround: over });
    expect(sim.tierWithoutRoom(alcove)).toBe(DEEP_ALCOVE);
    expect(upgrade(sim, alcove)).toBe(false);

    demolish(sim, slab);
    expect(sim.tierWithoutRoom(alcove)).toBeNull();
    expect(upgrade(sim, alcove)).toBe(true);
  });

  it("refuses the upgrade that would close a neighbour's door", () => {
    const sim = newSim();
    const slab = stands(sim, SLAB_AT, { type: SLAB });
    expect(sim.tierWithoutRoom(slab)).toBeNull();
    const alcove = stands(sim, ALCOVE_AT, { type: DEEP_ALCOVE, overUpgradeGround: over });
    expect(sim.tierWithoutRoom(slab)).toBe(LONG_SLAB);
    expect(upgrade(sim, slab)).toBe(false);

    demolish(sim, alcove);
    expect(upgrade(sim, slab)).toBe(true);
  });

  it('counts the walls a neighbour is rising to', () => {
    const sim = newSim();
    const slab = stands(sim, SLAB_AT, { type: SLAB });
    const alcove = stands(sim, ALCOVE_AT, { type: ALCOVE, overUpgradeGround: over });
    expect([sim.tierWithoutRoom(slab), sim.tierWithoutRoom(alcove)]).toEqual([null, null]);
    expect(upgrade(sim, slab)).toBe(true);
    expect(sim.tierWithoutRoom(alcove)).toBe(DEEP_ALCOVE);
  });

  it('does not hold a door that was closed before against the upgrade', () => {
    const sim = newSim();
    const alcove = stands(sim, ALCOVE_AT, { type: DEEP_ALCOVE });
    stands(sim, SLAB_AT, { type: LONG_SLAB, force: true });
    expect(sim.tierWithoutRoom(alcove)).toBeNull();
    expect(upgrade(sim, alcove)).toBe(true);
  });

  it("places no house that would close a neighbour's door or its own", () => {
    const beside = newSim();
    stands(beside, ALCOVE_AT, { type: DEEP_ALCOVE });
    expect(placeAs(beside, SLAB_AT, { type: LONG_SLAB, overUpgradeGround: over })).toBeNull();
    expect(placeAs(beside, SLAB_AT, { type: SLAB, overUpgradeGround: over })).not.toBeNull();

    const own = newSim();
    stands(own, SLAB_AT, { type: LONG_SLAB });
    expect(placeAs(own, ALCOVE_AT, { type: DEEP_ALCOVE, overUpgradeGround: over })).toBeNull();
    expect(placeAs(own, ALCOVE_AT, { type: ALCOVE, overUpgradeGround: over })).not.toBeNull();
  });
});

describe('the ground a tight house takes from nature', () => {
  /** On the chain's ground, off the first level's. */
  const GROWTH_NODE = { hx: 8, hy: 7 };
  const CHOP_ATOMIC = 24;

  function planted(sim: Simulation): { bush: Entity; sapling: Entity } {
    const bush = sim.world.create();
    sim.world.add(bush, Position, positionOfNode(GROWTH_NODE.hx, GROWTH_NODE.hy));
    sim.world.add(bush, BerryBush, { stage: 'ripe' });
    const sapling = sim.world.create();
    sim.world.add(sapling, Position, positionOfNode(GROWTH_NODE.hx, GROWTH_NODE.hy));
    sim.world.add(sapling, Resource, { goodType: TIMBER, remaining: 0, harvestAtomic: CHOP_ATOMIC });
    stampResourceFootprintData(sim.world, sapling, { walk: [], build: [], work: [] });
    sim.world.add(sapling, Felling, { chops: 0 });
    sim.world.add(sapling, TreeGrowth, { level: 1, levels: 3, wood: 3 });
    return { bush, sapling };
  }

  function fieldBarred(sim: Simulation): boolean {
    const terrain = terrainOf(sim);
    return fieldZones(sim.world, sim.content, terrain).has(terrain.nodeAt(GROWTH_NODE.hx, GROWTH_NODE.hy));
  }

  it('is its own level until the upgrade that needs more', () => {
    const sim = newSim();
    const { bush, sapling } = planted(sim);
    expect(fieldBarred(sim)).toBe(false);
    const store = placed(sim, FIRST, true);
    expect(fieldBarred(sim)).toBe(false);
    expect([sim.world.isAlive(bush), sim.world.isAlive(sapling)]).toEqual([true, true]);

    expect(upgrade(sim, store)).toBe(true);
    expect(fieldBarred(sim)).toBe(true);
    expect([sim.world.isAlive(bush), sim.world.isAlive(sapling)]).toEqual([false, false]);
    sim.enqueueSetup({ kind: 'cancelUpgrade', building: store });
    sim.step();
    expect(fieldBarred(sim)).toBe(false);
    expect(sim.world.verifyCaches()).toEqual([]);
  });

  it('is the whole chain for a house placed normally', () => {
    const sim = newSim();
    const { bush, sapling } = planted(sim);
    placed(sim, FIRST);
    expect(fieldBarred(sim)).toBe(true);
    expect([sim.world.isAlive(bush), sim.world.isAlive(sapling)]).toEqual([false, false]);
  });
});

import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { Building, LevelPlot, Upgrading } from '../../../src/components/index.js';
import { ONE } from '../../../src/core/fixed.js';
import type { Entity } from '../../../src/ecs/world.js';
import {
  exportSaveGame,
  parseSaveGame,
  restoreSimulation,
  Simulation,
  serializeSaveGame,
} from '../../../src/index.js';
import {
  nothingToUpgrade,
  upgradeCandidate,
} from '../../../src/systems/computer-player/build-order/steps/status.js';
import { liftTarget } from '../../../src/systems/computer-player/top-tier.js';
import { placing } from '../../fixtures/buildings.js';
import { withLooks } from '../../fixtures/content/looks.js';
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
      ],
    }),
  );
}

function newSim(): Simulation {
  return new Simulation({ seed: 1, content: content(), map: grassMap(16, 8) });
}

function place(sim: Simulation, at: { hx: number; hy: number }, overUpgradeGround?: boolean): Entity | null {
  const before = new Set(sim.world.query(Building));
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, STORE, VIKING),
    x: at.hx,
    y: at.hy,
    owner: SEAT,
    ignoreTechnology: true,
    ...(overUpgradeGround === undefined ? {} : { overUpgradeGround }),
  });
  sim.step();
  expect(sim.world.verifyCaches()).toEqual([]);
  return [...sim.world.query(Building)].find((e) => !before.has(e)) ?? null;
}

function placed(sim: Simulation, at: { hx: number; hy: number }, overUpgradeGround?: boolean): Entity {
  const e = place(sim, at, overUpgradeGround);
  if (e === null) throw new Error(`no store at ${at.hx},${at.hy}`);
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

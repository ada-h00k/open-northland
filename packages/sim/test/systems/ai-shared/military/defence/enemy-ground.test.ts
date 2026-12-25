import { describe, expect, it } from 'vitest';
import { Building, Damaged, Settler } from '../../../../../src/components/index.js';
import type { Entity } from '../../../../../src/ecs/world.js';
import { Simulation } from '../../../../../src/index.js';
import type { TerrainGraph } from '../../../../../src/nav/terrain/index.js';
import { homeBuildings } from '../../../../../src/systems/ai-shared/home-roster.js';
import {
  answerableRaid,
  enemyGroundOf,
} from '../../../../../src/systems/ai-shared/military/defence/index.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing } from '../../../../fixtures/buildings.js';
import { ctxOf } from '../../../../fixtures/context.js';
import { grassNodeMap } from '../../../../fixtures/terrain.js';

const VIKING = 1;
const SEAT = 2;
const FOE = 3;
const HQ_TYPE = 1;
const FARM_TYPE = 5;
const SPEARMAN = 32;

/** Two headquarters 40 map points apart on one row, each house bow reaching past the middle between them. */
const HOME = { x: 20, y: 48 };
const FOE_HOME = { x: 60, y: 48 };
/** Nearer the seat's headquarters than the enemy's, and in both houses' reach. */
const OUR_SIDE = { x: 36, y: 48 };
/** Nearer the enemy's, and in both houses' reach. */
const THEIR_SIDE = { x: 46, y: 48 };
/** Nearer {@link THEIR_SIDE} than the enemy's headquarters is. */
const OUTER_FARM = { x: 40, y: 56 };

function place(sim: Simulation, buildingType: number, at: { x: number; y: number }, owner: number): void {
  sim.enqueueSetup({ kind: 'placeBuilding', ...placing(sim.content, buildingType, VIKING), ...at, owner });
  sim.step();
}

function twoTowns(): Simulation {
  const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(128, 96) });
  place(sim, HQ_TYPE, HOME, SEAT);
  place(sim, HQ_TYPE, FOE_HOME, FOE);
  return sim;
}

function terrainOf(sim: Simulation): TerrainGraph {
  if (sim.terrain === undefined) throw new Error('setup: no terrain');
  return sim.terrain;
}

function spawnFoe(sim: Simulation, at: { x: number; y: number }): Entity {
  const before = new Set(sim.world.query(Settler));
  sim.enqueueSetup({ kind: 'spawnSettler', jobType: SPEARMAN, ...at, tribe: VIKING, owner: FOE });
  sim.step();
  const spawned = [...sim.world.query(Settler)].find((e) => !before.has(e));
  if (spawned === undefined) throw new Error('setup: the spawn was refused');
  return spawned;
}

function raidOn(sim: Simulation): Entity | null {
  const ctx = ctxOf(sim);
  const owned = homeBuildings(sim.world, ctx, SEAT);
  return answerableRaid(sim.world, ctx, terrainOf(sim), SEAT, owned)?.entity ?? null;
}

describe("computer defence - the enemy town's ground", () => {
  it("is the ground in reach of an enemy shelter and nearer to it than to the seat's own", () => {
    const sim = twoTowns();
    const ctx = ctxOf(sim);
    const ground = enemyGroundOf(sim.world, ctx, terrainOf(sim), SEAT, homeBuildings(sim.world, ctx, SEAT));
    expect(ground.holds(THEIR_SIDE.x, THEIR_SIDE.y)).toBe(true);
    expect(ground.holds(OUR_SIDE.x, OUR_SIDE.y)).toBe(false);
    // Past the reach of every bow the land is nobody's.
    expect(ground.holds(FOE_HOME.x + 60, FOE_HOME.y)).toBe(false);
  });

  it('goes out at a raider on its own side, never at a man standing in his own town', () => {
    const inHisTown = twoTowns();
    spawnFoe(inHisTown, THEIR_SIDE);
    expect(raidOn(inHisTown)).toBeNull();

    const inOurs = twoTowns();
    expect(raidOn(inOurs)).toBeNull();
    const raider = spawnFoe(inOurs, OUR_SIDE);
    expect(raidOn(inOurs)).toBe(raider);
  });

  it('goes out at a man razing an outer farm, though his own town stands nearer than the shelters', () => {
    const sim = twoTowns();
    place(sim, FARM_TYPE, OUTER_FARM, SEAT);
    const raider = spawnFoe(sim, THEIR_SIDE);
    expect(raidOn(sim)).toBeNull();
    const farm = [...sim.world.query(Building)].find(
      (e) => sim.world.get(e, Building).buildingType === FARM_TYPE,
    );
    if (farm === undefined) throw new Error('setup: the farm was refused');
    sim.world.add(farm, Damaged, { lastHitTick: ctxOf(sim).tick });
    expect(raidOn(sim)).toBe(raider);
  });

  it('counts only houses that can take defence mode', () => {
    const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(128, 96) });
    place(sim, HQ_TYPE, HOME, SEAT);
    place(sim, FARM_TYPE, FOE_HOME, FOE);
    expect([...sim.world.query(Building)]).toHaveLength(2);
    const raider = spawnFoe(sim, THEIR_SIDE);
    expect(raidOn(sim)).toBe(raider);
  });
});

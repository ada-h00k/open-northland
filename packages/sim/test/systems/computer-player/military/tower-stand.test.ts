import { describe, expect, it } from 'vitest';
import { Building, Owner } from '../../../../src/components/index.js';
import { CommandQueue } from '../../../../src/core/command-queue.js';
import { PersonalNames } from '../../../../src/core/personal-names.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { EventBuffer, Rng, Simulation } from '../../../../src/index.js';
import type { HalfCellNode } from '../../../../src/nav/halfcell.js';
import type { TerrainGraph } from '../../../../src/nav/terrain/index.js';
import { NO_ENEMY_GROUND } from '../../../../src/systems/ai-shared/military/defence/index.js';
import type { StandGround } from '../../../../src/systems/computer-player/military/temple-station.js';
import {
  STAND_BEHIND_TOWERS_NODES,
  towerStandToward,
} from '../../../../src/systems/computer-player/military/tower-stand.js';
import type { SystemContext } from '../../../../src/systems/context.js';
import { dynamicBlockOverlay } from '../../../../src/systems/footprint/index.js';
import { entityNode } from '../../../../src/systems/spatial/nodes.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { placing } from '../../../fixtures/buildings.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';

/** Where a seat awaiting a scripted attack stands its army: behind its towers facing the attacks. */

const VIKING = 1;
const SEAT = 2;
const HQ_TYPE = 1;
const TOWER_TYPE = 15;
/** The defence suite's seed, so the garrison posting rolls as it does there. */
const SEED = 7;
/** A tower toward where the attacks come from, and the base west of it. */
const STAND_TOWER = { x: 56, y: 40 };
const STAND_BASE = { x: 16, y: 40 };
const ATTACK_ORIGIN = { hx: 120, hy: 40 };
const BASE: HalfCellNode = { hx: STAND_BASE.x, hy: STAND_BASE.y };

function aiSim(): Simulation {
  return new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(128, 96) });
}

function terrainOf(sim: Simulation): TerrainGraph {
  const terrain = sim.terrain;
  if (terrain === undefined) throw new Error('setup: the fixture map builds no terrain graph');
  return terrain;
}

function ctxOf(sim: Simulation): SystemContext {
  return {
    content: aiContent(),
    rng: new Rng(SEED),
    names: new PersonalNames(1, []),
    tick: 0,
    events: new EventBuffer(),
    commands: new CommandQueue(),
    terrain: terrainOf(sim),
  };
}

function place(sim: Simulation, buildingType: number, at: { x: number; y: number }): Entity {
  const before = new Set(sim.world.query(Building));
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, buildingType, VIKING),
    x: at.x,
    y: at.y,
    owner: SEAT,
  });
  sim.step();
  const placed = [...sim.world.query(Building)].find((e) => !before.has(e));
  if (placed === undefined) throw new Error(`setup: building ${buildingType} was refused`);
  return placed;
}

function nodeOf(sim: Simulation, e: Entity): { x: number; y: number } {
  const terrain = terrainOf(sim);
  return terrain.coordsOf(entityNode(sim.world, terrain, e));
}

function owned(sim: Simulation): Entity[] {
  return [...sim.world.query(Building)].filter((e) => sim.world.get(e, Owner).player === SEAT);
}

function standOf(sim: Simulation, temples: readonly HalfCellNode[] = []): { x: number; y: number } | null {
  const terrain = terrainOf(sim);
  const ctx = ctxOf(sim);
  const blocked = dynamicBlockOverlay(sim.world, ctx, terrain);
  const ground: StandGround = { temples, blocked, enemyGround: NO_ENEMY_GROUND };
  const door = terrain.nodeAt(STAND_BASE.x, STAND_BASE.y);
  const stand = towerStandToward(sim.world, ctx, terrain, owned(sim), BASE, ATTACK_ORIGIN, door, ground);
  return stand === null ? null : terrain.coordsOf(stand);
}

describe('towerStandToward - the stand under the tower line', () => {
  it('stands behind the tower facing the attacks, its crew among the men who wait, toward the base and under its reach', () => {
    const sim = aiSim();
    place(sim, HQ_TYPE, STAND_BASE);
    const towerAt = nodeOf(sim, place(sim, TOWER_TYPE, STAND_TOWER));
    const at = standOf(sim);
    if (at === null) throw new Error('expected a stand behind the tower');
    expect(at.x).toBeLessThan(towerAt.x);
    expect(at.x).toBeGreaterThan(STAND_BASE.x);
    expect(towerAt.x - at.x).toBeLessThanOrEqual(STAND_BEHIND_TOWERS_NODES + 1);
    expect(Math.abs(at.y - towerAt.y)).toBeLessThanOrEqual(1);
  });
});

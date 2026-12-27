import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { appendDeathRecord, Building, RallyPoint } from '../../../../src/components/index.js';
import { CommandQueue } from '../../../../src/core/command-queue.js';
import { PersonalNames } from '../../../../src/core/personal-names.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { EventBuffer, Rng, Simulation } from '../../../../src/index.js';
import { homeBuildings } from '../../../../src/systems/ai-shared/home-roster.js';
import { enemyGroundOf } from '../../../../src/systems/ai-shared/military/defence/index.js';
import { minutesToTicks } from '../../../../src/systems/computer-player/game-phase.js';
import { rallyOrders } from '../../../../src/systems/computer-player/military/rally-stand.js';
import { standGroundOf } from '../../../../src/systems/computer-player/military/temple-station.js';
import type { SystemContext } from '../../../../src/systems/context.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { placing } from '../../../fixtures/buildings.js';
import { withLooks } from '../../../fixtures/content/looks.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';
import { BARRACKS_TYPE, HOME_TYPE, HQ_TYPE, SEAT, SPEARMAN, VIKING } from '../support.js';

/** Where a computer seat keeps its barracks' rally flag while no tower of its own is manned. */

const RIVAL = 3;
const BASE = { x: 20, y: 40 };
const BARRACKS = { x: 30, y: 40 };
/** The seat's building nearest the rival: the settlement's edge on that side. */
const EDGE_HOME = { x: 50, y: 40 };
const RIVAL_BASE = { x: 110, y: 40 };
/** A rival so near that the ground past that edge lies in his bows' reach. */
const NEXT_DOOR = { x: 80, y: 40 };
const TEMPLE_TYPE = 30;
/** Behind the base, so the edge stand toward the rival lies outside its aura's station. */
const TEMPLE = { x: 8, y: 40 };

function templeContent(): ContentSet {
  const base = aiContent();
  return parseContentSet(
    withLooks({
      ...base,
      buildings: [
        ...base.buildings,
        { typeId: TEMPLE_TYPE, id: 'work_temple', kind: 'workplace', prayerSite: 'temple' },
      ],
    }),
  );
}

function setup(
  temple = false,
  rivalBase = RIVAL_BASE,
): { sim: Simulation; ctx: SystemContext; barracks: Entity } {
  const content = temple ? templeContent() : aiContent();
  const sim = new Simulation({ seed: 1, content, map: grassNodeMap(128, 96) });
  const terrain = sim.terrain;
  if (terrain === undefined) throw new Error('setup: the fixture map builds no terrain graph');
  sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: RIVAL, tribes: [VIKING] });
  const place = (buildingType: number, at: { x: number; y: number }, owner: number): Entity => {
    const before = new Set(sim.world.query(Building));
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, buildingType, VIKING),
      ...at,
      owner,
      force: true,
    });
    sim.step();
    const placed = [...sim.world.query(Building)].find((e) => !before.has(e));
    if (placed === undefined) throw new Error(`setup: building ${buildingType} was refused`);
    return placed;
  };
  place(HQ_TYPE, BASE, SEAT);
  const barracks = place(BARRACKS_TYPE, BARRACKS, SEAT);
  place(HOME_TYPE, EDGE_HOME, SEAT);
  place(HQ_TYPE, rivalBase, RIVAL);
  if (temple) place(TEMPLE_TYPE, TEMPLE, SEAT);
  const ctx: SystemContext = {
    content,
    rng: new Rng(1),
    names: new PersonalNames(1, []),
    tick: 0,
    events: new EventBuffer(),
    commands: new CommandQueue(),
    terrain,
  };
  return { sim, ctx, barracks };
}

function orderedRally(sim: Simulation, ctx: SystemContext) {
  const terrain = sim.terrain;
  if (terrain === undefined) throw new Error('setup: no terrain');
  const owned = homeBuildings(sim.world, ctx, SEAT);
  const ground = standGroundOf(
    sim.world,
    ctx,
    terrain,
    SEAT,
    enemyGroundOf(sim.world, ctx, terrain, SEAT, owned),
  );
  return rallyOrders(sim.world, ctx, terrain, SEAT, owned, ground);
}

describe('rallyOrders', () => {
  it("plants the flag past the settlement's edge toward the rival, then leaves the standing flag alone", () => {
    const { sim, ctx, barracks } = setup();
    const orders = orderedRally(sim, ctx);
    expect(orders).toHaveLength(1);
    const order = orders[0];
    if (order?.kind !== 'setRallyPoint') throw new Error('expected a rally order');
    expect(order.building).toBe(barracks);
    expect(order.x).toBeGreaterThan(EDGE_HOME.x);
    expect(order.x).toBeLessThan(RIVAL_BASE.x);

    sim.enqueueSetup(order);
    sim.step();
    expect(sim.world.has(barracks, RallyPoint)).toBe(true);
    expect(orderedRally(sim, ctx)).toHaveLength(0);
  });

  it('keeps the flag off the ground of a rival living next door, where the men called to it are called back', () => {
    for (const temple of [false, true]) {
      const { sim, ctx, barracks } = setup(temple, NEXT_DOOR);
      expect(orderedRally(sim, ctx)).toEqual([]);
      sim.enqueueSetup({ kind: 'setRallyPoint', building: barracks, x: EDGE_HOME.x + 8, y: EDGE_HOME.y });
      sim.step();
      expect(orderedRally(sim, ctx)).toEqual([{ kind: 'clearRallyPoint', building: barracks }]);
    }
  });

  it('takes the flag away while more of the enemy than of its own men stand there', () => {
    const { sim, ctx, barracks } = setup();
    const plant = orderedRally(sim, ctx)[0];
    if (plant?.kind !== 'setRallyPoint') throw new Error('expected a rally order');
    sim.enqueueSetup(plant);
    const band = (owner: number, count: number, y: number): void => {
      for (let i = 0; i < count; i++) {
        const at = { x: plant.x + 2 * i, y };
        sim.enqueueSetup({ kind: 'spawnSettler', jobType: SPEARMAN, ...at, tribe: VIKING, owner });
      }
      sim.step();
    };
    band(RIVAL, 5, plant.y - 6);
    expect(orderedRally(sim, ctx)).toEqual([{ kind: 'clearRallyPoint', building: barracks }]);
    band(SEAT, 6, plant.y + 6);
    expect(orderedRally(sim, ctx)).toEqual([]);
  });

  it('keeps the flag away from where its soldiers fell of late', () => {
    const { sim, ctx } = setup();
    const plant = orderedRally(sim, ctx)[0];
    if (plant?.kind !== 'setRallyPoint') throw new Error('expected a rally order');
    const FALLEN = 5;
    for (let i = 0; i < FALLEN; i++) {
      const at = { hx: plant.x, hy: plant.y + i };
      const man = { tick: ctx.tick, settler: sim.world.create(), tribe: VIKING, jobType: SPEARMAN, at };
      appendDeathRecord(sim.world, SEAT, { ...man, kind: 'soldier', cause: 'combat' });
    }
    expect(orderedRally(sim, ctx)).toEqual([]);
    expect(orderedRally(sim, { ...ctx, tick: ctx.tick + minutesToTicks(10) })).toEqual([plant]);
  });
});

import { hexDistanceBetween } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Carrying,
  GameBar,
  GameTrail,
  HUNTER_WORK_FLAG_RADIUS,
  TrailGround,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import type { Simulation } from '../../../src/index.js';
import type { TerrainMap } from '../../../src/nav/terrain/index.js';
import {
  surveyTrailGround,
  TRAIL_FARTHEST_NODES,
  TRAIL_NEAREST_NODES,
  WILD_GROUND_NODES,
} from '../../../src/systems/wildlife/trail-survey.js';
import { ctxOf } from '../../fixtures/context.js';
import {
  HOUSE_GAME,
  houseAt,
  hunterAt,
  hunterHouseSim,
  TOWN_STEP,
  townRound,
  WAREHOUSE,
} from '../../fixtures/hunter-house.js';
import { grassCellMap, waterColumnMap } from '../../fixtures/terrain.js';

const P0 = 0;
const MAP_CELLS = 100;
const HOUSE = { hx: 100, hy: 100 } as const;
/** Time for several hunts in the middle of a town. */
const TOWN_HUNT_TICKS = 6_000;

function surveyed(sim: Simulation, house: Entity) {
  const ctx = ctxOf(sim);
  if (ctx.terrain === undefined) throw new Error('the fixture has a map');
  surveyTrailGround(sim.world, ctx, ctx.terrain, house);
  const { terrain } = ctx;
  const ground = sim.world.get(house, TrailGround);
  const at = ground.spots.map((node) => ({ hx: terrain.xOf(node), hy: terrain.yOf(node) }));
  return { ...ground, at, out: at.map((n) => hexDistanceBetween(n.hx, n.hy, HOUSE.hx, HOUSE.hy)) };
}

function standing(map: TerrainMap = grassCellMap(MAP_CELLS, MAP_CELLS)) {
  const sim = hunterHouseSim(HOUSE_GAME, map);
  return { sim, house: houseAt(sim, HOUSE.hx, HOUSE.hy, P0) };
}

describe('the ground the hunters of a house set their signs on', () => {
  it('rings the house all round, on wild ground alone while there is enough of it', () => {
    const { sim, house } = standing();
    const shed = { hx: HOUSE.hx + TRAIL_NEAREST_NODES + 6, hy: HOUSE.hy };
    houseAt(sim, shed.hx, shed.hy, P0, WAREHOUSE);
    const { at, out, reach } = surveyed(sim, house);
    expect(Math.min(...out)).toBeGreaterThanOrEqual(TRAIL_NEAREST_NODES - 1);
    expect(Math.max(...out)).toBeLessThanOrEqual(TRAIL_FARTHEST_NODES + 1);
    for (const n of at)
      expect(hexDistanceBetween(n.hx, n.hy, shed.hx, shed.hy)).toBeGreaterThan(WILD_GROUND_NODES);
    expect(reach).toBe(HUNTER_WORK_FLAG_RADIUS);
  });

  it('leaves out a far bank only a long detour leads to', () => {
    const river = HOUSE.hx / 2 + 6;
    const { sim, house } = standing(waterColumnMap(MAP_CELLS, MAP_CELLS, river, 2));
    const { at } = surveyed(sim, house);
    expect(at.length).toBeGreaterThan(0);
    expect(at.filter((n) => n.hx > 2 * river)).toEqual([]);
  });

  it('lies farther out once a town has grown over the near one', () => {
    const { sim, house } = standing();
    townRound(sim, HOUSE.hx, HOUSE.hy, P0, TRAIL_FARTHEST_NODES);
    const { out, reach } = surveyed(sim, house);
    expect(out.length).toBeGreaterThan(0);
    expect(Math.min(...out)).toBeGreaterThan(TRAIL_FARTHEST_NODES);
    expect(reach).toBeGreaterThan(HUNTER_WORK_FLAG_RADIUS);
  });

  it('is the gaps between houses in a town with no end, never nothing', () => {
    const { sim, house } = standing();
    townRound(sim, HOUSE.hx, HOUSE.hy, P0, HOUSE.hx);
    expect(surveyed(sim, house).at.length).toBeGreaterThan(0);
  });

  it('gives game in a town with one lone clearing as in one with none', () => {
    const { sim, house } = standing();
    const clearing = { hx: HOUSE.hx + 3 * TOWN_STEP, hy: HOUSE.hy };
    townRound(sim, HOUSE.hx, HOUSE.hy, P0, HOUSE.hx, [
      clearing,
      { ...clearing, hy: clearing.hy + TOWN_STEP },
    ]);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy + 2, house);
    let kills = 0;
    let carried = false;
    for (let i = 0; i < TOWN_HUNT_TICKS; i++) {
      sim.step();
      const carries = sim.world.has(hunter, Carrying);
      if (carries && !carried) kills++;
      carried = carries;
    }
    expect(kills).toBeGreaterThan(0);
  });

  it('keeps a hunter off a far bank his steps from trail to trail could lead him round to', () => {
    // The river runs a few steps east of the house and its ford lies at the edge of the near ring.
    const river = HOUSE.hx / 2 + 6;
    const fordRows = MAP_CELLS - (HOUSE.hy + 34) / 2;
    const { sim, house } = standing(waterColumnMap(MAP_CELLS, MAP_CELLS, river, fordRows));
    const banks = surveyed(sim, house).at;
    const { terrain } = ctxOf(sim);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy + 2, house);
    const looked: { hx: number; hy: number }[] = [];
    for (let i = 0; i < 12_000; i++) {
      sim.step();
      sim.world.add(hunter, GameBar, { filled: 0, lastSign: 0, wider: null });
      const spot = sim.world.tryGet(hunter, GameTrail)?.spot ?? null;
      if (spot !== null && terrain !== undefined)
        looked.push({ hx: terrain.xOf(spot), hy: terrain.yOf(spot) });
    }
    expect(looked.length).toBeGreaterThan(0);
    for (const spot of looked) expect(banks).toContainEqual(spot);
  });

  it('keeps nearer the houses than wild ground lies where the town leaves no more', () => {
    const { sim, house } = standing();
    // Warehouses just far enough apart for a sign between them, none of it wild.
    for (let hx = HOUSE.hx - 60; hx <= HOUSE.hx + 60; hx += 2 * WILD_GROUND_NODES - 10)
      for (let hy = HOUSE.hy - 60; hy <= HOUSE.hy + 60; hy += 2 * WILD_GROUND_NODES - 10)
        if (hx !== HOUSE.hx || hy !== HOUSE.hy) houseAt(sim, hx, hy, P0, WAREHOUSE);
    const { at, out } = surveyed(sim, house);
    expect(at.length).toBeGreaterThan(0);
    expect(Math.max(...out)).toBeLessThanOrEqual(TRAIL_FARTHEST_NODES + 1);
  });

  it('is looked over again only once the last survey has run out', () => {
    const { sim, house } = standing();
    const { surveyAt, reach } = surveyed(sim, house);
    townRound(sim, HOUSE.hx, HOUSE.hy, P0, TRAIL_FARTHEST_NODES);
    expect(surveyed(sim, house).reach).toBe(reach);
    while (sim.tick < surveyAt) sim.step();
    expect(surveyed(sim, house).reach).toBeGreaterThan(reach);
  });
});

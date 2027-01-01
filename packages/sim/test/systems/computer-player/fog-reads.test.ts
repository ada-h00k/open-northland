import { describe, expect, it } from 'vitest';
import {
  AiControl,
  aiControlEntity,
  appendDeathRecord,
  type ComputerDifficulty,
  ComputerIntel,
  FOG_MODE,
  Hiding,
  playerBit,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { Simulation } from '../../../src/index.js';
import type { NodeId, TerrainGraph } from '../../../src/nav/terrain/index.js';
import { seatRaiders } from '../../../src/systems/ai-shared/military/defence/index.js';
import { unitPoints } from '../../../src/systems/ai-shared/military/points.js';
import { ownedBuildings } from '../../../src/systems/ai-shared/seat-roster.js';
import { minutesToTicks } from '../../../src/systems/computer-player/game-phase.js';
import { campaignObjective, waveBandAt } from '../../../src/systems/computer-player/index.js';
import { ASSUMED_PEACE_TICKS } from '../../../src/systems/computer-player/military/deadline.js';
import {
  believedDefendingPoints,
  reckonedArmy,
  strongestBelievedEnemy,
} from '../../../src/systems/computer-player/military/enemy-strength.js';
import { nearestEnemyBuilding } from '../../../src/systems/computer-player/sea-route.js';
import { stirHiding } from '../../../src/systems/conflict/hiding.js';
import type { SystemContext } from '../../../src/systems/index.js';
import { ownedFightersOf } from '../../../src/systems/movement/collision/owned-fighters.js';
import { cellOfNode } from '../../../src/systems/vision/gates.js';
import type { FogState } from '../../../src/systems/vision/state.js';
import { aiContent } from '../../fixtures/ai-content.js';
import { placing } from '../../fixtures/buildings.js';
import { grassNodeMap } from '../../fixtures/terrain.js';
import {
  ctxOf,
  HQ_TYPE,
  makeAiSeat,
  placeHq,
  SEAT,
  SPEARMAN,
  STOCK_TYPE,
  TOWER_TYPE,
  UNARMED,
  VIKING,
} from './support.js';

const MAP_W = 128;
const MAP_H = 64;
const OTHER = 1;
const OTHER_START = { x: 100, y: 40 };
/** Raised after the start scan, nearer the seat than its start building. */
const OTHER_LATER = { x: 80, y: 40 };
const FIGHTERS_AT = { x: 90, y: 30 };
const SIGHT_RADIUS = 2;
/** Wide enough to take in the whole spawned band. */
const ARMY_SIGHT_RADIUS = 8;
/** More than the opening wave band, so a counted army never reads as the unknown default. */
const FIGHTERS = 9;
const RALLY = { x: 30, y: 30 };
const OWN_AT = { x: 6, y: 34 };
const CIVILIAN = 6;

/** A computer seat (or, with `computerEnabled` false, a map-AI seat) and another seat holding one start
 *  building of `startType`, scanned before anything else is placed. */
function fogSim(startType: number, computerEnabled = true): Simulation {
  const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(MAP_W, MAP_H) });
  makeAiSeat(sim, SEAT);
  const carrier = aiControlEntity(sim.world, SEAT);
  if (carrier !== null) sim.world.mut(carrier, AiControl).computerEnabled = computerEnabled;
  placeHq(sim);
  sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: OTHER, tribes: [VIKING] });
  place(sim, startType, OTHER_START);
  sim.step();
  return sim;
}

function place(sim: Simulation, buildingType: number, at: { x: number; y: number }): Entity {
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, buildingType, VIKING),
    ...at,
    owner: OTHER,
  });
  sim.step();
  const owned = ownedBuildings(sim.world, OTHER);
  const newest = owned[owned.length - 1];
  if (newest === undefined) throw new Error('setup: the other seat has no building');
  return newest;
}

function spawnFighters(sim: Simulation): void {
  for (let i = 0; i < FIGHTERS; i++) {
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: UNARMED,
      x: FIGHTERS_AT.x + 2 * (i % 3),
      y: FIGHTERS_AT.y + 2 * Math.floor(i / 3),
      tribe: VIKING,
      owner: OTHER,
    });
  }
  sim.step();
}

function spawnOwn(sim: Simulation, jobType: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const at = { x: OWN_AT.x + 2 * (i % 10), y: OWN_AT.y + 2 * Math.floor(i / 10) };
    sim.enqueueSetup({ kind: 'spawnSettler', jobType, ...at, tribe: VIKING, owner: SEAT });
  }
  sim.step();
}

/** The sim's masks under a fog-of-war mode, nothing in the seat's sight; the tests stamp sight by hand
 *  and never step after. */
function fogOfWar(sim: Simulation): FogState {
  const fog = sim.fog;
  if (fog === undefined) throw new Error('setup: a mapped sim has fog');
  fog.activeMode = FOG_MODE.CLASSIC_FOG_OF_WAR;
  return fog;
}

function lookAt(fog: FogState, at: { x: number; y: number }, radius = SIGHT_RADIUS): void {
  const { cx, cy } = cellOfNode(at.x, at.y);
  fog.stampSight(SEAT, cx, cy, radius);
}

function fogCtx(sim: Simulation, fog?: FogState): SystemContext {
  return { ...ctxOf(sim, sim.tick), content: sim.content, ...(fog ? { fog } : {}) };
}

function terrainOf(sim: Simulation): TerrainGraph {
  if (sim.terrain === undefined) throw new Error('setup: a mapped sim has terrain');
  return sim.terrain;
}

function rallyOf(sim: Simulation): NodeId {
  return terrainOf(sim).nodeAtClamped(RALLY.x, RALLY.y);
}

describe('computer seat reads under fog of war', () => {
  it('keeps marching on a headquarters razed out of sight until it sees the spot', () => {
    const sim = fogSim(HQ_TYPE);
    const hq = ownedBuildings(sim.world, OTHER)[0];
    if (hq === undefined) throw new Error('setup: no headquarters');
    const fog = fogOfWar(sim);
    const objective = () =>
      campaignObjective(sim.world, fogCtx(sim, fog), terrainOf(sim), SEAT, rallyOf(sim));
    const front = () => nearestEnemyBuilding(sim.world, fogCtx(sim, fog), SEAT, { hx: RALLY.x, hy: RALLY.y });
    sim.world.destroy(hq);
    expect(objective()).toMatchObject({ entity: hq, owner: OTHER });
    expect(front()?.entity).toBe(hq);
    lookAt(fog, OTHER_START);
    expect(objective()).toBeNull();
    expect(front()).toBeNull();
  });

  it('marches on and fronts toward a later building only once it is seen', () => {
    const sim = fogSim(STOCK_TYPE);
    const start = ownedBuildings(sim.world, OTHER)[0];
    const tower = place(sim, TOWER_TYPE, OTHER_LATER);
    const fog = fogOfWar(sim);
    const target = () =>
      campaignObjective(sim.world, fogCtx(sim, fog), terrainOf(sim), SEAT, rallyOf(sim))?.entity;
    const front = () =>
      nearestEnemyBuilding(sim.world, fogCtx(sim, fog), SEAT, { hx: RALLY.x, hy: RALLY.y })?.entity;
    expect(target()).toBe(start);
    expect(front()).toBe(start);
    lookAt(fog, OTHER_LATER);
    expect(target()).toBe(tower);
    expect(front()).toBe(tower);
  });

  it('weighs unseen fighters as unknown and seen ones by their points', () => {
    const sim = fogSim(STOCK_TYPE);
    spawnFighters(sim);
    const fog = fogOfWar(sim);
    const own = 4;
    const ctx = fogCtx(sim, fog);
    // Unknown: the launch assumes parity, the floor the opening band of the seat's phase.
    expect(believedDefendingPoints(sim.world, ctx, SEAT, OTHER, own)).toBe(own);
    expect(strongestBelievedEnemy(sim.world, ctx, SEAT)).toEqual({
      men: waveBandAt(sim.tick).min,
      points: null,
    });
    lookAt(fog, FIGHTERS_AT, ARMY_SIGHT_RADIUS);
    const points = armyPoints(sim, ctx);
    expect(believedDefendingPoints(sim.world, ctx, SEAT, OTHER, own)).toBe(points);
    expect(strongestBelievedEnemy(sim.world, ctx, SEAT)).toEqual({ men: FIGHTERS, points });
  });
});

describe('the army a seat reckons with', () => {
  const PEACE_END = ASSUMED_PEACE_TICKS;
  const CIVILIANS = 60;

  /** What a seat with one soldier and {@link CIVILIANS} reckons with in a town of {@link FIGHTERS} at `tick`: with
   *  the men in its `sight`, and his houses `lookedAt` just now or never. */
  function reckoned(difficulty: ComputerDifficulty, tick: number, sight = false, lookedAt = false) {
    const sim = fogSim(STOCK_TYPE);
    const carrier = aiControlEntity(sim.world, SEAT);
    if (carrier !== null) sim.world.mut(carrier, AiControl).difficulty = difficulty;
    spawnOwn(sim, SPEARMAN, 1);
    spawnOwn(sim, CIVILIAN, CIVILIANS);
    spawnFighters(sim);
    const fog = fogOfWar(sim);
    if (sight) lookAt(fog, FIGHTERS_AT, ARMY_SIGHT_RADIUS);
    if (lookedAt && carrier !== null)
      for (const b of sim.world.mut(carrier, ComputerIntel).buildings) b.seenAt = tick;
    return reckonedArmy(sim.world, { ...fogCtx(sim, fog), tick }, SEAT, OTHER);
  }

  it('grows with the time an unseen rival had', () => {
    const early = reckoned('hard', PEACE_END)?.men ?? 0;
    expect(early).toBeGreaterThan(0);
    expect(reckoned('hard', PEACE_END + minutesToTicks(20))?.men).toBeGreaterThan(early);
    expect(reckoned('hard', PEACE_END - 1)).toBeNull();
  });

  it('is more than the men in sight, and less so once the seat has looked at all of his town', () => {
    const later = PEACE_END + minutesToTicks(20);
    const seen = reckoned('hard', later, true)?.men ?? 0;
    const lookedAt = reckoned('hard', later, true, true)?.men ?? 0;
    expect(lookedAt).toBeGreaterThan(FIGHTERS);
    expect(lookedAt).toBeLessThan(seen);
  });

  it('leaves out the men the seat has killed lately, until others stand in their place', () => {
    const sim = fogSim(STOCK_TYPE);
    spawnOwn(sim, SPEARMAN, 1);
    spawnOwn(sim, CIVILIAN, CIVILIANS);
    spawnFighters(sim);
    const fog = fogOfWar(sim);
    const menAt = (tick: number) => reckonedArmy(sim.world, { ...fogCtx(sim, fog), tick }, SEAT, OTHER)?.men;
    const fought = PEACE_END + minutesToTicks(20);
    const later = fought + minutesToTicks(20);
    const [before, afterwards] = [menAt(fought) ?? 0, menAt(later)];
    for (const settler of ownedFightersOf(sim.world, sim.content, OTHER))
      appendDeathRecord(sim.world, OTHER, {
        tick: fought,
        settler,
        tribe: VIKING,
        jobType: UNARMED,
        kind: 'soldier',
        cause: 'combat',
        killer: SEAT,
      });
    expect(menAt(fought)).toBeLessThan(before);
    expect(menAt(later)).toBe(afterwards);
  });

  it('has nobody in a slot no player started in', () => {
    const sim = fogSim(STOCK_TYPE);
    spawnOwn(sim, SPEARMAN, 1);
    spawnOwn(sim, CIVILIAN, CIVILIANS);
    const ctx = { ...fogCtx(sim, fogOfWar(sim)), tick: PEACE_END };
    expect(reckonedArmy(sim.world, ctx, SEAT, OTHER)).not.toBeNull();
    expect(reckonedArmy(sim.world, ctx, SEAT, SEAT + 1)).toBeNull();
    expect(strongestBelievedEnemy(sim.world, ctx, SEAT)).toEqual(reckonedArmy(sim.world, ctx, SEAT, OTHER));
  });
});

function armyPoints(sim: Simulation, ctx: SystemContext): number {
  const fighters = ownedFightersOf(sim.world, sim.content, OTHER);
  expect(fighters).toHaveLength(FIGHTERS);
  return fighters.reduce((sum, e) => sum + unitPoints(sim.world, ctx, e), 0);
}

describe('shared enemy reads by controller', () => {
  it('lists an unseen raider for a map-AI seat but not for a computer seat until it sees him', () => {
    const mapAi = fogSim(STOCK_TYPE, false);
    spawnFighters(mapAi);
    const mapAiCtx = fogCtx(mapAi, fogOfWar(mapAi));
    expect(seatRaiders(mapAi.world, mapAiCtx, terrainOf(mapAi), SEAT)).toHaveLength(FIGHTERS);

    const computer = fogSim(STOCK_TYPE);
    spawnFighters(computer);
    const fog = fogOfWar(computer);
    const raiders = () =>
      seatRaiders(computer.world, fogCtx(computer, fog), terrainOf(computer), SEAT).length;
    expect(raiders()).toBe(0);
    // Only the sight changed: the seat's cached scan must not outlive it.
    lookAt(fog, FIGHTERS_AT, ARMY_SIGHT_RADIUS);
    expect(raiders()).toBe(FIGHTERS);
  });

  it('reads nobody who hides, and everybody again once they show themselves where they stand', () => {
    const sim = fogSim(STOCK_TYPE);
    spawnFighters(sim);
    const fog = fogOfWar(sim);
    lookAt(fog, FIGHTERS_AT, ARMY_SIGHT_RADIUS);
    const ctx = fogCtx(sim, fog);
    const raiders = () => seatRaiders(sim.world, ctx, terrainOf(sim), SEAT).length;
    const believedMen = () => strongestBelievedEnemy(sim.world, ctx, SEAT)?.men;
    expect(raiders()).toBe(FIGHTERS);
    const fighters = ownedFightersOf(sim.world, sim.content, OTHER);
    for (const e of fighters)
      sim.world.add(e, Hiding, {
        stillSince: 0,
        seenBy: playerBit(OTHER),
        ambushUntil: undefined,
        rushPacePct: undefined,
      });
    expect(raiders()).toBe(0);
    expect(believedMen()).toBe(waveBandAt(sim.tick).min);
    for (const e of fighters) stirHiding(sim.world, ctx, e);
    expect(raiders()).toBe(FIGHTERS);
    expect(believedMen()).toBe(FIGHTERS);
  });
});

import { describe, expect, it } from 'vitest';
import {
  aiControlEntity,
  type ComputerDifficulty,
  ComputerStrategy,
  JobAssignment,
  Owner,
  Position,
  Settler,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { Simulation } from '../../../../src/index.js';
import { nodeOfPosition } from '../../../../src/nav/halfcell.js';
import { COMPUTER_DECISION_INTERVAL_TICKS } from '../../../../src/systems/ai-shared/cadence.js';
import { NO_ENEMY_GROUND } from '../../../../src/systems/ai-shared/military/defence/index.js';
import { minutesToTicks } from '../../../../src/systems/computer-player/game-phase.js';
import { ASSUMED_PEACE_TICKS } from '../../../../src/systems/computer-player/military/deadline.js';
import { homeGuardOf } from '../../../../src/systems/computer-player/military/home-guard.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { placing } from '../../../fixtures/buildings.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';
import {
  ctxOf,
  entityOfBuilding,
  HQ_TYPE,
  makeAiSeat,
  SEAT,
  seatEconomy,
  TOWER_TYPE,
  VIKING,
} from '../support.js';

const TARGET = SEAT + 1;
const OTHER_ENEMY = SEAT + 2;
const BOWMAN = 40;
const HOME = { x: 60, y: 40 };
const TOWER = { x: 100, y: 40 };
const OTHER_HOME = { x: 220, y: 60 };
const HOMES: readonly (readonly [number, { readonly x: number; readonly y: number }])[] = [
  [TARGET, { x: 220, y: 20 }],
  [OTHER_ENEMY, OTHER_HOME],
];
const ARCHERS = 16;
/** The fixture tower's archer posts. */
const TOWER_POSTS = 4;
/** The army of the enemy the wave does not go against. */
const FREE_ENEMY_MEN = 10;
/** Well into the war. */
const WAR = ASSUMED_PEACE_TICKS + minutesToTicks(60);

function seat({ enemies = 1, tower = true, difficulty = 'hard' as ComputerDifficulty } = {}) {
  const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(260, 80) });
  const place = (type: number, at: { x: number; y: number }, owner: number): void =>
    sim.enqueueSetup({ kind: 'placeBuilding', ...placing(sim.content, type, VIKING), ...at, owner });
  place(HQ_TYPE, HOME, SEAT);
  for (const [owner, at] of HOMES.slice(0, enemies)) place(HQ_TYPE, at, owner);
  if (tower) place(TOWER_TYPE, TOWER, SEAT);
  makeAiSeat(sim, SEAT, { military: false }, difficulty);
  // The computer's first decision scans the map brief every start is read from.
  for (let i = 0; i < COMPUTER_DECISION_INTERVAL_TICKS; i++) sim.step();
  for (let i = 0; i < ARCHERS; i++)
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: BOWMAN,
      x: HOME.x + 2 * i,
      y: HOME.y + 14,
      tribe: VIKING,
      owner: SEAT,
    });
  for (let i = 0; i < (enemies > 1 ? FREE_ENEMY_MEN : 0); i++)
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: BOWMAN,
      x: OTHER_HOME.x - 2 * i,
      y: OTHER_HOME.y + 14,
      tribe: VIKING,
      owner: OTHER_ENEMY,
    });
  sim.step();
  const men = [...sim.world.query(Settler)].filter((e) => sim.world.get(e, Owner).player === SEAT);
  const guard = (target: number | null = TARGET, ground = NO_ENEMY_GROUND): readonly Entity[] => {
    if (sim.terrain === undefined) throw new Error('setup: no terrain');
    const free = men.filter((e) => !sim.world.has(e, JobAssignment));
    return [...homeGuardOf(sim.world, ctxOf(sim, WAR), sim.terrain, SEAT, target, free, ground).men];
  };
  return { sim, men, guard };
}

describe('homeGuardOf', () => {
  it('leaves a few archers against the raids of a lone enemy, more while a second one is free', () => {
    const alone = seat().guard().length;
    const two = seat({ enemies: 2 }).guard().length;
    expect(alone).toBeGreaterThan(0);
    expect(two).toBeGreaterThan(alone);
    expect(two).toBeLessThan(ARCHERS / 2);
  });

  it('keeps the archers nearest the tower', () => {
    const { sim, men, guard } = seat();
    const x = (e: Entity): number => {
      const at = sim.world.get(e, Position);
      return nodeOfPosition(at.x, at.y).hx;
    };
    const kept = new Set(guard());
    const nearest = Math.min(...[...kept].map(x));
    for (const e of men) if (!kept.has(e)) expect(x(e)).toBeLessThanOrEqual(nearest);
  });

  it('counts the crews already in the towers', () => {
    const { sim, men, guard } = seat();
    for (const e of men.slice(0, 2))
      sim.world.add(e, JobAssignment, { workplace: entityOfBuilding(sim, TOWER_TYPE) });
    expect(guard()).toEqual([]);
  });

  it('keeps nobody back without a tower or below hard', () => {
    expect(seat({ tower: false }).guard()).toEqual([]);
    expect(seat({ difficulty: 'medium' }).guard()).toEqual([]);
  });

  it('keeps as many as the tower holds while no wave goes out, but for a seat that plays for ground', () => {
    const { sim, men, guard } = seat();
    expect(guard(null)).toHaveLength(TOWER_POSTS);
    for (const e of men.slice(0, 1))
      sim.world.add(e, JobAssignment, { workplace: entityOfBuilding(sim, TOWER_TYPE) });
    expect(guard(null)).toHaveLength(TOWER_POSTS - 1);
    seatEconomy(sim, 'standard');
    const carrier = aiControlEntity(sim.world, SEAT);
    if (carrier === null) throw new Error('setup: no computer carrier');
    const strategy = sim.world.mut(carrier, ComputerStrategy);
    strategy.military = { ...strategy.military, challenger: null, evidence: ['holdAimed'] };
    expect(guard(null)).toEqual([]);
  });

  it('keeps nobody by a tower the enemy bows reach', () => {
    const { guard } = seat();
    const nearTheTower = (x: number): boolean => Math.abs(x - TOWER.x) < 20;
    expect(guard(null, { holds: () => false, reaches: nearTheTower })).toEqual([]);
    expect(guard(null, { holds: () => false, reaches: (x) => !nearTheTower(x) })).toHaveLength(TOWER_POSTS);
  });
});

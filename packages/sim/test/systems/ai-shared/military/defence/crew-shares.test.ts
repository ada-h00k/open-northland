import { describe, expect, it } from 'vitest';
import {
  Building,
  type ComputerDifficulty,
  JobAssignment,
  Settler,
} from '../../../../../src/components/index.js';
import type { Entity } from '../../../../../src/ecs/world.js';
import { Simulation } from '../../../../../src/index.js';
import { COMPUTER_DECISION_INTERVAL_TICKS } from '../../../../../src/systems/ai-shared/cadence.js';
import { homeBuildings } from '../../../../../src/systems/ai-shared/home-roster.js';
import {
  TOWER_GARRISON_ARCHERS,
  towerPostOrders,
} from '../../../../../src/systems/ai-shared/military/defence/index.js';
import { garrisonSlots } from '../../../../../src/systems/ai-shared/military/defence/posts.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing } from '../../../../fixtures/buildings.js';
import { grassNodeMap } from '../../../../fixtures/terrain.js';
import { ctxOf, HQ_TYPE, makeAiSeat, SEAT, TOWER_TYPE, VIKING } from '../../../computer-player/support.js';

const RIVAL = SEAT + 1;
const BOWMAN = 40;
const HOME = { x: 60, y: 40 };
/** The back tower goes up first, so only the danger can put it last. */
const BACK = { x: 20, y: 40 };
const FRONT = { x: 100, y: 40 };
const RIVAL_HOME = { x: 180, y: 40 };

/** The seat between two towers of its own, its rival out east past the later one, and `archers` by its
 *  headquarters. */
function besieged(difficulty: ComputerDifficulty, archers: number) {
  const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(220, 80) });
  const place = (type: number, at: { x: number; y: number }, owner = SEAT): Entity => {
    const before = new Set(sim.world.query(Building));
    sim.enqueueSetup({ kind: 'placeBuilding', ...placing(sim.content, type, VIKING), ...at, owner });
    sim.step();
    const placed = [...sim.world.query(Building)].find((e) => !before.has(e));
    if (placed === undefined) throw new Error('setup: a building was refused');
    return placed;
  };
  place(HQ_TYPE, HOME);
  place(HQ_TYPE, RIVAL_HOME, RIVAL);
  const back = place(TOWER_TYPE, BACK);
  const front = place(TOWER_TYPE, FRONT);
  makeAiSeat(sim, SEAT, { military: false }, difficulty);
  // The computer's first decision scans the map brief every start is read from.
  for (let i = 0; i < COMPUTER_DECISION_INTERVAL_TICKS; i++) sim.step();
  for (let i = 0; i < archers; i++)
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: BOWMAN,
      x: HOME.x - 14 + 2 * i,
      y: HOME.y + 14,
      tribe: VIKING,
      owner: SEAT,
    });
  sim.step();
  const men = [...sim.world.query(Settler)];
  const orders = (ready: readonly Entity[]) => {
    const ctx = ctxOf(sim);
    if (sim.terrain === undefined) throw new Error('setup: no terrain');
    const owned = homeBuildings(sim.world, ctx, SEAT);
    const posts = towerPostOrders(
      sim.world,
      ctx,
      sim.terrain,
      owned,
      ready,
      'computer-player',
      null,
      () => [],
      SEAT,
    );
    return posts.commands.flatMap((c) => (c.kind === 'assignWorker' ? [c.building] : []));
  };
  const slots = [...garrisonSlots(sim.world, ctxOf(sim), front).values()].reduce((a, b) => a + b, 0);
  return { sim, back, front, men, orders, slots };
}

describe('crewShares', () => {
  it('fills the tower on the enemy road before the one behind the base gets a man', () => {
    const { front, men, orders, slots } = besieged('hard', TOWER_GARRISON_ARCHERS + 3);
    expect(slots).toBeGreaterThan(TOWER_GARRISON_ARCHERS);
    const posted = orders(men);
    expect(posted).toHaveLength(Math.min(men.length, slots));
    expect(new Set(posted)).toEqual(new Set([front]));
  });

  it('moves the crew behind the base to the front once no free archer is left', () => {
    const { sim, back, front, men, orders } = besieged('hard', 2);
    for (const man of men) sim.world.add(man, JobAssignment, { workplace: back });
    expect(orders([])).toEqual(men.map(() => front));
  });

  it('keeps the even crews below hard', () => {
    const { back, front, men, orders } = besieged('medium', 2);
    expect(orders(men)).toEqual([back, front]);
  });
});

import { describe, expect, it } from 'vitest';
import {
  aiControlEntity,
  ComputerStrategy,
  type MilitaryPlan,
  type MilitaryRule,
} from '../../../../../src/components/index.js';
import type { Simulation } from '../../../../../src/index.js';
import { towerWish } from '../../../../../src/systems/computer-player/build-order/towers/tower-wish.js';
import { minutesToTicks } from '../../../../../src/systems/computer-player/game-phase.js';
import { ASSUMED_PEACE_TICKS } from '../../../../../src/systems/computer-player/military/deadline.js';
import { aiSim, ctxOf, SEAT, seatEconomy, spawnMen } from '../../support.js';

const ONE_WAY = [{ node: { hx: 40, hy: 10 }, weight: 100 }];
const TWO_WAYS = [...ONE_WAY, { node: { hx: 10, hy: 40 }, weight: 60 }];
const PEACE_ENDS = ASSUMED_PEACE_TICKS;
/** A rival's wave has grown to some thirty men by then. */
const WELL_INTO_THE_WAR = PEACE_ENDS + minutesToTicks(30);

const BOWMAN = 40;
/** Enough to man every tower the attacks ask for here. */
const ARCHERS = 12;

function seat(plan: MilitaryPlan, evidence: MilitaryRule[] = [], archers = ARCHERS): Simulation {
  const sim = aiSim();
  spawnMen(sim, archers, BOWMAN);
  sim.step();
  seatEconomy(sim, 'standard');
  const carrier = aiControlEntity(sim.world, SEAT);
  if (carrier === null) throw new Error('setup: no computer carrier');
  const strategy = sim.world.mut(carrier, ComputerStrategy);
  strategy.military = { ...strategy.military, challenger: null, plan, evidence };
  return sim;
}

const wish = (sim: Simulation, tick: number, ways = ONE_WAY): number | null =>
  towerWish(
    sim.world,
    ctxOf(sim, tick),
    SEAT,
    () => ways,
    () => true,
  );

describe('towerWish', () => {
  it('wants none for a seat that lives by attacking until a stronger enemy keeps it at home', () => {
    expect(wish(seat('aggressive'), WELL_INTO_THE_WAR)).toBe(0);
    expect(wish(seat('harasser'), WELL_INTO_THE_WAR)).toBe(0);
    expect(wish(seat('aggressive', ['outmatched']), WELL_INTO_THE_WAR)).toBeGreaterThan(0);
  });

  it('wants the first shortly before the peace ends and more as the attacks to expect grow', () => {
    const sim = seat('defensive');
    expect(wish(sim, PEACE_ENDS - minutesToTicks(20))).toBe(0);
    const first = wish(sim, PEACE_ENDS - minutesToTicks(10)) ?? 0;
    expect(first).toBeGreaterThan(0);
    expect(wish(sim, WELL_INTO_THE_WAR)).toBeGreaterThan(first);
  });

  it('wants more where the enemies come in by two ways, and more behind a plan that waits', () => {
    const waiting = seat('defensive');
    expect(wish(waiting, WELL_INTO_THE_WAR, TWO_WAYS)).toBeGreaterThan(wish(waiting, WELL_INTO_THE_WAR) ?? 0);
    expect(wish(waiting, WELL_INTO_THE_WAR)).toBeGreaterThan(wish(seat('balanced'), WELL_INTO_THE_WAR) ?? 0);
  });

  it('wants as many against an enemy with no road by land as on one way in', () => {
    const waiting = seat('defensive');
    expect(wish(waiting, WELL_INTO_THE_WAR, [])).toBe(wish(waiting, WELL_INTO_THE_WAR));
  });

  it('sets no limit while a scripted attack is still to come', () => {
    const sim = seat('defensive');
    const carrier = aiControlEntity(sim.world, SEAT);
    if (carrier === null) throw new Error('setup: no computer carrier');
    sim.world.mut(carrier, ComputerStrategy).military.threatInTicks = minutesToTicks(10);
    expect(wish(sim, WELL_INTO_THE_WAR)).toBeNull();
  });

  it('wants no more than two towers past those its archers man', () => {
    expect(wish(seat('defensive', [], 0), WELL_INTO_THE_WAR, TWO_WAYS)).toBe(2);
    expect(wish(seat('defensive', [], 3), WELL_INTO_THE_WAR, TWO_WAYS)).toBe(3);
  });
});

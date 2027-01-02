import { describe, expect, it } from 'vitest';
import { CurrentAtomic, PathFollow, SettlerNeeds } from '../../../../src/components/index.js';
import { ONE } from '../../../../src/core/fixed.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { playerCommand, type Simulation } from '../../../../src/index.js';
import { stepsAhead } from '../../../../src/systems/movement/march/marching.js';
import { FRANK, fighterAt, VIKING, WOODCUTTER } from '../../conflict/engagement/support.js';
import { blockOf, field, makeSwift, orderShift, P0, P1, soldierAt } from './support.js';

const WIDTH = 160;
const HEIGHT = 40;
/** The step over grass of a barefoot man, and of one with boots and a speed amulet: 2 + 2 - 2 for the ground
 *  and the amulet, and half of the 2 grass adds to a road. */
const SLOW_TICKS = 8;
const SWIFT_TICKS = 3;
/** Steps walked before the men are measured, past the first rank's setting out. */
const SETTLE_STEPS = 4;
const STEPS = 40;

/** How many steps of his way each of `men` walks in `ticks`. */
function progress(sim: Simulation, men: readonly Entity[], ticks: number): number[] {
  const before = men.map((e) => stepsAhead(sim.world, e));
  sim.run(ticks);
  return men.map((e, i) => (before[i] ?? 0) - stepsAhead(sim.world, e));
}

function send(sim: Simulation, entity: Entity, x: number, y: number): void {
  sim.enqueue(playerCommand(P0, { kind: 'moveUnit', entity, x, y }));
}

/** Two men far enough apart not to be in each other's way, one swift and one barefoot, sent off together. */
function unevenPair(sim: Simulation): { swift: Entity; slow: Entity } {
  const swift = soldierAt(sim, 20, 16);
  const slow = soldierAt(sim, 20, 24);
  makeSwift(sim, [swift]);
  orderShift(sim, [swift, slow], 120);
  return { swift, slow };
}

describe('the pace of a marching band', () => {
  it('keeps a swift man beside a barefoot one', () => {
    const sim = field(WIDTH, HEIGHT);
    const { swift, slow } = unevenPair(sim);
    sim.run(SETTLE_STEPS * SLOW_TICKS);
    const [fast = 0, barefoot = 0] = progress(sim, [swift, slow], STEPS * SLOW_TICKS);
    expect(Math.abs(barefoot - STEPS)).toBeLessThanOrEqual(1);
    expect(Math.abs(fast - barefoot)).toBeLessThanOrEqual(1);
  });

  it('leaves each man his own pace near a fight', () => {
    const sim = field(WIDTH, HEIGHT);
    const tough = { hitpoints: 100_000 };
    const mate = fighterAt(sim, 12, 4, VIKING, WOODCUTTER, { ...tough, owner: P0 });
    fighterAt(sim, 13, 4, FRANK, WOODCUTTER, { ...tough, owner: P1 });
    sim.run(3 * SLOW_TICKS);
    expect(sim.world.tryGet(mate, CurrentAtomic)?.effect.kind).toBe('attack');
    const { swift, slow } = unevenPair(sim);
    sim.run(2);
    const [fast = 0, barefoot = 0] = progress(sim, [swift, slow], 8 * SLOW_TICKS);
    expect(fast).toBeGreaterThan(barefoot + 4);
  });

  it('is that of the men still in it once the slow one is sent elsewhere', () => {
    const sim = field(WIDTH, HEIGHT);
    const { swift, slow } = unevenPair(sim);
    sim.run(SETTLE_STEPS * SLOW_TICKS);
    send(sim, slow, 10, 30);
    sim.run(SLOW_TICKS + 1);
    const [fast = 0] = progress(sim, [swift], STEPS * SWIFT_TICKS);
    expect(Math.abs(fast - STEPS)).toBeLessThanOrEqual(1);
  });

  it('does not wait for a tired man, nor do those behind him in his file', () => {
    const sim = field(WIDTH, HEIGHT);
    const army = blockOf(sim, 24, 6, 20, 16);
    // The front man of the second file.
    const tired = army[11] as Entity;
    sim.step();
    sim.world.mut(tired, SettlerNeeds).fatigue = ONE;
    orderShift(sim, army, 120);
    sim.run(SETTLE_STEPS * SLOW_TICKS);
    const walked = progress(sim, army, 80 * SLOW_TICKS);
    const behind = army.flatMap((e, i) => (e === tired ? [] : [walked[i] ?? 0]));
    expect(walked[11]).toBeLessThan(80 - 6);
    expect(Math.min(...behind)).toBeGreaterThanOrEqual(80 - 6);
  });
});

describe('a man ordered off alone', () => {
  it('walks past a slower one in a lane of one node', () => {
    const LANE = 20;
    const sim = field(WIDTH, HEIGHT, (_, y) => y !== LANE);
    const swift = soldierAt(sim, 10, LANE);
    const slow = soldierAt(sim, 14, LANE);
    makeSwift(sim, [swift]);
    send(sim, swift, 140, LANE);
    send(sim, slow, 138, LANE);
    sim.run(2);
    expect(sim.world.has(swift, PathFollow)).toBe(true);
    const [fast = 0] = progress(sim, [swift], STEPS * SWIFT_TICKS);
    expect(Math.abs(fast - STEPS)).toBeLessThanOrEqual(1);
  });
});

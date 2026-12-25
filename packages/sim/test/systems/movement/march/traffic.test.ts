import { describe, expect, it } from 'vitest';
import { PathFollow, PathRoute, rootWalk } from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { playerCommand, type Simulation } from '../../../../src/index.js';
import { field, nodeOf, P0, P1, soldierAt, terrainOf } from './support.js';

const WIDTH = 80;
const HEIGHT = 40;
/** The step of a rested soldier over grass, and the least time between two mates over one node. */
const STEP_TICKS = 8;
const HEADWAY_TICKS = 4;

function send(sim: Simulation, entity: Entity, x: number, y: number, owner = P0): void {
  sim.enqueue(playerCommand(owner, { kind: 'moveUnit', entity, x, y }));
}

/** The tick on which each of `men` comes to `(x, y)`, over `ticks`. */
function passing(sim: Simulation, men: readonly Entity[], x: number, y: number, ticks: number): number[] {
  const at = new Map<Entity, number>();
  const terrain = terrainOf(sim);
  const node = terrain.nodeAt(x, y);
  for (let tick = 0; tick < ticks; tick++) {
    sim.step();
    for (const e of men) {
      if (at.has(e)) continue;
      const follow = sim.world.tryGet(e, PathFollow);
      const reached = follow === undefined ? undefined : sim.world.get(e, PathRoute).nodes[follow.index - 1];
      if (reached === node) at.set(e, sim.tick);
    }
  }
  return men.map((e) => at.get(e) ?? Number.NaN);
}

describe('the traffic of marching men', () => {
  it('passes two mates over one node half a step apart, though they come to it at once', () => {
    // A door one node wide: both men are twelve steps from it.
    const DOOR = { x: 40, y: 20 };
    const sim = field(WIDTH, HEIGHT, (x, y) => x === DOOR.x && y !== DOOR.y);
    const men = [soldierAt(sim, 30, 16), soldierAt(sim, 30, 24)];
    for (const e of men) send(sim, e, 60, nodeOf(sim, e).hy);
    const [first = 0, second = 0] = passing(sim, men, DOOR.x, DOOR.y, 30 * STEP_TICKS);
    expect(Math.abs(first - second)).toBeGreaterThanOrEqual(HEADWAY_TICKS);
    expect(Math.abs(first - second)).toBeLessThanOrEqual(STEP_TICKS);
  });

  it('holds nobody back for a man coming the other way or for a stranger', () => {
    for (const other of [
      { from: 50, to: 10, owner: P0 },
      { from: 10, to: 60, owner: P1 },
    ]) {
      const sim = field(WIDTH, HEIGHT);
      const e = soldierAt(sim, 10, 20);
      const passer = soldierAt(sim, other.from, 20, other.owner);
      send(sim, e, 60, 20);
      send(sim, passer, other.to, 20, other.owner);
      const [arrival = 0] = passing(sim, [e], 50, 20, 50 * STEP_TICKS);
      expect(arrival).toBeLessThanOrEqual(1 + 40 * STEP_TICKS);
    }
  });

  it('holds nobody back for a mate rooted between two nodes, who walks on once he is let go', () => {
    const LANE = 20;
    const ROOT_TICKS = 20 * STEP_TICKS;
    const sim = field(WIDTH, HEIGHT, (_, y) => y !== LANE);
    const e = soldierAt(sim, 10, LANE);
    const mate = soldierAt(sim, 14, LANE);
    send(sim, e, 60, LANE);
    send(sim, mate, 58, LANE);
    // He has just left his node, and would come to the next one soon.
    for (let tick = 0; tick < 2; tick++) sim.step();
    rootWalk(sim.world, mate, ROOT_TICKS);
    const [arrival = 0, late = 0] = passing(sim, [e, mate], 50, LANE, 100 * STEP_TICKS);
    expect(arrival).toBeLessThanOrEqual(1 + 40 * STEP_TICKS);
    expect(late).toBeGreaterThan(arrival);
  });
});

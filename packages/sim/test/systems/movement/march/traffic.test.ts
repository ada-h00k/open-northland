import { describe, expect, it } from 'vitest';
import { PathFollow, PathRoute } from '../../../../src/components/index.js';
import { Rng } from '../../../../src/core/rng.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { playerCommand, type Simulation } from '../../../../src/index.js';
import type { NodeId } from '../../../../src/nav/terrain/index.js';
import { applyPendingHitReactions } from '../../../../src/systems/settlers/atomics/effects/combat/hit/reaction.js';
import { ctxOf } from '../../../fixtures/context.js';
import { terrainOf } from '../../../fixtures/terrain.js';
import { blockOf, field, nodeOf, orderShift, P0, P1, soldierAt } from './support.js';

const WIDTH = 80;
const HEIGHT = 40;
const LONG = 120;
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

  it.each([39, 40, 41])(
    'holds neither of two mates back who come towards each other from %i nodes',
    (apart) => {
      const LANE = 20;
      const [WEST_X, STEPS] = [10, 30];
      /** When each of the men who set out has walked his steps. */
      const arrivals = (setsOut: readonly ('eastward' | 'westward')[]): (number | undefined)[] => {
        const sim = field(WIDTH, HEIGHT, (_, y) => y !== LANE);
        const eastward = soldierAt(sim, WEST_X, LANE);
        const westward = soldierAt(sim, WEST_X + apart, LANE);
        if (setsOut.includes('eastward')) send(sim, eastward, 70, LANE);
        if (setsOut.includes('westward')) send(sim, westward, 0, LANE);
        const at = new Map<Entity, number>();
        for (let tick = 0; tick < (STEPS + 6) * STEP_TICKS; tick++) {
          sim.step();
          if (!at.has(eastward) && nodeOf(sim, eastward).hx === WEST_X + STEPS) at.set(eastward, tick);
          if (!at.has(westward) && nodeOf(sim, westward).hx === WEST_X + apart - STEPS)
            at.set(westward, tick);
        }
        return [at.get(eastward), at.get(westward)];
      };
      const [east] = arrivals(['eastward']);
      const [, west] = arrivals(['westward']);
      expect(east).toBeDefined();
      expect(west).toBeDefined();
      expect(arrivals(['eastward', 'westward'])).toEqual([east, west]);
    },
  );

  it('keeps mates apart who come to a node off ground of different roughness', () => {
    const GAP = { x: 60, from: 19, to: 21 };
    const PATCHES = [1, 2, 2, 4]; // a road, grass and snow
    const rng = new Rng(2);
    const ground = Array.from({ length: LONG * HEIGHT }, () => PATCHES[rng.int(PATCHES.length)] ?? 2);
    const sim = field(
      LONG,
      HEIGHT,
      (x, y) => x === GAP.x && (y < GAP.from || y > GAP.to),
      (x, y) => ground[y * LONG + x] ?? 2,
    );
    const men = blockOf(sim, 24, 6, 8, 16);
    orderShift(sim, men, 90);
    const lastOver = new Map<NodeId, number>();
    const passed = new Map<Entity, NodeId>();
    let close = 0;
    for (let tick = 0; tick < 110 * STEP_TICKS; tick++) {
      sim.step();
      for (const e of men) {
        const follow = sim.world.tryGet(e, PathFollow);
        const node = follow === undefined ? undefined : sim.world.get(e, PathRoute).nodes[follow.index - 1];
        if (node === undefined || passed.get(e) === node) continue;
        passed.set(e, node);
        if (tick - (lastOver.get(node) ?? Number.NEGATIVE_INFINITY) < HEADWAY_TICKS) close++;
        lastOver.set(node, tick);
      }
    }
    expect(passed.size).toBe(men.length);
    expect(close).toBe(0);
  });

  it('lengthens the step of a man who sets out with a mate, but not with a man of another player', () => {
    const LANE = 20;
    const secondStep = (owner: number): number => {
      const sim = field(WIDTH, HEIGHT, (_, y) => y !== LANE);
      const men = [P0, owner].map((of) => soldierAt(sim, 10, LANE, of));
      men.forEach((e, i) => {
        send(sim, e, 60, LANE, i === 0 ? P0 : owner);
      });
      sim.step();
      return Math.max(...men.map((e) => sim.world.get(e, PathFollow).legCost));
    };
    expect(secondStep(P0)).toBe(STEP_TICKS + HEADWAY_TICKS);
    expect(secondStep(P1)).toBe(STEP_TICKS);
  });

  it('holds nobody back for a mate stunned between two nodes, who walks on once he is let go', () => {
    const LANE = 20;
    const STUN_TICKS = 20 * STEP_TICKS;
    const sim = field(WIDTH, HEIGHT, (_, y) => y !== LANE);
    const e = soldierAt(sim, 10, LANE);
    const mate = soldierAt(sim, 14, LANE);
    send(sim, e, 60, LANE);
    send(sim, mate, 58, LANE);
    // He has just left his node, and would come to the next one soon.
    for (let tick = 0; tick < 2; tick++) sim.step();
    applyPendingHitReactions(sim.world, ctxOf(sim), [{ kind: 'stun', victim: mate, ticks: STUN_TICKS }]);
    const [arrival = 0, late = 0] = passing(sim, [e, mate], 50, LANE, 100 * STEP_TICKS);
    expect(arrival).toBeLessThanOrEqual(1 + 40 * STEP_TICKS);
    expect(late).toBeGreaterThan(arrival);
  });
});

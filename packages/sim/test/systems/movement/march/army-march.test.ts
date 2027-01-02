import { describe, expect, it } from 'vitest';
import {
  AttackOrder,
  Engagement,
  engagementRecord,
  Owner,
  PathFollow,
  PathRequest,
  PathRoute,
  PlayerOrder,
  Position,
} from '../../../../src/components/index.js';
import { Rng } from '../../../../src/core/rng.js';
import type { Entity } from '../../../../src/ecs/world.js';
import {
  DEFAULT_NODE_ROUGHNESS,
  playerCommand,
  positionOfNode,
  type Simulation,
} from '../../../../src/index.js';
import type { NodeId } from '../../../../src/nav/terrain/index.js';
import { drainPathRequests } from '../../../../src/systems/index.js';
import { ctxOf } from '../../../fixtures/context.js';
import { settlerAt } from '../../../fixtures/settler.js';
import { terrainOf } from '../../../fixtures/terrain.js';
import { blockOf, field, nodeOf, orderShift, P0, P1, soldierAt } from './support.js';

const WIDTH = 140;
const HEIGHT = 48;
const MEN = 24;
const COLUMNS = 6;
const START_X = 8;
const START_Y = 20;
const SHIFT = 110;
const CIVILIAN = 1;
/** The ground step of a rested soldier over grass, in ticks. */
const STEP_TICKS = 8;

/** The node of each man as he passes column `x`: the row he crosses it on. */
function rowsAt(sim: Simulation, army: readonly Entity[], x: number): number[] {
  const terrain = terrainOf(sim);
  return army.flatMap((e) => {
    const node = sim.world.get(e, PathRoute).nodes.find((n) => terrain.xOf(n) === x);
    return node === undefined ? [] : [terrain.yOf(node)];
  });
}

const walking = (sim: Simulation, army: readonly Entity[]): Entity[] =>
  army.filter((e) => sim.world.has(e, PathFollow));

/** The nodes the routes of `men` end on. */
const endsOf = (sim: Simulation, men: readonly Entity[]): Set<NodeId | undefined> =>
  new Set(men.map((e) => sim.world.get(e, PathRoute).nodes.at(-1)));

describe('an army ordered off together', () => {
  it('marches several abreast over open ground, no lane crossing another', () => {
    const sim = field(WIDTH, HEIGHT);
    const army = blockOf(sim, MEN, COLUMNS, START_X, START_Y);
    orderShift(sim, army, SHIFT);
    sim.step();

    const early = rowsAt(sim, army, 40);
    const late = rowsAt(sim, army, 100);
    expect(early).toHaveLength(MEN);
    expect(new Set(early).size).toBe(MEN / COLUMNS);
    expect(late).toEqual(early);
  });

  it('walks a sandy track along its way too, though a step on it takes longer', () => {
    const SAND = 3;
    const TRACK = { from: 22, to: 24 };
    const onTrack = (y: number): boolean => y >= TRACK.from && y <= TRACK.to;
    const roughness = (x: number, y: number): number =>
      x > 30 && x < 100 && onTrack(y) ? SAND : DEFAULT_NODE_ROUGHNESS;
    const sim = field(WIDTH, HEIGHT, undefined, roughness);
    const army = blockOf(sim, MEN, COLUMNS, START_X, START_Y);
    orderShift(sim, army, SHIFT);
    sim.step();
    expect(rowsAt(sim, army, 65).filter(onTrack)).toHaveLength(2 * COLUMNS);
  });

  it('walks a slant in legs of several steps instead of turning at every one', () => {
    const sim = field(WIDTH, 2 * HEIGHT);
    const army = blockOf(sim, MEN, COLUMNS, START_X, START_Y);
    orderShift(sim, army, 60, 40);
    sim.step();

    const terrain = terrainOf(sim);
    for (const e of army) {
      const rows = sim.world.get(e, PathRoute).nodes.map((node) => terrain.yOf(node));
      const down = rows.slice(1).map((row, i) => row !== rows[i]);
      const turns = down.filter((step, i) => i > 0 && step !== down[i - 1]);
      expect(turns.length).toBeLessThan(down.length / 5);
    }
  });

  it('draws together through a gap, opens again behind it and fills every place once', () => {
    const GAP_X = 70;
    const GAP = { from: 23, to: 25 };
    const sim = field(WIDTH, HEIGHT, (x, y) => x === GAP_X && (y < GAP.from || y > GAP.to));
    const army = blockOf(sim, MEN, COLUMNS, START_X, START_Y);
    const ordered = orderShift(sim, army, SHIFT);
    sim.step();

    for (const row of rowsAt(sim, army, GAP_X)) {
      expect(row).toBeGreaterThanOrEqual(GAP.from);
      expect(row).toBeLessThanOrEqual(GAP.to);
    }
    expect(new Set(rowsAt(sim, army, GAP_X + 30)).size).toBeGreaterThanOrEqual(MEN / COLUMNS);

    const arrivals: number[] = [];
    for (let tick = 0; tick < 1400 && walking(sim, army).length > 0; tick++) {
      const before = walking(sim, army).length;
      sim.step();
      for (let gone = walking(sim, army).length; gone < before; gone++) arrivals.push(sim.tick);
    }
    expect(walking(sim, army)).toEqual([]);
    const key = ({ hx, hy }: { hx: number; hy: number }): string => `${hx},${hy}`;
    expect(new Set(army.map((e) => key(nodeOf(sim, e))))).toEqual(
      new Set(ordered.map(({ x, y }) => key({ hx: x, hy: y }))),
    );
    // In one body: the last man comes in no later than a few ranks' walk after the first.
    expect((arrivals.at(-1) ?? 0) - (arrivals[0] ?? 0)).toBeLessThan(10 * STEP_TICKS);
  });

  it('marches the men on either bank of a river side by side, each to a place on their own bank', () => {
    const RIVER_Y = 24;
    const BANK = { x: 70, open: 38 };
    const sim = field(
      WIDTH,
      HEIGHT,
      (x, y) => y === RIVER_Y || (x === BANK.x && y > RIVER_Y && y < BANK.open),
    );
    // The larger half holds the middle of the band, so the men in question are the ones left behind.
    const north = blockOf(sim, 18, COLUMNS, START_X, 17);
    const south = blockOf(sim, 12, COLUMNS, START_X, 27);
    orderShift(sim, [...north, ...south], SHIFT);
    sim.step();

    const terrain = terrainOf(sim);
    const endRow = (e: Entity): number => terrain.yOf(sim.world.get(e, PathRoute).nodes.at(-1) as NodeId);
    for (const e of north) expect(endRow(e)).toBeLessThan(RIVER_Y);
    for (const e of south) expect(endRow(e)).toBeGreaterThan(RIVER_Y);
    // Behind the bank that turns them all aside, not down one line.
    expect(new Set(rowsAt(sim, south, BANK.x + 10)).size).toBeGreaterThanOrEqual(3);
  });

  it('sends over a far bridge only those whose place lies across the river', () => {
    const RIVER = { from: 50, to: 51 };
    const BRIDGE_X = 110;
    const sim = field(
      160,
      110,
      (x, y) => y >= RIVER.from && y <= RIVER.to && (x < BRIDGE_X || x > BRIDGE_X + 6),
    );
    const UP = 6;
    const line = Array.from({ length: 30 }, (_, i) => 24 + 2 * i).filter(
      (y) => ![y, y - UP].some((row) => row >= RIVER.from && row <= RIVER.to),
    );
    const men = line.map((y) => soldierAt(sim, 20, y));
    orderShift(sim, men, 30, -UP);
    sim.step();
    const crossing = line.filter((y) => y > RIVER.to && y - UP < RIVER.from).length;
    const far = men.filter((e) => sim.world.get(e, PathRoute).nodes.length > BRIDGE_X - 20);
    expect(crossing).toBeGreaterThan(0);
    expect(far).toHaveLength(crossing);
  });

  it('sends nobody through an enemy standing on the node one of its men sets out from', () => {
    const GAP = { x: 30, y: 20 };
    const sim = field(WIDTH, HEIGHT, (x, y) => (x === GAP.x || x === GAP.x + 1) && y !== GAP.y);
    soldierAt(sim, GAP.x, GAP.y, P1);
    const [within, behind, past] = [GAP.x, GAP.x - 4, GAP.x + 4].map((x) => soldierAt(sim, x, GAP.y));
    const men = [within, behind, past] as Entity[];
    const members = men.map((entity, i) => ({ entity, x: 80, y: 18 + 2 * i }));
    sim.enqueue(playerCommand(P0, { kind: 'moveUnitGroup', members }));
    sim.step();
    expect(men.map((e) => sim.world.has(e, PathFollow))).toEqual([true, false, true]);
  });

  it('gives the men of two bands sent to one node a place each', () => {
    const sim = field(WIDTH, HEIGHT);
    const men = [...blockOf(sim, 12, 4, 8, 20), ...blockOf(sim, 12, 4, 116, 20)];
    const members = men.map((entity) => ({ entity, x: 66, y: 24 }));
    sim.enqueue(playerCommand(P0, { kind: 'moveUnitGroup', members }));
    sim.step();
    expect(endsOf(sim, men).size).toBe(men.length);
  });

  it('gives the rest a place each when the man in their middle is shut in', () => {
    const GAP = { x: 30, y: 20 };
    const sim = field(WIDTH, HEIGHT, (x, y) => x === GAP.x && y !== GAP.y);
    soldierAt(sim, GAP.x, GAP.y, P1);
    const shutIn = blockOf(sim, 5, 1, GAP.x - 2, GAP.y - 4);
    const free = blockOf(sim, 4, 1, GAP.x + 4, GAP.y - 3);
    const members = [...shutIn, ...free].map((entity) => ({ entity, x: 90, y: 20 }));
    sim.enqueue(playerCommand(P0, { kind: 'moveUnitGroup', members }));
    sim.step();
    expect(walking(sim, shutIn)).toEqual([]);
    expect(endsOf(sim, free).size).toBe(free.length);
  });

  it('walks nobody back over a node he has passed', () => {
    const SCATTERED_ROCKS = 0.2;
    const rng = new Rng(2);
    const rocks = Array.from({ length: WIDTH * HEIGHT }, () => rng.int(100) < 100 * SCATTERED_ROCKS);
    const inClear = (x: number): boolean => x < 20;
    const sim = field(WIDTH, HEIGHT, (x, y) => !inClear(x) && rocks[y * WIDTH + x] === true);
    const army = blockOf(sim, MEN, COLUMNS, START_X, 10);
    orderShift(sim, army, 60);
    sim.step();
    for (const e of walking(sim, army)) {
      const { nodes } = sim.world.get(e, PathRoute);
      expect(new Set(nodes).size).toBe(nodes.length);
    }
  });

  it('puts men sent to one node round it, one to a node', () => {
    const sim = field(WIDTH, HEIGHT);
    const army = blockOf(sim, MEN, COLUMNS, START_X, START_Y);
    const members = army.map((entity) => ({ entity, x: 118, y: 24 }));
    sim.enqueue(playerCommand(P0, { kind: 'moveUnitGroup', members }));
    sim.run(1200);

    expect(walking(sim, army)).toEqual([]);
    const places = new Set(army.map((e) => `${nodeOf(sim, e).hx},${nodeOf(sim, e).hy}`));
    expect(places.size).toBe(MEN);
    for (const e of army) expect(Math.abs(nodeOf(sim, e).hx - 118)).toBeLessThanOrEqual(6);
  });

  it('is joined by a man sent after it, who walks beside its lanes rather than in them', () => {
    const sim = field(WIDTH, HEIGHT);
    // One lane straight along the row the late man would take.
    const ahead = Array.from({ length: 5 }, (_, i) => soldierAt(sim, START_X + 2 + 2 * i, 24));
    const late = soldierAt(sim, START_X, 24);
    for (const e of ahead) {
      const { hx, hy } = nodeOf(sim, e);
      sim.enqueue(playerCommand(P0, { kind: 'moveUnit', entity: e, x: hx + SHIFT, y: hy }));
      sim.step();
    }
    sim.enqueue(playerCommand(P0, { kind: 'moveUnit', entity: late, x: START_X + SHIFT, y: 24 }));
    sim.step();

    const terrain = terrainOf(sim);
    const route = sim.world.get(late, PathRoute).nodes;
    const middle = route.slice(Math.floor(route.length / 4), Math.floor((3 * route.length) / 4));
    expect(middle.every((node) => terrain.yOf(node) !== 24)).toBe(true);
    // Beside it, not a way round: no longer than a few steps more.
    expect(route.length).toBeLessThanOrEqual(SHIFT + 5);
  });
});

describe('the search budget of a tick', () => {
  it('serves other walks beside a march whose own search is long', () => {
    const TINY_BUDGET = 4;
    const sim = field(WIDTH, HEIGHT);
    const target = soldierAt(sim, 60, 20, P1);
    const men = [soldierAt(sim, 26, 20), soldierAt(sim, 26, 22)];
    const civilian = settlerAt(sim, { jobType: CIVILIAN, position: positionOfNode(5, 5) });
    sim.world.add(civilian, Owner, { player: P0 });
    const terrain = terrainOf(sim);
    men.forEach((e, i) => {
      const y = 20 + 2 * i;
      sim.world.add(e, AttackOrder, { target });
      sim.world.add(e, Engagement, engagementRecord(0, target));
      sim.world.add(e, PathRequest, {
        start: terrain.nodeAt(26, y),
        goal: terrain.nodeAt(38, y),
        failed: false,
      });
    });
    sim.world.add(civilian, PathRequest, {
      start: terrain.nodeAt(5, 5),
      goal: terrain.nodeAt(9, 5),
      failed: false,
    });
    const everybody = [...men, civilian];
    const waiting = (): number => everybody.filter((e) => sim.world.has(e, PathRequest)).length;
    for (let pass = 0; pass < everybody.length; pass++)
      drainPathRequests(sim.world, ctxOf(sim), terrain, TINY_BUDGET);
    expect(waiting()).toBe(0);
  });
});

describe('a marching band', () => {
  it('closes up on a man who sets out behind it', () => {
    const sim = field(WIDTH, HEIGHT);
    const army = blockOf(sim, 12, 4, START_X + 20, START_Y);
    const behind = soldierAt(sim, START_X + 8, START_Y + 2);
    const members = [...army, behind].map((entity) => {
      const { hx, hy } = nodeOf(sim, entity);
      // His place lies right behind the others, not as far back as he starts.
      return { entity, x: (entity === behind ? START_X + 19 : hx) + 80, y: hy };
    });
    sim.enqueue(playerCommand(P0, { kind: 'moveUnitGroup', members }));
    sim.step();
    const gap = (): number => {
      const xs = army.map((e) => nodeOf(sim, e).hx);
      return xs.reduce((sum, x) => sum + x, 0) / xs.length - nodeOf(sim, behind).hx;
    };
    const before = gap();
    sim.run(50 * STEP_TICKS);
    expect(walking(sim, army)).toHaveLength(army.length);
    expect(gap()).toBeLessThan(before - 5);
  });

  it('lets two bands pass each other in a lane two nodes wide without stopping', () => {
    const LANE = { from: 23, to: 24 };
    const sim = field(WIDTH, HEIGHT, (x, y) => x > 40 && x < 90 && (y < LANE.from || y > LANE.to));
    const east = blockOf(sim, 8, 4, 12, 21);
    const west = blockOf(sim, 8, 4, 116, 21);
    orderShift(sim, east, 100);
    orderShift(sim, west, -100);
    const men = [...east, ...west];
    let still = 0;
    const last = new Map<Entity, { x: number; y: number }>();
    for (let tick = 0; tick < 1000 && men.some((e) => sim.world.has(e, PlayerOrder)); tick++) {
      sim.step();
      for (const e of walking(sim, men)) {
        const { x, y } = sim.world.get(e, Position);
        const was = last.get(e);
        if (was !== undefined && was.x === x && was.y === y) still++;
        last.set(e, { x, y });
      }
    }
    expect(men.some((e) => sim.world.has(e, PlayerOrder))).toBe(false);
    // A man stands only while he turns, a few ticks over the whole way.
    expect(still / men.length).toBeLessThan(2 * STEP_TICKS);
  });
});

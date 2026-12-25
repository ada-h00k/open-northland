import { hexDistanceBetween } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { DrawnGame, GameDraw, JobAssignment, Position } from '../../../src/components/index.js';
import { nodeOfPosition, type Simulation } from '../../../src/index.js';
import {
  drawPct,
  GAME_BUILDING_CLEARANCE_NODES,
  houseGameSystem,
} from '../../../src/systems/wildlife/house-game.js';
import { nextTickCtxOf } from '../../fixtures/context.js';
import { HOUSE_GAME, houseAt, hunterAt, hunterHouseSim } from '../../fixtures/hunter-house.js';

const P0 = 0;
const P1 = 1;
const WAREHOUSE = 7;
const HOUSE = { hx: 48, hy: 48 } as const;
/** Enough that the waiting cap never holds a house back. */
const ENDLESS = { ...HOUSE_GAME, waitingPerHunter: 1000 };

/** The animals that came in `ticks` of the game system alone, so nobody hunts them. */
function drawn(sim: Simulation, ticks: number): number {
  for (let i = 0; i < ticks; i++) houseGameSystem(sim.world, nextTickCtxOf(sim));
  return [...sim.world.query(DrawnGame)].length;
}

describe('the game a hunters’ house draws', () => {
  it('comes only while a hunter is posted, and stops at the number that waits per hunter', () => {
    const sim = hunterHouseSim();
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    expect(drawn(sim, 10 * HOUSE_GAME.ticksPerAnimal)).toBe(0);
    hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    expect(drawn(sim, 10 * HOUSE_GAME.ticksPerAnimal)).toBe(HOUSE_GAME.waitingPerHunter);
  });

  it('comes ever slower with each hunter of the player, in whichever house he is posted', () => {
    const rounds = 20;
    const caught = (housesOf: readonly number[]): number => {
      const sim = hunterHouseSim(ENDLESS);
      housesOf.forEach((hunters, i) => {
        const house = houseAt(sim, 30 + 34 * i, HOUSE.hy, P0);
        for (let h = 0; h < hunters; h++) hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
      });
      return drawn(sim, rounds * ENDLESS.ticksPerAnimal);
    };
    const one = caught([1]);
    const two = caught([2]);
    const spread = caught([1, 1]);
    const four = caught([2, 2]);
    expect(one).toBeGreaterThan(0);
    expect(two).toBeGreaterThan(one);
    expect(two).toBeLessThan(2 * one);
    expect(Math.abs(spread - two)).toBeLessThanOrEqual(1);
    expect(four).toBeGreaterThan(two);
    expect(four - two).toBeLessThan(two - one);
    // A hunter past the list brings nothing more.
    expect(drawPct(ENDLESS, 4)).toBe(drawPct(ENDLESS, 3));
  });

  it('counts each player’s hunters apart', () => {
    const sim = hunterHouseSim(ENDLESS);
    const own = houseAt(sim, 30, HOUSE.hy, P0);
    const other = houseAt(sim, 64, HOUSE.hy, P1);
    hunterAt(sim, 30, HOUSE.hy, own);
    hunterAt(sim, 64, HOUSE.hy, other);
    drawn(sim, 10 * ENDLESS.ticksPerAnimal);
    const at = [...sim.world.query(DrawnGame)].map((e) => sim.world.get(e, DrawnGame).house);
    expect(at.filter((house) => house === own).length).toBe(at.filter((house) => house === other).length);
  });

  it('comes out clear of every building, so a house walled in by a town draws none', () => {
    const open = hunterHouseSim(ENDLESS);
    const house = houseAt(open, HOUSE.hx, HOUSE.hy, P0);
    const town = houseAt(open, HOUSE.hx + 20, HOUSE.hy, P0, WAREHOUSE);
    hunterAt(open, HOUSE.hx, HOUSE.hy, house);
    expect(drawn(open, 20 * ENDLESS.ticksPerAnimal)).toBeGreaterThan(0);
    const { x, y } = open.world.get(town, Position);
    const stands = nodeOfPosition(x, y);
    for (const e of open.world.query(DrawnGame)) {
      const p = open.world.get(e, Position);
      const n = nodeOfPosition(p.x, p.y);
      expect(hexDistanceBetween(n.hx, n.hy, stands.hx, stands.hy)).toBeGreaterThan(
        GAME_BUILDING_CLEARANCE_NODES,
      );
    }

    const crowded = hunterHouseSim(ENDLESS);
    const inner = houseAt(crowded, HOUSE.hx, HOUSE.hy, P0);
    for (let dx = -32; dx <= 32; dx += 8)
      for (let dy = -32; dy <= 32; dy += 8)
        if (dx !== 0 || dy !== 0) houseAt(crowded, HOUSE.hx + dx, HOUSE.hy + dy, P0, WAREHOUSE);
    const hunter = hunterAt(crowded, HOUSE.hx, HOUSE.hy + 2, inner);
    expect(crowded.world.has(hunter, JobAssignment)).toBe(true);
    expect(drawn(crowded, 10 * ENDLESS.ticksPerAnimal)).toBe(0);
    expect(crowded.world.get(inner, GameDraw).shut).toBe(true);
  });
});

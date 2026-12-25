import { hexDistanceBetween } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { DrawnGame, GameDraw, HUNTER_WORK_FLAG_RADIUS, Position } from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { nodeOfPosition, positionOfNode, type Simulation } from '../../../src/index.js';
import {
  CLEAR_GROUND_PCT,
  drawPct,
  findGame,
  gamePacePct,
  houseGameSystem,
  TOWN_PACE_PCT,
} from '../../../src/systems/wildlife/house-game.js';
import {
  TRAIL_BUILDING_CLEARANCE_NODES,
  TRAIL_FARTHEST_NODES,
} from '../../../src/systems/wildlife/trail-survey.js';
import { nextTickCtxOf } from '../../fixtures/context.js';
import {
  HOUSE_GAME,
  houseAt,
  hunterAt,
  hunterHouseSim,
  townRound,
  WAREHOUSE,
} from '../../fixtures/hunter-house.js';

const P0 = 0;
const P1 = 1;
const HOUSE = { hx: 48, hy: 48 } as const;
/** How far from his house's door a hunter ends his trail here. */
const OUT = 26;
/** Enough that the waiting cap never holds a house back. */
const ENDLESS = { ...HOUSE_GAME, waitingPerHunter: 1000 };

function found(sim: Simulation): readonly Entity[] {
  return [...sim.world.query(DrawnGame)];
}

/** The animals about after `ticks` of the game system alone, each of `hunters` ending a trail every tick
 *  where he stands, so nobody hunts them. */
function drawn(sim: Simulation, ticks: number, hunters: readonly Entity[]): number {
  for (let i = 0; i < ticks; i++) {
    const ctx = nextTickCtxOf(sim);
    houseGameSystem(sim.world, ctx);
    for (const hunter of hunters) findGame(sim.world, ctx, hunter);
  }
  return found(sim).length;
}

describe('the game of a hunters’ house', () => {
  it('stays out of sight until a hunter ends a trail, and stops at the number that waits per hunter', () => {
    const sim = hunterHouseSim();
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    drawn(sim, 10 * HOUSE_GAME.ticksPerAnimal, []);
    expect(sim.world.has(house, GameDraw)).toBe(false);

    const hunter = hunterAt(sim, HOUSE.hx + OUT, HOUSE.hy, house);
    expect(drawn(sim, 10 * HOUSE_GAME.ticksPerAnimal, [])).toBe(0);
    expect(drawn(sim, 10 * HOUSE_GAME.ticksPerAnimal, [hunter])).toBe(HOUSE_GAME.waitingPerHunter);
  });

  it('makes up for an animal that strayed where no hunter of the house hunts', () => {
    const sim = hunterHouseSim();
    const house = houseAt(sim, 20, HOUSE.hy, P0);
    const hunter = hunterAt(sim, 20, HOUSE.hy + OUT, house);
    drawn(sim, 10 * HOUSE_GAME.ticksPerAnimal, [hunter]);
    const [stray] = found(sim);
    if (stray === undefined) throw new Error('nothing was found');
    sim.world.add(stray, Position, positionOfNode(20 + HUNTER_WORK_FLAG_RADIUS + 4, HOUSE.hy));
    expect(drawn(sim, 10 * HOUSE_GAME.ticksPerAnimal, [hunter])).toBe(HOUSE_GAME.waitingPerHunter + 1);
  });

  it('comes ever slower with each hunter of the player, in whichever house he is posted', () => {
    const rounds = 20;
    const caught = (housesOf: readonly number[]): number => {
      const sim = hunterHouseSim(ENDLESS);
      const hunters = housesOf.flatMap((posted, i) => {
        const hx = 24 + 42 * i;
        const house = houseAt(sim, hx, HOUSE.hy, P0);
        return Array.from({ length: posted }, () => hunterAt(sim, hx, HOUSE.hy + OUT, house));
      });
      return drawn(sim, rounds * ENDLESS.ticksPerAnimal, hunters);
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
    const own = houseAt(sim, 24, HOUSE.hy, P0);
    const other = houseAt(sim, 66, HOUSE.hy, P1);
    const hunters = [hunterAt(sim, 24, HOUSE.hy + OUT, own), hunterAt(sim, 66, HOUSE.hy + OUT, other)];
    drawn(sim, 10 * ENDLESS.ticksPerAnimal, hunters);
    const at = found(sim).map((e) => sim.world.get(e, DrawnGame).house);
    expect(at.length).toBeGreaterThan(0);
    expect(at.filter((house) => house === own).length).toBe(at.filter((house) => house === other).length);
  });

  it('is found clear of every building', () => {
    const sim = hunterHouseSim(ENDLESS);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx + OUT, HOUSE.hy, house);
    const town = { hx: HOUSE.hx + OUT + 12, hy: HOUSE.hy };
    houseAt(sim, town.hx, town.hy, P0, WAREHOUSE);
    expect(drawn(sim, 20 * ENDLESS.ticksPerAnimal, [hunter])).toBeGreaterThan(0);
    for (const e of found(sim)) {
      const { x, y } = sim.world.get(e, Position);
      const { hx, hy } = nodeOfPosition(x, y);
      expect(hexDistanceBetween(hx, hy, town.hx, town.hy)).toBeGreaterThan(TRAIL_BUILDING_CLEARANCE_NODES);
    }
  });

  it('comes slower to a house with a town grown round it, and never stops', () => {
    expect(gamePacePct(100)).toBe(100);
    expect(gamePacePct(CLEAR_GROUND_PCT)).toBe(100);
    expect(gamePacePct(0)).toBe(TOWN_PACE_PCT);
    const progress = (town: boolean): number => {
      const sim = hunterHouseSim(ENDLESS);
      const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
      if (town) townRound(sim, HOUSE.hx, HOUSE.hy, P0, TRAIL_FARTHEST_NODES);
      hunterAt(sim, HOUSE.hx, HOUSE.hy + 2, house);
      drawn(sim, 10 * ENDLESS.ticksPerAnimal, []);
      return sim.world.get(house, GameDraw).progress;
    };
    expect(progress(true)).toBeCloseTo((progress(false) * TOWN_PACE_PCT) / 100, -3);
  });
});

import { describe, expect, it } from 'vitest';
import {
  COMPASS_POINTS,
  drawnPoint,
  type HullTurn,
  lyingHull,
  swingHull,
} from '../../../src/data/sprites/hull-turn.js';

/** Compass points: a facing is 4 points, a full turn 32. */
const N = 0;
const NE = 4;
const E = 8;
const SE = 12;
const S = 16;
const W = 24;
const NW = 28;

/** The steady frame time the hull swings by, a sixth of a tick. */
const FRAME = 1 / 6;
/** The ticks a leg off a zigzag course turns the sim's hull away for. */
const ZIGZAG_LEG_TICKS = 7;
/** Longer than any wait: a ship this long under way sails a settled course. */
const LONG_UNDER_WAY = 40;

/** Draw `turn` frame by frame for `ticks` toward `aim`; the points it draws at, repeats left out. */
function draw(turn: HullTurn, aim: number, ticks: number, underWay = false): number[] {
  const points: number[] = [];
  for (let i = 0; i < Math.round(ticks / FRAME); i++) {
    swingHull(turn, aim, underWay, turn.time + FRAME);
    const point = drawnPoint(turn);
    if (points.at(-1) !== point) points.push(point);
  }
  return points;
}

/** A ship long under way at `aim`. */
function sailingHull(aim: number): HullTurn {
  const turn = lyingHull(aim, 0);
  draw(turn, aim, LONG_UNDER_WAY, true);
  return turn;
}

describe('a ship’s hull turn', () => {
  it('passes through every point between two facings, a quarter turn in 4 ticks', () => {
    const turn = lyingHull(E, 100);
    expect(draw(turn, S, 4)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16]);
    expect(draw(turn, S, 4)).toEqual([S]);
  });

  it('takes the shorter way, over north too', () => {
    expect(draw(lyingHull(NE, 0), NW, 4)).toEqual([4, 3, 2, 1, 0, 31, 30, 29, 28]);
    expect(draw(lyingHull(W, 0), N, 4)).toEqual([24, 25, 26, 27, 28, 29, 30, 31, 0]);
  });

  it('turns back from where it lies when its heading changes mid-turn', () => {
    const turn = lyingHull(E, 0);
    draw(turn, S, 2);
    expect(drawnPoint(turn)).toBe(SE);
    expect(draw(turn, NE, 4)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4]);
  });

  it('stands still while no time passes, and lies at its heading when time runs back', () => {
    const turn = lyingHull(E, 50);
    draw(turn, S, 1);
    const at = turn.at;
    swingHull(turn, S, false, turn.time);
    expect(turn.at).toBe(at);
    const waiting = sailingHull(S);
    draw(waiting, SE, 1, true);
    swingHull(waiting, SE, true, 0);
    expect(drawnPoint(waiting)).toBe(SE);
  });

  it('keeps its heading through the single legs of a zigzag course', () => {
    const turn = sailingHull(S);
    for (let leg = 0; leg < 3; leg++) {
      expect(draw(turn, SE, ZIGZAG_LEG_TICKS, true)).toEqual([S]);
      expect(draw(turn, S, 26, true)).toEqual([S]);
    }
  });

  it('follows a course one facing off that lasts, and a wider one at once', () => {
    expect(draw(sailingHull(S), SE, 12, true)).toEqual([16, 15, 14, 13, 12]);
    expect(draw(sailingHull(S), E, 4, true)).toEqual([16, 15, 14, 13, 12, 11, 10, 9, 8]);
  });

  it('swings at once onto the first course from rest', () => {
    const turn = lyingHull(E, 0);
    draw(turn, E, LONG_UNDER_WAY);
    draw(turn, E, 2, true);
    expect(draw(turn, SE, 2, true)).toEqual([8, 9, 10, 11, 12]);
  });

  it('draws a whole point however far one frame reaches', () => {
    const turn = lyingHull(NW, 0);
    for (let time = 0.1; time < 10; time += 0.7) {
      swingHull(turn, SE, false, time);
      const point = drawnPoint(turn);
      expect(Number.isInteger(point) && point >= 0 && point < COMPASS_POINTS).toBe(true);
    }
    expect(drawnPoint(turn)).toBe(SE);
  });
});

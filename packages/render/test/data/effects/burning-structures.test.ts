import { describe, expect, it } from 'vitest';
import {
  caughtStructure,
  easeStructure,
  seatLit,
  spreadOrder,
  structureFall,
  structureFlare,
} from '../../../src/data/effects/burning-structures.js';
import type { FireSeat } from '../../../src/data/effects/roof-seats.js';

const PENDING = 1000;
const LONG = 1000;

const seatAt = (x: number, on: FireSeat['on']): FireSeat => ({ x, y: 0, slope: 0, on, size: 1 });
const alightOf = (spread: number): number =>
  [0, 0.25, 0.5, 0.75, 1].filter((order) => seatLit(order, spread) > 0.5).length;

describe('the fire on a building', () => {
  it('starts at one seat, and a big one comes to burn on all of them, a small one on a part', () => {
    const big = caughtStructure('big', PENDING, 0, false);
    const small = caughtStructure('small', PENDING, 0, false);
    expect(alightOf(big.spread)).toBe(0);
    const spreads: number[] = [];
    for (let tick = 1; tick <= LONG; tick++) {
      easeStructure(big, 'big', PENDING, tick);
      easeStructure(small, 'small', PENDING, tick);
      spreads.push(alightOf(big.spread));
    }
    expect(spreads).toContain(1);
    expect(alightOf(big.spread)).toBe(5);
    expect(alightOf(small.spread)).toBeGreaterThan(0);
    expect(alightOf(small.spread)).toBeLessThan(5);
  });

  it('first seen in a game just loaded, stands at its full size', () => {
    expect(alightOf(caughtStructure('big', PENDING, 0, true).spread)).toBe(5);
  });

  it('goes out and leaves the roof black for a while', () => {
    const blaze = caughtStructure('big', PENDING, 0, true);
    easeStructure(blaze, null, 0, 50);
    expect(blaze.spread).toBe(0);
    expect(blaze.char).toBeGreaterThan(0);
    easeStructure(blaze, null, 0, LONG);
    expect(blaze.char).toBe(0);
  });

  it('flares up at each fiery blow', () => {
    const blaze = caughtStructure('small', PENDING, 0, false);
    easeStructure(blaze, 'small', PENDING - 1, 50);
    expect(structureFlare(blaze)).toBe(0);
    easeStructure(blaze, 'small', PENDING, 51);
    expect(structureFlare(blaze)).toBe(1);
  });

  it('goes down with a structure that falls', () => {
    const blaze = caughtStructure('big', PENDING, 0, true);
    expect(structureFall(blaze)).toBe(0);
    blaze.fellAt = 0;
    blaze.at = LONG;
    expect(structureFall(blaze)).toBe(1);
  });

  it('spreads outwards from a seat on the ridge', () => {
    const seats = [0, 10, 20, 30].map((x) => seatAt(x, x === 30 ? 'ridge' : 'face'));
    expect(spreadOrder(seats, 1)).toEqual([1, 2 / 3, 1 / 3, 0]);
  });
});

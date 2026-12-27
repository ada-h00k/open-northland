import { describe, expect, it } from 'vitest';
import {
  type AssaultForce,
  assaultCost,
  type TownDefence,
} from '../../../../src/systems/computer-player/military/assault-cost.js';

const PARITY = { num: 1, den: 1 };
const TARGET = { hx: 50, hy: 50 };
/** A draw between equals, in permille. */
const DRAW = 1000;

const men = (count: number): AssaultForce => ({
  points: 100 * count,
  hitpoints: 5000 * count,
  razing: 10_000 * count,
});
const tower = (hx: number) => ({ at: { hx, hy: 50 }, reach: 29, fire: 100_000, hitpoints: 50_000 });
const cost = (
  force: AssaultForce,
  fieldPoints: number,
  strongholds: TownDefence['strongholds'] = [],
  edge = PARITY,
): number => assaultCost(force, fieldPoints, strongholds, TARGET, edge);

describe('computer assault - what it costs', () => {
  it('is nothing for an undefended target and a draw against a field army of equal points', () => {
    expect(cost(men(10), 0)).toBe(0);
    expect(cost(men(10), 1000)).toBe(DRAW);
  });

  it('falls with the square of the force, so one wave of forty pays what two of twenty never would', () => {
    const held = [tower(50)];
    const small = cost(men(20), 0, held);
    expect(small).toBeGreaterThan(0);
    expect(cost(men(40), 0, held)).toBe(small / 4);
  });

  it('counts every stronghold whose bows reach the target, their fire over the time all of them stand', () => {
    const one = cost(men(40), 0, [tower(50)]);
    expect(cost(men(40), 0, [tower(50), tower(60)])).toBe(4 * one);
    expect(cost(men(40), 0, [tower(50), tower(200)])).toBe(one);
  });

  it("scales the field army by the plan's edge, and is out of the question for nobody at all", () => {
    expect(cost(men(10), 1000, [], { num: 1, den: 2 })).toBe(DRAW / 4);
    expect(cost(men(0), 0)).toBe(Number.POSITIVE_INFINITY);
  });
});

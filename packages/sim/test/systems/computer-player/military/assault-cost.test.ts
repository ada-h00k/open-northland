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
const town = (fieldPoints: number, strongholds: TownDefence['strongholds'] = []): TownDefence => ({
  fieldPoints,
  strongholds,
});

describe('computer assault - what it costs', () => {
  it('is nothing for an undefended target and a draw against a field army of equal points', () => {
    expect(assaultCost(men(10), town(0), TARGET, PARITY)).toBe(0);
    expect(assaultCost(men(10), town(1000), TARGET, PARITY)).toBe(DRAW);
  });

  it('falls with the square of the force, so one wave of forty pays what two of twenty never would', () => {
    const held = town(0, [tower(50)]);
    const small = assaultCost(men(20), held, TARGET, PARITY);
    expect(small).toBeGreaterThan(0);
    expect(assaultCost(men(40), held, TARGET, PARITY)).toBe(small / 4);
  });

  it('counts every stronghold whose bows reach the target, their fire over the time all of them stand', () => {
    const one = assaultCost(men(40), town(0, [tower(50)]), TARGET, PARITY);
    expect(assaultCost(men(40), town(0, [tower(50), tower(60)]), TARGET, PARITY)).toBe(4 * one);
    expect(assaultCost(men(40), town(0, [tower(50), tower(200)]), TARGET, PARITY)).toBe(one);
  });

  it("scales the field army by the plan's edge, and is out of the question for nobody at all", () => {
    expect(assaultCost(men(10), town(1000), TARGET, { num: 1, den: 2 })).toBe(DRAW / 4);
    expect(assaultCost(men(0), town(0), TARGET, PARITY)).toBe(Number.POSITIVE_INFINITY);
  });
});

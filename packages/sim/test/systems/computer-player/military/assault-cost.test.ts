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
  at: { hx: 250, hy: 50 },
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

  it('falls faster than the force grows, so one wave of forty pays less than two of twenty', () => {
    const held = [tower(50)];
    const small = cost(men(20), 0, held);
    expect(small).toBeGreaterThan(0);
    expect(cost(men(40), 0, held)).toBeLessThan(small / 2);
  });

  it('counts every stronghold whose bows reach the target, each shooting until its turn to fall comes', () => {
    const one = cost(men(40), 0, [tower(50)]);
    const two = cost(men(40), 0, [tower(50), tower(60)]);
    expect(two / one).toBeCloseTo(3, 1);
    expect(cost(men(40), 0, [tower(50), tower(0)])).toBe(one);
  });

  it('counts a stronghold on the way to the target, not one off it', () => {
    const one = cost(men(40), 0, [tower(50)]);
    const front = { ...tower(150), at: { hx: 150, hy: 60 } };
    const aside = { ...tower(150), at: { hx: 150, hy: 200 } };
    expect(cost(men(40), 0, [tower(50), front])).toBeGreaterThan(one);
    expect(cost(men(40), 0, [tower(50), aside])).toBe(one);
  });

  it("lets a town's houses shoot while its field army is fought, so the two cost more together", () => {
    const held = [tower(50)];
    expect(cost(men(40), 2000, held)).toBeGreaterThan(cost(men(40), 2000) + cost(men(40), 0, held));
  });

  it("scales the field army by the plan's edge, and is out of the question for nobody at all", () => {
    expect(cost(men(10), 1000, [], { num: 1, den: 2 })).toBe(DRAW / 4);
    expect(cost(men(0), 0)).toBe(Number.POSITIVE_INFINITY);
  });
});

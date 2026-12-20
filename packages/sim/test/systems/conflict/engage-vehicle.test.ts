import { describe, expect, it } from 'vitest';
import { shotDamage } from '../../../src/systems/conflict/engage-vehicle.js';

const STONE = { '0': 100, '3': 45 } as const;
const STRONGER_PCT = 115;

describe('a vehicle shot damage table', () => {
  it("is its weapon's own when the vehicle type names no percent", () => {
    expect(shotDamage(STONE, undefined)).toEqual(STONE);
  });

  it('scales every column by the vehicle type percent, rounded down', () => {
    expect(shotDamage(STONE, STRONGER_PCT)).toEqual({ '0': 115, '3': 51 });
  });
});

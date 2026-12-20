import { describe, expect, it } from 'vitest';
import { POISON_STRENGTH_STEPS, poisonedTint } from '../../../src/data/effects/poison.js';

const WHITE = 0xffffff;
const green = (tint: number): number => (tint >> 8) & 0xff;
const red = (tint: number): number => (tint >> 16) & 0xff;

describe('poison on a drawn body', () => {
  it('leaves an unpoisoned body its own tint and turns a poisoned one greener the stronger it is', () => {
    expect(poisonedTint({}, WHITE)).toBe(WHITE);
    const weak = poisonedTint({ poison: 1 }, WHITE);
    const strong = poisonedTint({ poison: POISON_STRENGTH_STEPS }, WHITE);
    expect(green(weak)).toBe(0xff);
    expect(red(strong)).toBeLessThan(red(weak));
    expect(red(weak)).toBeLessThan(0xff);
    expect(poisonedTint({ poison: POISON_STRENGTH_STEPS + 3 }, WHITE)).toBe(strong);
  });
});

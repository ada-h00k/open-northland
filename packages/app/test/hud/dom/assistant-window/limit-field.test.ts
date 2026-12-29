import { describe, expect, it } from 'vitest';
import { limitFromText } from '../../../../src/hud/dom/assistant-window/limit-field.js';

describe('the typed experience limit', () => {
  it('reads the number, kept in the range, and nothing from an empty field', () => {
    expect(limitFromText('65')).toBe(65);
    expect(limitFromText('0')).toBe(1);
    expect(limitFromText('250')).toBe(100);
    expect(limitFromText('')).toBeNull();
  });
});

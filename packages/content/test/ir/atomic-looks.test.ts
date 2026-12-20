import { describe, expect, it } from 'vitest';
import { atomicLookLookup } from '../../src/ir/atomic-looks.js';

const VIKING = 1;
const FRANK = 2;
const SPEARMAN = 33;
const SWORDSMAN = 35;
const ATTACK = 81;
const THROW = 83;

describe('atomicLookLookup', () => {
  const lookOf = atomicLookLookup({
    gfxAtomics: [
      { tribe: VIKING, job: SWORDSMAN, action: THROW, dirFrames: [], lookJob: SPEARMAN },
      { tribe: VIKING, job: SPEARMAN, action: THROW, dirFrames: [] },
    ],
  });

  it('names the class a clip borrows its look from, for that tribe, job and atomic alone', () => {
    expect(lookOf(VIKING, SWORDSMAN, THROW)).toBe(SPEARMAN);
    expect(lookOf(VIKING, SPEARMAN, THROW)).toBeUndefined();
    expect(lookOf(VIKING, SWORDSMAN, ATTACK)).toBeUndefined();
    expect(lookOf(FRANK, SWORDSMAN, THROW)).toBeUndefined();
  });

  it('borrows nothing without content', () => {
    expect(atomicLookLookup(null)(VIKING, SWORDSMAN, THROW)).toBeUndefined();
  });
});

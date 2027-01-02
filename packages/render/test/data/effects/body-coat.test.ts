import { components } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import {
  BONES_COAT,
  type CoatSource,
  packedCoats,
  RAGE_UNIT,
  SHOCK_UNIT,
} from '../../../src/data/effects/body-coat.js';
import { BURN_STEPS } from '../../../src/data/effects/burning-bodies.js';
import { RAGE_SPENT } from '../../../src/data/effects/rage.js';
import { SHOCK_COAT } from '../../../src/data/effects/shock.js';

/** Whole numbers a shader's float still tells apart. */
const FLOAT_WHOLE = 2 ** 24;
const BODIES = Array.from({ length: 200 }, (_, ref) => ref);
const most = (source: Omit<CoatSource, 'ref'>): number =>
  Math.max(...BODIES.map((ref) => packedCoats({ ref, ...source }, 0)));

describe('the packed coats of a body', () => {
  it('keep each coat to its own place, and the highest sum exact in a float', () => {
    const frozen = most({ frost: components.FROST_FULL });
    expect(frozen).toBeGreaterThan(0);
    expect(frozen).toBeLessThan(RAGE_UNIT);
    expect(most({ rage: 'spent' })).toBe(RAGE_SPENT * RAGE_UNIT);
    expect((RAGE_SPENT + 1) * RAGE_UNIT).toBeLessThanOrEqual(SHOCK_UNIT);
    expect((SHOCK_COAT.bones + BURN_STEPS + 1) * SHOCK_UNIT).toBeLessThanOrEqual(FLOAT_WHOLE);
  });

  it('put a fire past the coats of a shock, and let a shock hide it', () => {
    const faintest = packedCoats({ ref: 7, ablaze: 0.01 }, 0);
    expect(faintest).toBeGreaterThan(BONES_COAT);
    expect(faintest % SHOCK_UNIT).toBe(0);
    const shocked = { ref: 7, shocked: true };
    expect(packedCoats({ ...shocked, ablaze: 1 }, 0)).toBe(packedCoats(shocked, 0));
    expect(packedCoats({ ref: 7 }, 0)).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { PRAYER_SITE, templeOilSlotOf } from '../../../src/index.js';

const WARE = { goodType: 1, capacity: 5, input: false };
const OIL = { goodType: 2, capacity: 5, input: true };
const COIN = { goodType: 3, capacity: 20, input: true };

describe("the slot of a temple's oil", () => {
  it('is its first input, not a ware on a shelf in front of it', () => {
    expect(templeOilSlotOf({ prayerSite: PRAYER_SITE.temple, stock: [WARE, OIL, COIN] })).toBe(OIL);
  });

  it('is none for a house that is no temple', () => {
    expect(templeOilSlotOf({ prayerSite: PRAYER_SITE.headquarters, stock: [OIL] })).toBeUndefined();
  });
});

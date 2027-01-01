import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { makeLoveDuration } from '../../../../src/systems/family/children/make-love.js';
import { testContent } from '../../../fixtures/content.js';

const WOMAN = 5;
const CIVILIST = 6;
const MAKE_LOVE = 78;
const [BRISK, SLOW, UNBOUND] = [101, 102, 103];
const HER_TICKS = 50;
const BRISK_TICKS = 180;
const SLOW_TICKS = 480;
/** The Viking clip's length in our pack. */
const PINNED_TICKS = 240;

describe('makeLoveDuration', () => {
  it("takes the nation's own clip, the longer of hers and his, and the pinned time without one", () => {
    const base = testContent();
    const tribe = (typeId: number, his: string) => ({
      typeId,
      id: `nation_${typeId}`,
      kind: 'civilization',
      atomicBindings: [
        { jobType: WOMAN, atomicId: MAKE_LOVE, animation: 'her_make_love' },
        { jobType: CIVILIST, atomicId: MAKE_LOVE, animation: his },
      ],
    });
    const clip = (id: string, length: number) => ({ id, name: id, length });
    const content = parseContentSet({
      ...base,
      tribes: [...base.tribes, tribe(BRISK, 'brisk_make_love'), tribe(SLOW, 'slow_make_love')],
      atomicAnimations: [
        ...base.atomicAnimations,
        clip('her_make_love', HER_TICKS),
        clip('brisk_make_love', BRISK_TICKS),
        clip('slow_make_love', SLOW_TICKS),
      ],
    });
    expect([BRISK, SLOW, UNBOUND].map((nation) => makeLoveDuration(content, nation))).toEqual([
      BRISK_TICKS,
      SLOW_TICKS,
      PINNED_TICKS,
    ]);
  });
});

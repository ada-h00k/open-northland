import { TICKS_PER_SECOND } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { healthBar } from '../../../../src/hud/details-panel/model/bars.js';

const MAX = 100;
const WOUNDED = 40;
const POISON_PER_SECOND = 3;
/** A potion gives 20 a second and a balm 5. */
const MENDING = {
  potion: { hitpoints: 40, startedAt: 0, until: 2 * TICKS_PER_SECOND },
  balm: { hitpoints: 50, startedAt: 0, until: 10 * TICKS_PER_SECOND },
} as const;
const MENDING_PER_SECOND = 25;

describe('healthBar', () => {
  it('shows what a potion and a balm give together beside a poison at work in one body', () => {
    const bar = healthBar({
      id: 1,
      components: {
        Health: { hitpoints: WOUNDED, max: MAX },
        Mending: MENDING,
        Poison: { pending: POISON_PER_SECOND, perSecond: POISON_PER_SECOND },
      },
    });
    expect(bar).toMatchObject({ poisoned: true, healing: true });
    expect(bar?.hover).toContain(`${WOUNDED}/${MAX}`);
    expect(bar?.hover).toContain(`+${MENDING_PER_SECOND}`);
    expect(bar?.hover).toContain(`-${POISON_PER_SECOND}`);
  });
});

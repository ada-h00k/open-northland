import { describe, expect, it } from 'vitest';
import { healthBar } from '../../../../src/hud/details-panel/model/bars.js';

const MAX = 100;
const WOUNDED = 40;
const POISON_PER_SECOND = 3;
const MENDING = { pending: 50, secondsLeft: 10 } as const;
const MENDING_PER_SECOND = MENDING.pending / MENDING.secondsLeft;

describe('healthBar', () => {
  it('shows a balm and a poison that work on one body at the same time', () => {
    const bar = healthBar({
      id: 1,
      components: {
        Health: { hitpoints: WOUNDED, max: MAX },
        Mending: MENDING,
        Poison: { perSecond: POISON_PER_SECOND },
      },
    });
    expect(bar?.poisoned).toBe(true);
    expect(bar?.hover).toContain(`${WOUNDED}/${MAX}`);
    expect(bar?.hover).toContain(`+${MENDING_PER_SECOND}`);
    expect(bar?.hover).toContain(`-${POISON_PER_SECOND}`);
  });
});

import { describe, expect, it } from 'vitest';
import {
  BOLT_TICKS,
  boltPose,
  packedShock,
  SHOCK_UNIT,
  shockTremble,
} from '../../../src/data/effects/shock.js';
import { assignSettlerFields } from '../../../src/data/scene/build/collect-fields.js';
import { newDrawItem } from '../../../src/data/scene/draw-item.js';

const REF = 7;
const SWING = 24;
const ATTACKED = 82;

describe('a body lightning holds', () => {
  it('is drawn in the clip the bolt caught it in, without frost', () => {
    const item = newDrawItem('settler', REF, 0, 0, 0, 'acting');
    const pose = { atomicId: SWING, elapsed: 3, duration: 9 };
    const components = {
      CurrentAtomic: { atomicId: ATTACKED, duration: 12, effect: { kind: 'shocked', pose } },
      AtomicClock: { startedAt: 96 },
    };
    assignSettlerFields(item, components, ATTACKED, undefined, 100, undefined, undefined);
    expect(item).toMatchObject({ atomicId: SWING, elapsed: 3, atomicDuration: 9, shocked: true });
    expect(item.frost).toBeUndefined();
  });

  it('flickers and trembles by the tick, above what the frost and the rage pack', () => {
    const shocked = { ref: REF, shocked: true };
    const ticks = [0, 1, 2, 3, 4, 5, 6, 7];
    expect(new Set(ticks.map((tick) => packedShock(shocked, tick))).size).toBeGreaterThan(1);
    for (const tick of ticks) expect(packedShock(shocked, tick) % SHOCK_UNIT).toBe(0);
    expect(shockTremble(shocked, 0)).toBe(-shockTremble(shocked, 1));
    expect(packedShock({ ref: REF }, 0) + shockTremble({ ref: REF }, 0)).toBe(0);
  });

  it('is struck twice down two channels, and the light is gone at the end', () => {
    expect(boltPose(0)).toEqual({ channel: 0, light: 1 });
    expect(boltPose(2)).toEqual({ channel: 1, light: 1 });
    expect(boltPose(BOLT_TICKS).light).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { type GoodUnits, joinUnits } from '../../../src/components/index.js';
import { type Fixed, fx, ONE, ZERO } from '../../../src/core/fixed.js';

const left = (pct: number): Fixed => fx.sub(ONE, fx.div(fx.fromInt(pct), fx.fromInt(100)));
/** `amount` units, one of them with `pct` percent left. */
const opened = (amount: number, pct: number): GoodUnits => ({ amount, degreeOfUse: left(pct) });
const whole = (amount: number): GoodUnits => ({ amount, degreeOfUse: ZERO });

/** The percent left of the opened unit of `units`, to the nearest one. */
const leftPct = (units: GoodUnits): number => Math.round(fx.toFloat(fx.sub(ONE, units.degreeOfUse)) * 100);

describe('joinUnits', () => {
  it('keeps the one opened unit of either side beside the whole ones', () => {
    expect(joinUnits(whole(4), opened(1, 60))).toEqual(opened(5, 60));
    expect(joinUnits(opened(1, 60), whole(2))).toEqual(opened(3, 60));
  });

  it('makes a whole unit of two opened ones and leaves what is over', () => {
    const joined = joinUnits(opened(4, 60), opened(1, 70));
    expect(joined.amount).toBe(5);
    expect(leftPct(joined)).toBe(30);
  });

  it('loses what is over when it is under a fifth of a unit', () => {
    expect(joinUnits(opened(4, 60), opened(1, 50))).toEqual(whole(4));
    expect(joinUnits(opened(1, 60), opened(1, 59))).toEqual(whole(1));
    const fifth = joinUnits(opened(1, 60), opened(1, 60));
    expect([fifth.amount, leftPct(fifth)]).toEqual([2, 20]);
  });

  it('makes one opened unit of two that do not fill a whole', () => {
    const joined = joinUnits(opened(1, 30), opened(1, 40));
    expect(joined.amount).toBe(1);
    expect(leftPct(joined)).toBe(70);
  });

  it('counts two halves worn down in rounded-up steps as one whole unit', () => {
    const TOOL_USES = 100;
    const halfWorn = fx.mulInt(fx.divCeil(ONE, fx.fromInt(TOOL_USES)), TOOL_USES / 2);
    expect(joinUnits({ amount: 1, degreeOfUse: halfWorn }, { amount: 1, degreeOfUse: halfWorn })).toEqual(
      whole(1),
    );
  });
});

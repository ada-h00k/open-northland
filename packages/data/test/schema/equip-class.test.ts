import { describe, expect, it } from 'vitest';
import { EquipClass } from '../../src/schema/actors/equipment.js';

// The equip effect axis: optional integer-percent effect fields + rated uses on a good's EquipClass.
// Magnitudes are project balance (user rule 2026-07-24); the schema only enforces their shape.

describe('EquipClass', () => {
  it('rejects out-of-range or fractional percents and zero uses', () => {
    const bottle = { category: 'misc', wears: true, uses: 2 } as const; // a valid draught but for the percent
    expect(() => EquipClass.parse({ ...bottle, restorePct: { hunger: 0 } })).toThrow();
    expect(() => EquipClass.parse({ ...bottle, restorePct: { fatigue: 101 } })).toThrow();
    expect(() => EquipClass.parse({ ...bottle, restorePct: { healthMax: 50.5 } })).toThrow();
    expect(() => EquipClass.parse({ category: 'tool', uses: 0 })).toThrow();
    expect(() => EquipClass.parse({ category: 'tool', productionBonusPct: -40 })).toThrow();
    expect(() => EquipClass.parse({ category: 'boots', speedBonusPct: 40 })).toThrow(); // no such field
  });

  it('rejects a wearing item without rated uses (it would never break)', () => {
    expect(() => EquipClass.parse({ category: 'boots', wears: true })).toThrow(/rate its uses/);
    expect(EquipClass.parse({ category: 'boots', wears: true, uses: 1 }).uses).toBe(1);
  });

  it('lets a permanent item top up a need but rejects one that heals without wearing', () => {
    expect(EquipClass.parse({ category: 'misc', restorePct: { hunger: 40 } }).restorePct).toEqual({
      hunger: 40,
    });
    expect(() => EquipClass.parse({ category: 'misc', restorePct: { healthMax: 50 } })).toThrow(/wear down/);
  });

  it('stops a bearer for a draught that slows hunger and fatigue, or for one that only restores them', () => {
    const bottle = { category: 'misc', wears: true, uses: 2 } as const;
    const needDrainRelief = { pct: 50, ticks: 2160 };
    const mead = EquipClass.parse({ ...bottle, stopsToDrink: true, needDrainRelief });
    expect(mead.needDrainRelief).toEqual(needDrainRelief);
    const restoring = { ...bottle, stopsToDrink: true, needDrainRelief, restorePct: { hunger: 20 } };
    expect(EquipClass.parse(restoring).restorePct).toEqual({ hunger: 20 });
    const food = EquipClass.parse({ ...bottle, stopsToDrink: true, restorePct: { hunger: 40 } });
    expect(food.needDrainRelief).toBeUndefined();
    expect(() => EquipClass.parse({ ...bottle, needDrainRelief })).toThrow(/stops its bearer/);
    expect(() => EquipClass.parse({ ...bottle, stopsToDrink: true })).toThrow(/slows or restores/);
    expect(() =>
      EquipClass.parse({ category: 'misc', stopsToDrink: true, restorePct: { hunger: 40 } }),
    ).toThrow(/wear down/);
    expect(() =>
      EquipClass.parse({ ...bottle, stopsToDrink: true, needDrainRelief, restorePct: { healthMax: 30 } }),
    ).toThrow(/does not heal/);
    expect(() =>
      EquipClass.parse({ ...bottle, stopsToDrink: true, needDrainRelief: { pct: 0, ticks: 10 } }),
    ).toThrow();
  });

  it('keeps the soldier-only and formed-from marks to misc goods, forming from an opened part only with both', () => {
    const pairs = [
      ['food_simple', 'mead'],
      ['food_simple', 'spice'],
    ] as const;
    const ration = {
      wears: true,
      uses: 2,
      soldierOnly: true,
      formedFrom: pairs,
      setsDownAs: 'food_simple',
    } as const;
    expect(EquipClass.parse({ category: 'misc', ...ration }).formedFrom).toEqual(pairs);
    expect(() => EquipClass.parse({ category: 'boots', ...ration })).toThrow(/only a misc good/);
    expect(EquipClass.parse({ category: 'misc', ...ration, formsFromOpened: true }).formsFromOpened).toBe(
      true,
    );
    const { formedFrom: _parts, setsDownAs: _leaves, ...unformed } = ration;
    expect(() => EquipClass.parse({ category: 'misc', ...unformed, formsFromOpened: true })).toThrow(
      /opened part/,
    );
    const { setsDownAs: _alone, ...noLeftover } = ration;
    expect(() => EquipClass.parse({ category: 'misc', ...noLeftover })).toThrow();
  });

  it('takes a meal bonus only on a misc good that wears down', () => {
    const spice = {
      category: 'misc',
      wears: true,
      uses: 5,
      mealBonusPct: { hunger: 15, fatigue: 15 },
    } as const;
    expect(EquipClass.parse(spice).mealBonusPct).toEqual({ hunger: 15, fatigue: 15 });
    expect(() => EquipClass.parse({ ...spice, wears: false })).toThrow(/wear down/);
    expect(() => EquipClass.parse({ ...spice, category: 'boots' })).toThrow();
  });

  it('takes a company draught only as a bottle its bearer stops to drink', () => {
    const mug = { category: 'misc', wears: true, uses: 4, companyHoldSeconds: 900 } as const;
    expect(EquipClass.parse({ ...mug, stopsToDrink: true }).companyHoldSeconds).toBe(900);
    expect(() => EquipClass.parse(mug)).toThrow();
    expect(() => EquipClass.parse({ ...mug, stopsToDrink: true, wears: false })).toThrow();
  });
});

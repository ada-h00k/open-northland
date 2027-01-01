import { describe, expect, it } from 'vitest';
import {
  CRAFT_PLANS_BY_BUILDING_ID,
  NATION_CRAFT_PLANS,
} from '../../../../src/systems/computer-player/workforce/craft-plans.js';
import {
  ARMY_RESERVE_UNITS,
  type ArmyNeed,
  REST_SEAT,
  STOCK_BAND_DIVISOR,
  type StockCraftPlan,
  type StockReads,
  type StockTarget,
  stockSeats,
} from '../../../../src/systems/computer-player/workforce/craft-stock.js';

const PLATE = 1;
const SWORD = 2;
const SPEAR = 3;
const SHORT = 4;
const GOODS: Readonly<Record<string, number>> = { plate: PLATE, sword: SWORD, spear: SPEAR, short: SHORT };
const PRODUCTS = [PLATE, SWORD, SPEAR, SHORT];
/** Operators of the workshops consuming {@link SHORT} in the fake seat. */
const SHORT_CONSUMERS = 3;

const PLAN: StockCraftPlan = {
  wants: [
    { goods: ['plate'], target: { kind: 'army', need: 'armour' } },
    { goods: ['sword'], target: { kind: 'army', need: 'sword' } },
    { goods: ['spear'], target: { kind: 'army', need: 'spear' } },
    { goods: ['short'], target: { kind: 'army', need: 'sword' }, until: 'sword' },
    { goods: ['short'], target: { kind: 'consumers', perConsumer: 1 } },
  ],
  overflow: [['sword', 'spear'], ['plate']],
};

function reads(
  stock: Readonly<Partial<Record<number, number>>> = {},
  recruits: Readonly<Partial<Record<ArmyNeed, number>>> = {},
  more: Partial<StockReads> = {},
): StockReads {
  return {
    typeOf: (id) => GOODS[id],
    units: (good) => stock[good] ?? 0,
    wholeUnits: (good) => stock[good] ?? 0,
    consumers: (good) => (good === SHORT ? SHORT_CONSUMERS : 0),
    recruits: (need) => recruits[need] ?? 0,
    bareSoldiers: () => 0,
    earned: () => true,
    readying: () => false,
    facesArchers: () => false,
    shortPct: () => 0,
    bag: () => ({ users: 0, carrying: 0 }),
    fuel: () => 0,
    yardBill: () => 0,
    ...more,
  };
}

/** The seats of a crew of `crew` operators with nothing selected yet. */
function fresh(crew: number): (readonly number[])[] {
  return Array.from({ length: crew }, () => []);
}

describe('stock-driven craft seats', () => {
  it('gives every army want a man first, the most lacking first, then the inputs, then the larger lack', () => {
    const r = reads({}, { armour: 10, sword: 2 });
    expect(stockSeats(PLAN, r, PRODUCTS, fresh(2)).seats).toEqual([['plate'], ['sword']]);
    // Five men: one each on the three army wants and the input buffer, and a second on the armour, which
    // lacks the most beyond the share its first man covers; the places fill in rank order.
    expect(stockSeats(PLAN, r, PRODUCTS, fresh(5)).seats).toEqual([
      ['plate'],
      ['plate'],
      ['sword'],
      ['spear'],
      ['short'],
    ]);
  });

  it('holds the army wants to the recruits still to arm and a reserve', () => {
    const target = 7 + ARMY_RESERVE_UNITS;
    expect(stockSeats(PLAN, reads({ [SWORD]: target - 1 }, { sword: 7 }), [SWORD], [[SWORD]]).seats).toEqual([
      ['sword'],
    ]);
    // At the line every want is met and the man works the overflow.
    expect(stockSeats(PLAN, reads({ [SWORD]: target }, { sword: 7 }), [SWORD], [[SWORD]]).seats).toEqual([
      ['sword', 'spear'],
    ]);
  });

  it('takes a want nobody works up again only under its band', () => {
    const band = Math.ceil(ARMY_RESERVE_UNITS / STOCK_BAND_DIVISOR);
    const work = (units: number) =>
      stockSeats(PLAN, reads({ [SPEAR]: units }), [SPEAR], [[SWORD, SPEAR]]).seats;
    expect(work(ARMY_RESERVE_UNITS - band)).toEqual([['sword', 'spear']]);
    expect(work(ARMY_RESERVE_UNITS - band - 1)).toEqual([['spear']]);
  });

  it('arms the soldiers who serve without armour beside the recruits', () => {
    const armoured = (stock: number, bare: number) =>
      stockSeats(
        PLAN,
        reads({ [PLATE]: stock }, { armour: 2 }, { bareSoldiers: () => bare }),
        [PLATE],
        [[PLATE]],
      ).seats[0];
    const line = 2 + ARMY_RESERVE_UNITS;
    expect(armoured(line, 0)).not.toBe(armoured(line, 3));
    expect(armoured(line, 3)).toEqual(['plate']);
    expect(armoured(line + 3, 3)).toEqual(armoured(line, 0));
  });

  it("splits a class's recruits by the nation's share of short weapons, each kind with its own reserve", () => {
    const plan: StockCraftPlan = {
      wants: [
        { goods: ['sword'], target: { kind: 'army', need: 'sword', weapon: 'long' } },
        { goods: ['short'], target: { kind: 'army', need: 'sword', weapon: 'short' } },
      ],
      overflow: [],
    };
    const RECRUITS = 8;
    const SHORT_PCT = 25;
    const held = (long: number, short: number, shortPct = SHORT_PCT) =>
      stockSeats(
        plan,
        reads(
          { [SWORD]: long, [SHORT]: short },
          { sword: RECRUITS },
          {
            shortPct: () => shortPct,
          },
        ),
        PRODUCTS,
        [[SWORD], [SHORT]],
      ).seats;
    const longLine = 6 + ARMY_RESERVE_UNITS;
    const shortLine = 2 + ARMY_RESERVE_UNITS;
    expect(held(longLine - 1, shortLine - 1)).toEqual([['sword'], ['short']]);
    expect(held(longLine, shortLine)).toEqual([REST_SEAT, REST_SEAT]);
    // Every sword short while the long one is unearned.
    expect(held(0, shortLine, 100)).toEqual([['short'], ['short']]);
  });

  it('makes one bag good for each man without or a few at a time, and a spare', () => {
    const work = (target: Extract<StockTarget, { kind: 'bagged' }>, stock: number, carrying: number) => {
      const plan: StockCraftPlan = { wants: [{ goods: ['spear'], target }], overflow: [] };
      const r = reads({ [SPEAR]: stock }, {}, { bag: () => ({ users: 20, carrying }) });
      return stockSeats(plan, r, PRODUCTS, [[SPEAR]]).seats[0] !== REST_SEAT;
    };
    expect(work({ kind: 'bagged', spare: 2 }, 6, 15)).toBe(true);
    expect(work({ kind: 'bagged', spare: 2 }, 7, 15)).toBe(false);
    expect(work({ kind: 'bagged', most: 3 }, 2, 0)).toBe(true);
    expect(work({ kind: 'bagged', most: 3 }, 3, 0)).toBe(false);
  });

  it('makes no surplus of a capped bag good', () => {
    const surplus = (capped?: true) => {
      const plan: StockCraftPlan = {
        wants: [
          { goods: ['sword'], target: { kind: 'bagged' } },
          { goods: ['spear'], target: { kind: 'bagged', ...(capped && { capped }) } },
        ],
        overflow: [],
      };
      return stockSeats(plan, reads({}, {}, { bag: () => ({ users: 20, carrying: 0 }) }), PRODUCTS, [[]])
        .surplus;
    };
    expect(surplus()).toEqual([['sword'], ['spear']]);
    expect(surplus(true)).toEqual([['sword']]);
  });

  it('makes of two bag goods only the lacking one, and counts none the workshop cannot make', () => {
    const plan: StockCraftPlan = {
      wants: [{ goods: ['sword', 'spear'], target: { kind: 'bagged' } }],
      overflow: [],
    };
    const seat = (stock: Readonly<Partial<Record<number, number>>>, products = PRODUCTS) =>
      stockSeats(plan, reads(stock, {}, { bag: () => ({ users: 20, carrying: 0 }) }), products, [[]])
        .seats[0];
    expect(seat({})).toEqual(['sword', 'spear']);
    expect(seat({ [SWORD]: 50 })).toEqual(['spear']);
    expect(seat({ [SWORD]: 50 }, [SPEAR])).toEqual(['spear']);
    expect(seat({ [SWORD]: 20, [SPEAR]: 20 })).toBe(REST_SEAT);
  });

  it('puts half the druids on the agility potion ahead of all else against an army of archers', () => {
    const brews: Readonly<Record<string, number>> = {
      potion_berserker: 1,
      potion_heal_big: 2,
      potion_agility: 3,
    };
    const plan = CRAFT_PLANS_BY_BUILDING_ID.work_druid_01 as StockCraftPlan;
    const crew = (men: number, facesArchers: boolean) => {
      const bag = () => ({ users: 20, carrying: 0 });
      const r = reads({}, {}, { typeOf: (id) => brews[id], bag, facesArchers: () => facesArchers });
      return stockSeats(plan, r, Object.values(brews), fresh(men)).seats;
    };
    expect(crew(2, false)).toEqual([['potion_berserker'], ['potion_heal_big']]);
    expect(crew(1, true)).toEqual([['potion_agility']]);
    expect(crew(2, true)).toEqual([['potion_agility'], ['potion_berserker']]);
  });

  it('leaves the agility potion until every soldier has his healing potion, unless archers are the enemy', () => {
    const brews: Readonly<Record<string, number>> = { potion_heal_big: 2, potion_agility: 3 };
    const plan = CRAFT_PLANS_BY_BUILDING_ID.work_druid_01 as StockCraftPlan;
    /** What the lone druid brews for 20 soldiers, `healed` of them with a healing potion and three more in store. */
    const loneDruid = (healed: number) => {
      const bag = (good: number) => ({ users: 20, carrying: good === 2 ? healed : 0 });
      const r = reads({ 2: 3 }, {}, { typeOf: (id) => brews[id], bag });
      return stockSeats(plan, r, Object.values(brews), fresh(1)).seats[0];
    };
    expect(loneDruid(12)).toEqual(['potion_heal_big']);
    expect(loneDruid(20)).toEqual(['potion_agility']);
  });

  it('gives the poison, the balm and the healing potion a druid each in a full hut of a hard seat', () => {
    const brews: Readonly<Record<string, number>> = { poison: 1, balm_heal: 2, potion_heal_big: 3 };
    const plan = NATION_CRAFT_PLANS.twoBrews.work_druid_01 as StockCraftPlan;
    const r = reads({}, {}, { typeOf: (id) => brews[id], bag: () => ({ users: 20, carrying: 0 }) });
    const crew = (men: number) => stockSeats(plan, r, Object.values(brews), fresh(men)).seats;
    expect(crew(2)).toEqual([['poison'], ['balm_heal']]);
    expect(crew(3)).toEqual([['poison'], ['balm_heal'], ['potion_heal_big']]);
  });
});

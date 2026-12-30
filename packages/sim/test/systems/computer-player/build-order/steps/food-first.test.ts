import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { Building, Stockpile } from '../../../../../src/components/index.js';
import type { Simulation } from '../../../../../src/index.js';
import { ownedBuildings } from '../../../../../src/systems/ai-shared/seat-roster.js';
import {
  flourLiesUnbaked,
  focusChainSite,
} from '../../../../../src/systems/computer-player/build-order/steps/food-first.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing } from '../../../../fixtures/buildings.js';
import { withLooks } from '../../../../fixtures/content/looks.js';
import {
  aiSim,
  BAKERY_TYPE,
  BARRACKS_TYPE,
  BREWERY_TYPE,
  ctxOf,
  entityOfBuilding,
  HOME_TYPE,
  HQ_TYPE,
  HQ_X,
  HQ_Y,
  MILL_TYPE,
  placeHq,
  SEAT,
  STONE,
  spawnMen,
  VIKING,
  WELL_TYPE,
} from '../../support.js';

const DRUID_TYPE = 90;
const TEMPLE_TYPE = 91;
const UPPER_DRUID_TYPE = 92;
const MINT_TYPE = 93;
const DRYING_HOUSE_TYPE = 94;
const base = aiContent();
/** The units of the brewery's one-good bill. */
const BREWERY_BILL_UNITS = 5;
const content = parseContentSet(
  withLooks({
    ...base,
    buildings: [
      ...base.buildings.map((b) =>
        b.typeId === BREWERY_TYPE
          ? { ...b, construction: [{ goodType: STONE, amount: BREWERY_BILL_UNITS }] }
          : b,
      ),
      {
        typeId: DRUID_TYPE,
        id: 'work_druid_00',
        kind: 'workplace',
        upgradeTarget: UPPER_DRUID_TYPE,
        construction: [{ goodType: STONE, amount: 1 }],
      },
      {
        typeId: UPPER_DRUID_TYPE,
        id: 'work_druid_01',
        kind: 'workplace',
        construction: [{ goodType: STONE, amount: 1 }],
      },
      {
        typeId: MINT_TYPE,
        id: 'work_coin_mint',
        kind: 'workplace',
        construction: [{ goodType: STONE, amount: 1 }],
      },
      {
        typeId: DRYING_HOUSE_TYPE,
        id: 'work_drying_house',
        kind: 'workplace',
        construction: [{ goodType: STONE, amount: BREWERY_BILL_UNITS }],
      },
      {
        typeId: TEMPLE_TYPE,
        id: 'work_temple',
        kind: 'workplace',
        prayerSite: 'temple',
        construction: [{ goodType: STONE, amount: 1 }],
      },
    ],
  }),
);

/** A seat with a home and an open site of each `types`, placed apart beside the headquarters. */
function seatWithSites(types: readonly number[]): Simulation {
  const sim = seatWithHomeSite(types);
  finish(sim, HOME_TYPE);
  return sim;
}

/** {@link seatWithSites} with its home still a site. */
function seatWithHomeSite(types: readonly number[]): Simulation {
  const sim = aiSim(1, content);
  placeHq(sim);
  for (const [i, buildingType] of [HOME_TYPE, ...types].entries()) {
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, buildingType, VIKING),
      x: HQ_X - 12 + 6 * i,
      y: HQ_Y + 8,
      owner: SEAT,
      underConstruction: true,
    });
  }
  sim.step();
  return sim;
}

const focusOf = (sim: Simulation, hurried?: ReadonlySet<string>, hungry?: boolean) =>
  focusChainSite(sim.world, { ...ctxOf(sim), content }, ownedBuildings(sim.world, SEAT), hurried, hungry);

const finish = (sim: Simulation, buildingType: number): void => {
  sim.enqueueSetup({ kind: 'debugCompleteConstruction', target: entityOfBuilding(sim, buildingType) });
  sim.step();
};

describe('focusChainSite', () => {
  it('names the home site ahead of the chain until the first home stands', () => {
    const sim = seatWithHomeSite([MILL_TYPE]);
    expect(focusOf(sim)).toBe(entityOfBuilding(sim, HOME_TYPE));
    finish(sim, HOME_TYPE);
    expect(focusOf(sim)).toBe(entityOfBuilding(sim, MILL_TYPE));
  });

  it('names the mill site, then the well, then the bakery, each until one of its kind stands', () => {
    const sim = seatWithSites([BAKERY_TYPE, WELL_TYPE, MILL_TYPE]);
    expect(focusOf(sim)).toBe(entityOfBuilding(sim, MILL_TYPE));
    finish(sim, MILL_TYPE);
    expect(focusOf(sim)).toBe(entityOfBuilding(sim, WELL_TYPE));
    finish(sim, WELL_TYPE);
    expect(focusOf(sim)).toBe(entityOfBuilding(sim, BAKERY_TYPE));
    finish(sim, BAKERY_TYPE);
    expect(focusOf(sim)).toBeNull();
  });

  it('names past the chain the first barracks, with no mill owned too, then the druid hut and the temple', () => {
    const sim = seatWithSites([TEMPLE_TYPE, DRUID_TYPE, BARRACKS_TYPE, MILL_TYPE]);
    expect(focusOf(sim)).toBe(entityOfBuilding(sim, MILL_TYPE));
    finish(sim, MILL_TYPE);
    expect(focusOf(sim)).toBe(entityOfBuilding(sim, BARRACKS_TYPE));
    expect(focusOf(seatWithSites([BARRACKS_TYPE, BAKERY_TYPE]))).not.toBeNull();
    finish(sim, BARRACKS_TYPE);
    expect(focusOf(sim)).toBe(entityOfBuilding(sim, DRUID_TYPE));
    finish(sim, DRUID_TYPE);
    expect(focusOf(sim)).toBe(entityOfBuilding(sim, TEMPLE_TYPE));
    finish(sim, TEMPLE_TYPE);
    expect(focusOf(sim)).toBeNull();
  });

  it('names the first upper druid hut and the mint only on a seat that hurries them', () => {
    const sim = seatWithSites([DRUID_TYPE, MINT_TYPE]);
    finish(sim, DRUID_TYPE);
    const hut = entityOfBuilding(sim, DRUID_TYPE);
    sim.enqueueSetup({ kind: 'upgradeBuilding', building: hut, target: UPPER_DRUID_TYPE });
    sim.step();
    expect(focusOf(sim)).toBeNull();
    expect(focusOf(sim, new Set(['work_coin_mint']))).toBe(entityOfBuilding(sim, MINT_TYPE));
    expect(focusOf(sim, new Set(['work_druid_01', 'work_coin_mint']))).toBe(hut);
  });

  it('names the drying house ahead of the druid hut from its first unit on a seat that hurries it', () => {
    const sim = seatWithSites([DRUID_TYPE, DRYING_HOUSE_TYPE]);
    expect(focusOf(sim)).toBe(entityOfBuilding(sim, DRUID_TYPE));
    expect(focusOf(sim, new Set(['work_drying_house']))).toBe(entityOfBuilding(sim, DRYING_HOUSE_TYPE));
  });

  it('names the brewery ahead of the druid hut only once two units of its bill are left to bring', () => {
    const sim = seatWithSites([DRUID_TYPE, BREWERY_TYPE]);
    const brewery = entityOfBuilding(sim, BREWERY_TYPE);
    /** Lay all of the brewery's bill at its site but `missing` units. */
    const bring = (missing: number): void => {
      sim.world.mut(brewery, Stockpile).amounts.set(STONE, BREWERY_BILL_UNITS - missing);
    };
    bring(3);
    expect(focusOf(sim)).toBe(entityOfBuilding(sim, DRUID_TYPE));
    bring(2);
    expect(focusOf(sim)).toBe(brewery);
  });

  it('names the food house with the least left to bring on a hungry seat, behind its first barracks', () => {
    const sim = seatWithSites([DRUID_TYPE, BREWERY_TYPE, BREWERY_TYPE, BARRACKS_TYPE]);
    const [first, second] = ownedBuildings(sim.world, SEAT).filter(
      (e) => sim.world.get(e, Building).buildingType === BREWERY_TYPE,
    );
    if (first === undefined || second === undefined) throw new Error('setup: two breweries');
    sim.world.mut(second, Stockpile).amounts.set(STONE, 1);
    const hungryFocus = () => focusOf(sim, undefined, true);
    expect(hungryFocus()).toBe(entityOfBuilding(sim, BARRACKS_TYPE));
    finish(sim, BARRACKS_TYPE);
    expect(hungryFocus()).toBe(second);
    // Another of a kind the seat has counts too.
    sim.enqueueSetup({ kind: 'debugCompleteConstruction', target: second });
    sim.step();
    expect(hungryFocus()).toBe(first);
    expect(focusOf(sim)).toBe(entityOfBuilding(sim, DRUID_TYPE));
  });
});

describe('flourLiesUnbaked', () => {
  const FLOUR_TYPE = 90;
  /** The fixture's edible good, `food_simple`. */
  const FOOD = 3;
  const MOUTHS = 4;
  const milled = parseContentSet(
    withLooks({ ...base, goods: [...base.goods, { typeId: FLOUR_TYPE, id: 'flour', weight: 1 }] }),
  );

  /** Whether a seat of {@link MOUTHS} men with that much flour and food in its headquarters lacks bakers. */
  function lacksBakers(flour: number, food: number): boolean {
    const sim = aiSim(1, milled);
    placeHq(sim);
    spawnMen(sim, MOUTHS);
    sim.step();
    const { amounts } = sim.world.mut(entityOfBuilding(sim, HQ_TYPE), Stockpile);
    amounts.set(FLOUR_TYPE, flour);
    amounts.set(FOOD, food);
    return flourLiesUnbaked(sim.world, { ...ctxOf(sim), content: milled }, SEAT);
  }

  it('holds while flour piles up beside less than a meal a mouth, and in no other case', () => {
    expect(lacksBakers(15, MOUTHS - 1)).toBe(true);
    expect(lacksBakers(15, MOUTHS)).toBe(false);
    expect(lacksBakers(14, MOUTHS - 1)).toBe(false);
  });
});

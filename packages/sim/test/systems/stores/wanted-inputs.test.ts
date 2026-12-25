import { type BuildingType, PRAYER_SITE } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { inputWantedBy } from '../../../src/systems/stores/index.js';

const GOLD = 7;
const MEAD = 43;
const SPICE = 78;
const AMULET = 68;
const VIKING = 1;
const SARACEN = 4;
const TICKS = 20;

/** A mint whose shared amulet takes gold and mead, and whose Saracen amulet takes gold and spice. */
const MINT: Pick<BuildingType, 'recipes' | 'nationRecipes' | 'produces' | 'stock'> = {
  stock: [],
  produces: [AMULET],
  recipes: [
    {
      inputs: [
        { goodType: GOLD, amount: 1 },
        { goodType: MEAD, amount: 1 },
      ],
      outputs: [{ goodType: AMULET, amount: 1 }],
      ticks: TICKS,
    },
  ],
  nationRecipes: [
    {
      nations: [SARACEN],
      recipe: {
        inputs: [
          { goodType: GOLD, amount: 1 },
          { goodType: SPICE, amount: 1 },
        ],
        outputs: [{ goodType: AMULET, amount: 1 }],
        ticks: TICKS,
      },
    },
  ],
};

const anything = (): boolean => true;

describe('the good a nation burns in its temple rites', () => {
  const OIL = 15;
  const COIN = 8;
  const temple = {
    ...MINT,
    produces: [],
    recipes: [],
    nationRecipes: [],
    prayerSite: PRAYER_SITE.temple,
    stock: [OIL, COIN].map((goodType) => ({ goodType, capacity: 5, input: true })),
  };

  it('is taken in by the temples of that nation alone, and the oil by every temple', () => {
    expect(inputWantedBy(temple, COIN, anything, SARACEN, COIN)).toBe(true);
    expect(inputWantedBy(temple, COIN, anything, VIKING)).toBe(false);
    expect(inputWantedBy(temple, OIL, anything, VIKING)).toBe(true);
  });
});

describe('the inputs a house of a nation with its own recipe takes in', () => {
  it("takes its own recipe's inputs and refuses those only the shared recipe uses", () => {
    expect(inputWantedBy(MINT, SPICE, anything, SARACEN)).toBe(true);
    expect(inputWantedBy(MINT, MEAD, anything, SARACEN)).toBe(false);
    expect(inputWantedBy(MINT, GOLD, anything, SARACEN)).toBe(true);
  });

  it("leaves another nation on the shared recipe, refusing the nation recipe's own input", () => {
    expect(inputWantedBy(MINT, MEAD, anything, VIKING)).toBe(true);
    expect(inputWantedBy(MINT, SPICE, anything, VIKING)).toBe(false);
    expect(inputWantedBy(MINT, GOLD, anything, VIKING)).toBe(true);
  });
});

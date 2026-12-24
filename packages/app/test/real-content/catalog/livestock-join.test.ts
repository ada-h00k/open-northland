import { systems } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { hasRealIr, loadContentUnderTest } from '../helpers.js';

/** The real `goodtypes.ini` / `animaltypes.ini` / `houses.ini` ids the slug join must land on. */
const CATTLE_TRIBE = 10;
const GOAT_TRIBE = 14;
const SHEEP_TRIBE = 19;
const CAMEL_TRIBE = 21;
const SHEEP_GOOD = 57;
const CATTLE_GOOD = 58;
const GOATS_GOOD = 73;
const CAMELS_GOOD = 80;
const MEAT_GOOD = 21;
const ANIMAL_FARM = 17;
/** `jobtypes.ini` breeder `allowatomic 87 88 94 98` - the slaughter clip per species. */
const SLAY_SHEEP_ATOMIC = 87;
const SLAY_CATTLE_ATOMIC = 88;
const SLAY_GOATS_ATOMIC = 94;
const SLAY_CAMELS_ATOMIC = 98;
const SARACEN = 4;

/**
 * The husbandry slug joins against the REAL extracted content: the species goods (`sheep` 57 /
 * `cattle` 58 / `goats` 73 / `camels` 80) must resolve to their animal tribes, the animal farm must classify as the livestock
 * workplace and carry those four recipes alone, and each species must find the slaughter clip the
 * breeder binds. Pinned here because the joins ride slug equality across three extractor lanes (goods,
 * tribes, and the `setatomic` clip names) - a rename would break husbandry silently while every
 * synthetic fixture stays green.
 */
describe.runIf(hasRealIr())('livestock content join on real content', () => {
  it('joins species, workplace, and the meat byproduct to the real ids', async () => {
    const { real } = await loadContentUnderTest();
    expect(systems.isLivestockWorkplaceType(real, ANIMAL_FARM)).toBe(true);
    expect(systems.livestockTribeOfGood(real, SHEEP_GOOD)).toBe(SHEEP_TRIBE);
    expect(systems.livestockTribeOfGood(real, CATTLE_GOOD)).toBe(CATTLE_TRIBE);
    expect(systems.livestockGoodOfTribe(real, SHEEP_TRIBE)).toBe(SHEEP_GOOD);
    expect(systems.livestockGoodOfTribe(real, CATTLE_TRIBE)).toBe(CATTLE_GOOD);
    expect(systems.slayAtomicOfSpecies(real, SHEEP_GOOD)).toBe(SLAY_SHEEP_ATOMIC);
    expect(systems.slayAtomicOfSpecies(real, CATTLE_GOOD)).toBe(SLAY_CATTLE_ATOMIC);
    expect(systems.livestockGoodOfTribe(real, GOAT_TRIBE)).toBe(GOATS_GOOD);
    expect(systems.slayAtomicOfSpecies(real, GOATS_GOOD)).toBe(SLAY_GOATS_ATOMIC);
    expect(systems.isCatchableAnimal(real, GOAT_TRIBE)).toBe(true);
    expect(systems.livestockGoodOfTribe(real, CAMEL_TRIBE)).toBe(CAMELS_GOOD);
    expect(systems.slayAtomicOfSpecies(real, CAMELS_GOOD)).toBe(SLAY_CAMELS_ATOMIC);
    expect(systems.isCatchableAnimal(real, CAMEL_TRIBE)).toBe(true);
  });

  it('gives goats, camels, the caravan and the mixed herd to the Saracens alone', async () => {
    const { real } = await loadContentUnderTest();
    const nations = systems.playableTribes(real);
    const mixed = nations.filter((t) => t.mixedHerd !== undefined);
    expect(mixed.map((t) => t.typeId)).toEqual([SARACEN]);
    // The second species always breeds along; the third and the fourth add less and less.
    expect(mixed[0]?.mixedHerd).toEqual({ alongPct: [100, 40, 15], limit: 22 });
    for (const species of [GOAT_TRIBE, CAMEL_TRIBE]) {
      expect(
        nations.filter((t) => systems.nationKeepsSpecies(real, t.typeId, species)).map((t) => t.typeId),
      ).toEqual([SARACEN]);
    }
    const caravan = real.goods.find((g) => g.id === 'caravan');
    expect(caravan?.vehicleHouse).toBeDefined();
    expect(
      nations
        .filter((t) => t.permissions?.good?.includes(caravan?.typeId ?? -1) === true)
        .map((t) => t.typeId),
    ).toEqual([SARACEN]);
    // An ox draws the ox cart and a camel the caravan; nothing recruits a goat.
    const draught = real.vehicles.flatMap((v) =>
      v.draggingAnimalTribe === undefined ? [] : [[v.id, v.draggingAnimalTribe]],
    );
    expect(draught).toEqual([
      ['cart_no_ox', CATTLE_TRIBE],
      ['caravan_no_camel', CAMEL_TRIBE],
    ]);
  });

  it('leaves the animal farm breeding its four species and nothing else', async () => {
    const { real } = await loadContentUnderTest();
    const farm = real.buildings.find((b) => b.typeId === ANIMAL_FARM);
    expect(farm?.recipes.map((r) => r.outputs[0]?.goodType)).toEqual([
      SHEEP_GOOD,
      CATTLE_GOOD,
      GOATS_GOOD,
      CAMELS_GOOD,
    ]);
    // Its wool, leather and meat stay on the produces list: they arrive through the slaughter clip.
    expect(farm?.produces).toContain(MEAT_GOOD);
  });
});

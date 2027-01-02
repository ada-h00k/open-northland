import { describe, expect, it } from 'vitest';
import { armorLayout } from '../../src/settler-gfx/armor-bands.js';
import { venomGoodTypes, weaponLayout } from '../../src/settler-gfx/weapon-bands.js';

/** Head palette band ids start past the body's 16 bands. */
const HEAD_BAND_BASE = 16;
const TURBAN = HEAD_BAND_BASE + 6;
const SARACEN_TROUSERS = 7;
const SWORD_TURBAN = 9;

describe('soldier armor layouts', () => {
  it('retains garment and spear bands in numbered library variants', () => {
    expect(armorLayout('cr_hum_body_52_variant35', [])?.bands.map((band) => band.band)).toEqual([10, 5]);
    expect(weaponLayout('cr_hum_body_52_variant33')?.bands).toEqual([14]);
    expect(armorLayout('cr_hum_body_50_variant6', [])).toBeUndefined();
    expect(armorLayout('cr_hum_body_42_variant30', ['cr_hum_head_42_variant30'])?.team).toEqual([
      SARACEN_TROUSERS,
      TURBAN,
    ]);
    expect(armorLayout('cr_hum_body_52_variantinvalid', [])).toBeUndefined();
  });

  it('names venom bands per body library without changing the bands a spear material paints', () => {
    expect(weaponLayout('cr_hum_body_42_variant33')).toMatchObject({
      bands: [14],
      shaft: { band: 2, from: 14 },
      venomBands: [14, 15],
    });
    expect(weaponLayout('cr_hum_body_05')).toMatchObject({ bands: [], rampByJob: {}, venomBands: [14] });
    expect(weaponLayout('cr_hum_body_78_variant731')).toMatchObject({
      bands: [14],
      venomBands: [5],
      venomJobs: [32, 33],
    });
    expect(weaponLayout('cr_hum_body_60')).toBeUndefined();
  });

  it("finds the goods that poison on a hit by a row's own equip class, else by its slug", () => {
    const venom = venomGoodTypes([
      { typeId: 3, id: 'poison' },
      { typeId: 4, id: 'amulet_speed' },
      {
        typeId: 5,
        id: 'brew',
        equip: { category: 'misc', wears: true, poisonOnHit: { damagePct: 10, seconds: 5, healingPct: 50 } },
      },
    ]);
    expect([...venom]).toEqual([3, 5]);
  });

  it("adds the head's team bands to the body's", () => {
    expect(armorLayout('cr_hum_body_62', ['cr_hum_head_42', 'cr_hum_head_43'])?.team).toEqual([
      SARACEN_TROUSERS,
      SWORD_TURBAN,
      TURBAN,
    ]);
  });
});

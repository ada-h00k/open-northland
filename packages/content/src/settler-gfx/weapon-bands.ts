import type { WeaponLayout } from '@open-northland/render';
import { JOB_SOLDIER_SPEAR, JOB_SOLDIER_SPEAR_WOODEN } from '../catalog/jobs.js';
import { equipClassOf } from '../real-content.js';
import { paletteLibrary } from './library-layout.js';
import type { GoodRef } from './seq-anim.js';

/** The ramps the viking `vik_man_soldier_changejob_spear_*` recipes paint the spear with. */
const SPEAR_RAMPS: Readonly<Record<number, string>> = {
  [JOB_SOLDIER_SPEAR_WOODEN]: 'hair brown',
  [JOB_SOLDIER_SPEAR]: 'colors grey',
};

/** The weapon band the viking spear recipes paint, which most soldier bodies draw a spear's head in. */
const WEAPON_BAND = 14;
/** A spear's shaft, in the weapon's colours and out of the venom's reach. */
const SPEAR_SHAFT = { band: 2, from: WEAPON_BAND } as const;

/** The band beside {@link WEAPON_BAND}: the blade of the Saracen sabre, the Saracen bow and the Egyptian
 *  sword, the hilt of the Saracen long sword. Other soldier bodies draw a shield or a quiver in it. */
const SECOND_WEAPON_BAND = 15;

/** The Egyptian spear's head. The body draws its food and single pixels in it outside the spear clips. */
const EGYPTIAN_SPEAR_HEAD_BAND = 5;
const SPEAR_JOBS: readonly number[] = [JOB_SOLDIER_SPEAR_WOODEN, JOB_SOLDIER_SPEAR];

const NO_RAMPS: Readonly<Record<number, string>> = {};

/** A body whose spear takes a material ramp and whose weapons fill `venomBands` alone. */
const spear = (venomBands: readonly number[] = [WEAPON_BAND]): WeaponLayout => ({
  bands: [WEAPON_BAND],
  rampByJob: SPEAR_RAMPS,
  shaft: SPEAR_SHAFT,
  venomBands,
});

/**
 * Soldier body stem → the bands its weapons are drawn in. The viking body takes its spear colours from
 * its own job-change recipes. A venom band was checked on the body's indexed pages to hold weapons only,
 * across its sword, spear and bow clips; the hero bodies are absent, the viking hero's sword sharing its
 * band with the shield.
 */
const WEAPON_BY_BODY: Readonly<Record<string, WeaponLayout>> = {
  cr_hum_body_05: { bands: [], rampByJob: NO_RAMPS, shaft: SPEAR_SHAFT, venomBands: [WEAPON_BAND] },
  cr_hum_body_52: spear(),
  cr_hum_body_32: spear(),
  cr_hum_body_42: spear([WEAPON_BAND, SECOND_WEAPON_BAND]),
  // Egyptian spearman: the shaft in the weapon band and the head, grey already, in its own. The bow this
  // body also draws has no band of its own.
  cr_hum_body_78: {
    bands: [WEAPON_BAND],
    rampByJob: SPEAR_RAMPS,
    venomBands: [EGYPTIAN_SPEAR_HEAD_BAND],
    venomJobs: SPEAR_JOBS,
  },
  // Egyptian swordsman: the blade.
  cr_hum_body_79: { bands: [], rampByJob: NO_RAMPS, venomBands: [SECOND_WEAPON_BAND] },
};

/** The type ids among `goods` that poison on a hit, whose live carrier draws an envenomed weapon. */
export function venomGoodTypes(goods: readonly GoodRef[]): ReadonlySet<number> {
  const venom = new Set<number>();
  for (const good of goods) if (equipClassOf(good)?.poisonOnHit !== undefined) venom.add(good.typeId);
  return venom;
}

/** The weapon layout of a look drawn on `body`, if it has one. */
export function weaponLayout(body: string): WeaponLayout | undefined {
  return WEAPON_BY_BODY[paletteLibrary(body)];
}

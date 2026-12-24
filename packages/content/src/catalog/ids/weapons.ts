// Weapon typeIds ride the real viking `weapons.ini` ids.
export const WEAPON_FISTS = 1;
export const WEAPON_WOODEN_SPEAR = 4;
export const WEAPON_SPEAR = 5;
export const WEAPON_SWORD = 7;
export const WEAPON_BROADSWORD = 8;
export const WEAPON_SHORT_BOW = 16;
export const WEAPON_LONG_BOW = 17;
export const WEAPON_HUNTER_BOW = 19;
export const WEAPON_HOUSE_BOW = 20;
export const WEAPON_CATAPULT = 21;
/** Our data pack's row. */
export const WEAPON_CROSSBOW = 22;

/** The ammunition classes of `weapons.ini` `munitiontype`, and our own for the thrown goods and the
 *  crossbow's bolt. */
export const MUNITION_ARROW = 1;
export const MUNITION_JAVELIN = 4;
export const MUNITION_THROWING_AXE = 5;
export const MUNITION_BOLT = 6;

/** The running content's goods rows a weapon-good slug resolves against. */
export type WeaponGoodLookup = readonly { readonly typeId: number; readonly id: string }[];

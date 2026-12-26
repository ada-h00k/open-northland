import { DEFENCE_TRACK } from '@open-northland/data';
import type { Messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';

export type WeaponXpKey = keyof Messages['hud']['weaponXp'];

/** The fight and defence experience buckets, which have no content row, by experience type: the catalog key
 *  naming each. */
export const WEAPON_XP_KEY_BY_TYPE: ReadonlyMap<number, WeaponXpKey> = new Map<number, WeaponXpKey>([
  [systems.FIGHT_EXPERIENCE_TYPE.PERSONAL, 'fight'],
  [systems.FIGHT_EXPERIENCE_TYPE.CATAPULT, 'catapult'],
  [DEFENCE_TRACK, 'defence'],
]);

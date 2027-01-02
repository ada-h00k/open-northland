import type { EquipFire } from '@open-northland/data';

/** A fire that lights everything it strikes by `ignitePct`, small in all its amounts. */
export function fireOf(ignitePct: number): EquipFire {
  return {
    damage: 0,
    ignite: { bare: ignitePct, metal: ignitePct, structure: ignitePct },
    small: { burn: 40, seconds: 4 },
    big: { burn: 400, seconds: 4 },
    house: { small: { burn: 80, seconds: 4 }, big: { burn: 800, seconds: 4 } },
    vehicle: { small: { burn: 20, seconds: 4 }, big: { burn: 200, seconds: 4 } },
  };
}

/** The fire of shots that fly alight and set nothing on fire. */
export const COLD_FIRE = fireOf(0);

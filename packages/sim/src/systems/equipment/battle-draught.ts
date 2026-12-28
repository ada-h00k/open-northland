import type { EquipClass } from '@open-northland/data';

/** Whether `equip` is a battle draught, a bottle that acts only in a fight (a rage, an agility, burning
 *  shots or a poison): the assistant hands it to fighters alone, by the weapon they hold. */
export function isBattleDraught(equip: EquipClass | undefined): boolean {
  return (
    equip !== undefined &&
    (equip.rage !== undefined ||
      equip.agility !== undefined ||
      equip.burningShots === true ||
      equip.poisonOnHit !== undefined)
  );
}

/** Whether `equip` is a draught that does nothing for whoever is armed at range: a rage or an agility. */
export function isMeleeDraught(equip: EquipClass | undefined): boolean {
  return equip?.rage !== undefined || equip?.agility !== undefined;
}

import type { ContentSet, EquipClass } from '@open-northland/data';
import { contentIndex } from '../../core/content-index.js';
import { isRangedWeapon, WEAPON_MAIN_TYPE, weaponGoodsByStrength } from '../readviews/index.js';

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

const draughts = new WeakMap<ContentSet, readonly number[]>();

/** The content's battle draughts, ascending good type. The list is shared: read it, never edit it. */
export function battleDraughtGoods(content: ContentSet): readonly number[] {
  let goods = draughts.get(content);
  if (goods === undefined) {
    goods = content.goods
      .filter((good) => isBattleDraught(good.equip))
      .map((good) => good.typeId)
      .sort((a, b) => a - b);
    draughts.set(content, goods);
  }
  return goods;
}

/** The weapon classes in the order a default line lists them. Authored. */
const LINE_CLASSES = [WEAPON_MAIN_TYPE.SWORD, WEAPON_MAIN_TYPE.SPEAR, WEAPON_MAIN_TYPE.BOW] as const;

const lines = new WeakMap<ContentSet, Map<number, readonly number[]>>();
const NO_LINE: readonly number[] = [];

/**
 * The default weapon line of the battle draught `goodType`: every weapon good whose bearer may take it,
 * class by class and the strongest first; empty for any other good. A hand-to-hand draught
 * ({@link isMeleeDraught}) leaves out the weapons that shoot and burning shots keep only them, as each does
 * nothing for the others; a poison serves them all. The list is shared: read it, never edit it.
 */
export function draughtWeaponGoods(content: ContentSet, goodType: number): readonly number[] {
  let byGood = lines.get(content);
  if (byGood === undefined) {
    byGood = new Map();
    lines.set(content, byGood);
  }
  const held = byGood.get(goodType);
  if (held !== undefined) return held;
  const equip = contentIndex(content).goods.get(goodType)?.equip;
  let line = NO_LINE;
  if (isBattleDraught(equip)) {
    const shoots = new Set<number>();
    for (const weapon of content.weapons) {
      if (weapon.goodType !== undefined && isRangedWeapon(weapon)) shoots.add(weapon.goodType);
    }
    const melee = isMeleeDraught(equip);
    const ranged = equip?.burningShots === true;
    line = LINE_CLASSES.flatMap((mainType) => weaponGoodsByStrength(content, mainType)).filter((good) =>
      shoots.has(good) ? !melee : !ranged,
    );
  }
  byGood.set(goodType, line);
  return line;
}

import {
  CARRIED_EFFECTS,
  type ContentSet,
  carriedFieldsWhere,
  type EquipClass,
  type LineArms,
} from '@open-northland/data';
import { contentIndex } from '../../core/content-index.js';
import { isRangedWeapon, WEAPON_MAIN_TYPE, weaponGoodsByStrength } from '../readviews/index.js';

const LINED_FIELDS = carriedFieldsWhere(({ line }) => line !== undefined);

/** The fighters a weapon line of `equip` lists, or null for a good without one. */
export function lineArmsOf(equip: EquipClass | undefined): LineArms | null {
  const field = LINED_FIELDS.find((lined) => equip?.[lined] !== undefined);
  return field === undefined ? null : (CARRIED_EFFECTS[field].line ?? null);
}

/** Whether the assistant hands `equip` out by a weapon line, in the turn of the weapon its bearer holds: a
 *  battle draught, a thrown good or a good that hides who keeps still. */
export function hasWeaponLine(equip: EquipClass | undefined): boolean {
  return lineArmsOf(equip) !== null;
}

const linedGoods = new WeakMap<ContentSet, readonly number[]>();

/** The content's goods with a weapon line ({@link hasWeaponLine}), ascending good type. The list is shared:
 *  read it, never edit it. */
export function weaponLineGoods(content: ContentSet): readonly number[] {
  let goods = linedGoods.get(content);
  if (goods === undefined) {
    goods = content.goods
      .filter((good) => hasWeaponLine(good.equip))
      .map((good) => good.typeId)
      .sort((a, b) => a - b);
    linedGoods.set(content, goods);
  }
  return goods;
}

/** A good's weapon line before its player changes it. */
export interface DefaultWeaponLine {
  readonly order: readonly number[];
  /** The goods of `order` whose bearers take none, ascending good type. */
  readonly off: readonly number[];
}

/** The weapon classes in the order a default line lists them. Authored. */
const LINE_CLASSES = [WEAPON_MAIN_TYPE.SWORD, WEAPON_MAIN_TYPE.SPEAR, WEAPON_MAIN_TYPE.BOW] as const;
/** The same for a good that hides who keeps still: those who shoot from where they stand come first. Owner's
 *  ruling. */
const HIDING_LINE_CLASSES = [WEAPON_MAIN_TYPE.BOW, WEAPON_MAIN_TYPE.SWORD, WEAPON_MAIN_TYPE.SPEAR] as const;

const lines = new WeakMap<ContentSet, Map<number, DefaultWeaponLine>>();
const NO_LINE: DefaultWeaponLine = { order: [], off: [] };

/**
 * The default weapon line of `goodType`: the weapon goods of the fighters it works for ({@link lineArmsOf}),
 * class by class and the strongest first; empty for a good without a line. A thrown good lists them all with
 * those that shoot off, so a bowman takes one only once his player says so. Our rule. The line is shared:
 * read it, never edit it.
 */
export function defaultWeaponLine(content: ContentSet, goodType: number): DefaultWeaponLine {
  let byGood = lines.get(content);
  if (byGood === undefined) {
    byGood = new Map();
    lines.set(content, byGood);
  }
  let line = byGood.get(goodType);
  if (line === undefined) {
    line = buildLine(content, contentIndex(content).goods.get(goodType)?.equip);
    byGood.set(goodType, line);
  }
  return line;
}

function buildLine(content: ContentSet, equip: EquipClass | undefined): DefaultWeaponLine {
  const arms = lineArmsOf(equip);
  if (arms === null) return NO_LINE;
  const shoots = new Set<number>();
  for (const weapon of content.weapons) {
    if (weapon.goodType !== undefined && isRangedWeapon(weapon)) shoots.add(weapon.goodType);
  }
  const classes = equip?.hidesAfterSeconds === undefined ? LINE_CLASSES : HIDING_LINE_CLASSES;
  const order = classes
    .flatMap((mainType) => weaponGoodsByStrength(content, mainType))
    .filter((good) => arms === 'any' || shoots.has(good) === (arms === 'ranged'));
  const off =
    equip?.thrown === undefined ? [] : order.filter((good) => shoots.has(good)).sort((a, b) => a - b);
  return { order, off };
}

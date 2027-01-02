import type { ContentSet, EquipClass } from '@open-northland/data';
import { type EquipmentSlot, unitsAt } from '../../components/index.js';

/** The effects of a drink (a misc good that wears: mead, a potion, food, spices), as the keys of its
 *  `restorePct`, its drain relief, its meal bonus and the kind of healing it starts, or null for any other
 *  wearable. */
function drinkEffects(equip: EquipClass): ReadonlySet<string> | null {
  if (equip.category !== 'misc' || !equip.wears) return null;
  const effects = new Set(Object.keys(equip.restorePct ?? {}));
  if (equip.needDrainRelief !== undefined) effects.add('drainRelief');
  if (equip.mealBonusPct !== undefined) effects.add('mealBonus');
  if (equip.mend !== undefined) effects.add(equip.mend.kind);
  return effects.size === 0 ? null : effects;
}

/** Whether a bag place holds one of `goods`, loose or in a bundle. */
export function holdsAnyOf(slot: EquipmentSlot, goods: ReadonlySet<number> | null | undefined): boolean {
  return goods != null && unitsAt(slot).some((unit) => goods.has(unit.goodType));
}

/** The drink effects a good that holds hunger and fatigue still makes pointless. */
const BODY_NEED_EFFECTS: ReadonlySet<string> = new Set(['drainRelief', 'fatigue', 'hunger', 'mealBonus']);

/** The other goods that meet the want `equip`'s drink meets: a drink doing all it does (the small and big
 *  potion of one kind), and for mead, spices or a food or stamina draught the goods holding those bars still.
 *  Null when `equip` is no drink or nothing else meets its want. */
export function drinkEquivalents(
  content: ContentSet,
  goodType: number,
  equip: EquipClass,
): ReadonlySet<number> | null {
  const effects = drinkEffects(equip);
  if (effects === null) return null;
  const wanted = [...effects];
  const servesBodyOnly = wanted.every((key) => BODY_NEED_EFFECTS.has(key));
  const same = new Set<number>();
  for (const good of content.goods) {
    if (good.typeId === goodType || good.equip === undefined) continue;
    const other = drinkEffects(good.equip);
    const doesAll = other !== null && wanted.every((key) => other.has(key));
    if (doesAll || (servesBodyOnly && good.equip.holdsBodyNeeds === true)) same.add(good.typeId);
  }
  return same.size === 0 ? null : same;
}

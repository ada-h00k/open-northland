import type { CarriedField, ContentSet, EquipClass } from '@open-northland/data';
import { Equipment, type EquipmentSlot } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { ONE } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';

/** The content equip axis of the good in a live (non-spent) slot, or undefined. */
export function liveEquipOf(
  content: ContentSet,
  slot: EquipmentSlot | null | undefined,
): EquipClass | undefined {
  if (slot == null || slot.degreeOfUse >= ONE) return undefined;
  return contentIndex(content).goods.get(slot.goodType)?.equip;
}

/** A live good of a misc row, with what one of its equip effects says. */
export interface CarriedGood<K extends CarriedField> {
  readonly slot: number;
  readonly goodType: number;
  readonly value: NonNullable<EquipClass[K]>;
}

/** The good of `e`'s misc row that answers for `effect`: the first live one, or null when none has it. */
export function carriedGoodWith<K extends CarriedField>(
  world: World,
  content: ContentSet,
  e: Entity,
  effect: K,
): CarriedGood<K> | null {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined) return null;
  for (let slot = 0; slot < misc.length; slot++) {
    const held = misc[slot];
    const value = liveEquipOf(content, held)?.[effect];
    if (held != null && value != null) return { slot, goodType: held.goodType, value };
  }
  return null;
}

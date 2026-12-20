import { VIKING } from '@open-northland/content/catalog/buildings';
import { BYZANTINE, EGYPTIAN, FRANK, SARACEN } from '@open-northland/content/catalog/civilizations';
import { components, systems } from '@open-northland/sim';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { soldierTraitsOfTribe } from '../combat.js';
import { type Fact, type FactValue, PERCENT, seconds, twoDecimals, weaponRow, whole } from './reader.js';

const { ARMOR_MATERIAL } = systems;

/** The nation the others' weapons are measured against: its weapon rows carry no rule of its own. */
export const REFERENCE_NATION = FRANK;

/** How many percent `tribe`'s weapon `id` hits harder at `material` than the reference nation's. */
const raisePct =
  (tribe: number, id: string, material: number) =>
  (base: KnowledgeBase): FactValue => {
    const own = weaponRow(base, tribe, id)?.damage[String(material)];
    const reference = weaponRow(base, REFERENCE_NATION, id)?.damage[String(material)];
    if (own === undefined || reference === undefined || reference === 0) return undefined;
    return Math.round((own * PERCENT) / reference) - PERCENT;
  };

/** How many percent faster `tribe`'s weapon `id` swings than its clip. */
const swingRaisePct =
  (tribe: number, id: string) =>
  (base: KnowledgeBase): FactValue => {
    const row = base.content.weapons.find((w) => w.tribeType === tribe && w.id === id);
    return row === undefined ? undefined : (row.attackPacePct ?? components.FULL_PACE_PCT) - PERCENT;
  };

/** How many percent less a nation's soldier takes in `material`. */
const takenCutPct =
  (tribe: number, material: number) =>
  (base: KnowledgeBase): FactValue => {
    const taken = soldierTraitsOfTribe(base, tribe)?.damageTakenPct[String(material)];
    return taken === undefined ? undefined : PERCENT - taken;
  };

/** The numbers the articles name for what sets each nation's fighters apart. */
export const NATION_FACTS: Readonly<Record<string, Fact>> = {
  'nation.vikingFistPct': whole(raisePct(VIKING, 'fist', ARMOR_MATERIAL.NONE)),
  'nation.vikingShortSwordPacePct': whole(swingRaisePct(VIKING, 'short_sword')),
  'nation.frankTakenCutPct': whole(takenCutPct(FRANK, ARMOR_MATERIAL.NONE)),
  'nation.frankArrowBlockPct': whole((base) => soldierTraitsOfTribe(base, FRANK)?.arrowBlock?.chancePct),
  'nation.frankStepExtra': twoDecimals((base) => {
    const ticks = soldierTraitsOfTribe(base, FRANK)?.stepTicks;
    return ticks === undefined ? undefined : seconds(ticks);
  }),
  'nation.byzantineChainPct': whole(raisePct(BYZANTINE, 'long_sword', ARMOR_MATERIAL.CHAIN)),
  'nation.byzantinePlatePct': whole(raisePct(BYZANTINE, 'long_sword', ARMOR_MATERIAL.PLATE)),
  'nation.saracenShortBowPct': whole(raisePct(SARACEN, 'short_bow', ARMOR_MATERIAL.NONE)),
  'nation.saracenClothCutPct': whole(takenCutPct(SARACEN, ARMOR_MATERIAL.WOOL)),
  'nation.saracenWeightPct': whole((base) => soldierTraitsOfTribe(base, SARACEN)?.equipmentWeightPct),
  'nation.egyptSpearPacePct': whole(swingRaisePct(EGYPTIAN, 'iron_spear')),
};

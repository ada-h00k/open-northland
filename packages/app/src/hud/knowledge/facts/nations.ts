import { ATTACK_ATOMIC } from '@open-northland/content/catalog/atomics';
import { VIKING } from '@open-northland/content/catalog/buildings';
import { BYZANTINE, EGYPTIAN, FRANK, SARACEN } from '@open-northland/content/catalog/civilizations';
import {
  JOB_BUILDER,
  JOB_COLLECTOR,
  JOB_FISHER,
  JOB_SCOUT,
  JOB_SMITH,
  JOB_SOLDIER_SWORD,
  JOB_SOLDIER_UNARMED,
} from '@open-northland/content/catalog/jobs';
import { components, systems } from '@open-northland/sim';
import { coinDrillPointsOf } from '@open-northland/world/game/coin-drill';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { soldierTraitsOfTribe } from '../combat.js';
import { combatDrainPerMinutePct, workDrainPerMinutePct } from './life.js';
import {
  type Fact,
  type FactReader,
  type FactValue,
  goodTypeOf,
  oneDecimal,
  PERCENT,
  seconds,
  twoDecimals,
  weaponRow,
  whole,
} from './reader.js';
import { CARRY_STEP_EXTRA_SECONDS } from './work.js';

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
const FIGHTER_FACTS: Readonly<Record<string, Fact>> = {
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

/** Production bonuses are stored in tenths of a piece. */
const TENTHS = 10;

/** A nation's bonus fact reads undefined where the tribe carries no such trait, so its article block hides. */
const bonus = (value: number, neutral: number): FactValue => (value === neutral ? undefined : value);

/** Extra pieces per workshop cycle of `good`. */
const productionBonus =
  (tribe: number, good: string): FactReader =>
  (base) => {
    const goodType = goodTypeOf(base, good);
    if (goodType === undefined) return undefined;
    const tenths = bonus(systems.productionBonusTenthsOf(base.content, tribe, goodType), 0);
    return tenths === undefined ? undefined : tenths / TENTHS;
  };

/** How much faster `job` works on `good` (or on everything), in percent over the common pace. */
const paceGain =
  (tribe: number, job: number, good?: string): FactReader =>
  (base) => {
    const goodType = good === undefined ? undefined : goodTypeOf(base, good);
    if (good !== undefined && goodType === undefined) return undefined;
    const pct = bonus(systems.workPacePctOf(base.content, tribe, job, goodType), PERCENT);
    return pct === undefined ? undefined : pct - PERCENT;
  };

/** The seconds a step on common land saves `job` carrying `good` without the load's slowdown. */
const carrySaved =
  (tribe: number, job: number, good: string): FactReader =>
  (base) => {
    const goodType = goodTypeOf(base, good);
    return goodType !== undefined && systems.carriesFree(base.content, tribe, job, goodType)
      ? CARRY_STEP_EXTRA_SECONDS
      : undefined;
  };

const fightExperienceFactor =
  (tribe: number): FactReader =>
  (base) => {
    const pct = bonus(systems.fightExperiencePctOf(base.content, tribe), PERCENT);
    return pct === undefined ? undefined : pct / PERCENT;
  };

const childFoodExtra =
  (tribe: number): FactReader =>
  (base) =>
    bonus(systems.childFoodExtraOf(base.content, tribe), 0);

/** What a child costs the nation in the standard game: the common cost plus its extra, at most the cap. */
const childFood =
  (tribe: number): FactReader =>
  (base) => {
    const extra = childFoodExtra(tribe)(base);
    return extra === undefined
      ? undefined
      : Math.min(components.MAX_CHILD_FOOD_UNITS, components.CHILD_FOOD_UNITS + extra);
  };

/** The fight points a coin buys the nation's soldier, where its drill clip gives other than the common one. */
const coinPoints =
  (tribe: number): FactReader =>
  (base) => {
    const clip = systems.coinDrillClip(base.content, systems.playedIdentity(tribe, JOB_SOLDIER_UNARMED));
    const points = clip === undefined ? undefined : systems.coinDrillPointsOf(clip);
    return points === undefined ? undefined : bonus(points, coinDrillPointsOf(base.content));
  };

/** What a minute of sword fighting takes the nation, where its clip is lighter than the common one. */
const combatDrain =
  (tribe: number): FactReader =>
  (base) => {
    const own = workDrainPerMinutePct(base, ATTACK_ATOMIC, JOB_SOLDIER_SWORD, tribe);
    const common = combatDrainPerMinutePct(base);
    return own === undefined || common === undefined || own >= common ? undefined : own;
  };

/** The house of `id` placed by the nation may stand off grass: read as the house's type, never shown. */
const houseAnyGround =
  (tribe: number, id: string): FactReader =>
  (base) => {
    const house = base.content.buildings.find((row) => row.id === id)?.typeId;
    return house !== undefined && systems.houseOnAnyGround(base.content, tribe, house) ? house : undefined;
  };

/** The numbers of the nations' bonuses, each read for one nation. */
const BONUS_FACTS: Readonly<Record<string, Fact>> = {
  'nation.viking.fishPacePct': whole(paceGain(VIKING, JOB_FISHER)),
  'nation.viking.fishCarrySaved': twoDecimals(carrySaved(VIKING, JOB_FISHER, 'food_simple')),
  'nation.viking.woodPacePct': whole(paceGain(VIKING, JOB_COLLECTOR, 'wood')),
  'nation.viking.woodCarrySaved': twoDecimals(carrySaved(VIKING, JOB_COLLECTOR, 'wood')),
  'nation.viking.meadBonus': oneDecimal(productionBonus(VIKING, 'mead')),
  'nation.viking.fightXpFactor': oneDecimal(fightExperienceFactor(VIKING)),
  'nation.viking.combatPct': oneDecimal(combatDrain(VIKING)),
  'nation.frank.cadaverPct': whole((base) => {
    const pct = bonus(systems.huntCadaverPctOf(base.content, FRANK), PERCENT);
    return pct === undefined ? undefined : pct - PERCENT;
  }),
  'nation.frank.swordShortBonus': oneDecimal(productionBonus(FRANK, 'sword_short')),
  'nation.frank.swordLongBonus': oneDecimal(productionBonus(FRANK, 'sword_long')),
  'nation.frank.spearIronBonus': oneDecimal(productionBonus(FRANK, 'spear_iron')),
  'nation.frank.armorChainBonus': oneDecimal(productionBonus(FRANK, 'armor_chain')),
  'nation.frank.armorPlateBonus': oneDecimal(productionBonus(FRANK, 'armor_plate')),
  'nation.frank.workshopCurveFactor': oneDecimal((base) => {
    const pct = bonus(systems.experienceCurvePctOf(base.content, FRANK, JOB_SMITH), PERCENT);
    return pct === undefined ? undefined : pct / PERCENT;
  }),
  'nation.frank.childFoodExtra': whole(childFoodExtra(FRANK)),
  'nation.frank.childFood': whole(childFood(FRANK)),
  'nation.byzantine.coinBonus': oneDecimal(productionBonus(BYZANTINE, 'coin')),
  'nation.byzantine.toolIronBonus': oneDecimal(productionBonus(BYZANTINE, 'tool_iron')),
  'nation.byzantine.childFoodExtra': whole(childFoodExtra(BYZANTINE)),
  'nation.byzantine.childFood': whole(childFood(BYZANTINE)),
  'nation.byzantine.drillLimit': whole((base) => systems.soldierDrillLimitOf(base.content, BYZANTINE)),
  'nation.byzantine.coinPoints': whole(coinPoints(BYZANTINE)),
  'nation.byzantine.fightXpFactor': oneDecimal(fightExperienceFactor(BYZANTINE)),
  'nation.saracen.scoutSight': whole((base) => systems.jobSightNodesOf(base.content, SARACEN, JOB_SCOUT)),
  'nation.saracen.soldierWalkDrainPct': whole((base) =>
    bonus(systems.soldierWalkDrainPctOf(base.content, SARACEN), PERCENT),
  ),
  'nation.saracen.wellAnyGround': whole(houseAnyGround(SARACEN, 'work_well_00')),
  'nation.egypt.buildPacePct': whole(paceGain(EGYPTIAN, JOB_BUILDER)),
  'nation.egypt.stonePacePct': whole(paceGain(EGYPTIAN, JOB_COLLECTOR, 'stone')),
  'nation.egypt.ironPacePct': whole(paceGain(EGYPTIAN, JOB_COLLECTOR, 'iron')),
  'nation.egypt.goldPacePct': whole(paceGain(EGYPTIAN, JOB_COLLECTOR, 'gold')),
  'nation.egypt.stoneCarrySaved': twoDecimals(carrySaved(EGYPTIAN, JOB_COLLECTOR, 'stone')),
  'nation.egypt.crockeryBonus': oneDecimal(productionBonus(EGYPTIAN, 'crockery')),
  'nation.egypt.wellAnyGround': whole(houseAnyGround(EGYPTIAN, 'work_well_00')),
};

/** {@link FIGHTER_FACTS}, and {@link BONUS_FACTS} each optional: a tribe without the trait reads nothing. */
export const NATION_FACTS: Readonly<Record<string, Fact>> = {
  ...FIGHTER_FACTS,
  ...Object.fromEntries(
    Object.entries(BONUS_FACTS).map(([name, fact]) => [name, { ...fact, optional: true }]),
  ),
};

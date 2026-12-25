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
  whole,
} from './reader.js';
import { CARRY_STEP_EXTRA_SECONDS } from './work.js';

/** The numbers the articles name for what sets each nation's fighters apart. */
const FIGHTER_FACTS: Readonly<Record<string, Fact>> = {
  'nation.frankStepExtra': twoDecimals((base) => {
    const ticks = soldierTraitsOfTribe(base, FRANK)?.stepTicks;
    return ticks === undefined ? undefined : seconds(ticks);
  }),
  'nation.saracenWeightPct': whole((base) => soldierTraitsOfTribe(base, SARACEN)?.equipmentWeightPct),
};

/** A nation's bonus fact reads undefined where the tribe carries no such trait, so its article block hides. */
const bonus = (value: number, neutral: number): FactValue => (value === neutral ? undefined : value);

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
  'nation.viking.woodPacePct': whole(paceGain(VIKING, JOB_COLLECTOR, 'wood')),
  'nation.viking.woodCarrySaved': twoDecimals(carrySaved(VIKING, JOB_COLLECTOR, 'wood')),
  'nation.viking.fightXpFactor': oneDecimal(fightExperienceFactor(VIKING)),
  'nation.viking.combatPct': oneDecimal(combatDrain(VIKING)),
  'nation.frank.cadaverPct': whole((base) => {
    const pct = bonus(systems.huntCadaverPctOf(base.content, FRANK), PERCENT);
    return pct === undefined ? undefined : pct - PERCENT;
  }),
  'nation.frank.workshopMaxPct': whole((base) =>
    bonus(systems.experienceMaxPctOf(base.content, FRANK, JOB_SMITH), PERCENT),
  ),
  'nation.frank.workshopMaxBonusUnits': oneDecimal((base) => {
    const pct = bonus(systems.experienceMaxPctOf(base.content, FRANK, JOB_SMITH), PERCENT);
    return pct === undefined
      ? undefined
      : systems.experienceBonusTenths(pct) / systems.OUTPUT_TENTHS_PER_UNIT;
  }),
  'nation.frank.childFood': whole(childFood(FRANK)),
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
  'nation.egypt.wellAnyGround': whole(houseAnyGround(EGYPTIAN, 'work_well_00')),
};

/** {@link FIGHTER_FACTS}, and {@link BONUS_FACTS} each optional: a tribe without the trait reads nothing. */
export const NATION_FACTS: Readonly<Record<string, Fact>> = {
  ...FIGHTER_FACTS,
  ...Object.fromEntries(
    Object.entries(BONUS_FACTS).map(([name, fact]) => [name, { ...fact, optional: true }]),
  ),
};

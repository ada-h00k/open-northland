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
import type { TempleRitesRule } from '@open-northland/data';
import { type components, systems } from '@open-northland/sim';
import { coinDrillPointsOf } from '@open-northland/world/game/coin-drill';
import { PCT_PER_TENTH } from '../../rite-words.js';
import { soldierTraitsOfTribe, tribeRecord } from '../combat.js';
import { combatDrainPerMinutePct, workDrainPerMinutePct } from './life.js';
import {
  duration,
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

const DRAIN = systems.NEED_DRAIN_PCT_PER_MINUTE;
const { HUNGER, REST } = systems.ATOMIC_EVENT_CHANNEL;

/** What `tribe` adds to its soldier's step, in seconds, below zero where the step is shorter. */
const soldierStepSeconds =
  (tribe: number): FactReader =>
  (base) => {
    const ticks = soldierTraitsOfTribe(base, tribe)?.stepTicks;
    return ticks === undefined ? undefined : seconds(ticks);
  };

/** The numbers the articles name for what sets each nation's fighters apart. */
const FIGHTER_FACTS: Readonly<Record<string, Fact>> = {
  'nation.frankStepExtra': twoDecimals(soldierStepSeconds(FRANK)),
  'nation.saracenStepSaved': twoDecimals((base) => {
    const extra = soldierStepSeconds(SARACEN)(base);
    return extra === undefined ? undefined : -extra;
  }),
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

/** The fight points a coin buys the nation's soldier, where its drill clip gives other than the common one. */
const coinPoints =
  (tribe: number): FactReader =>
  (base) => {
    const clip = systems.coinDrillClip(base.content, systems.playedIdentity(tribe, JOB_SOLDIER_UNARMED));
    const points = clip === undefined ? undefined : systems.coinDrillPointsOf(clip);
    return points === undefined ? undefined : bonus(points, coinDrillPointsOf(base.content));
  };

/** The units of one good the nation's `job` takes on every trip, where its record lets it take two. */
const pairOnEveryTrip =
  (tribe: number, job: number): FactReader =>
  (base) =>
    systems.carriesPairs(base.content, tribe, job) ? systems.PAIR_UNITS : undefined;

/** The rites of the Byzantine priests, `read` off their record. */
const byzantineRites =
  (read: (rites: TempleRitesRule) => number): FactReader =>
  (base) => {
    const rites = tribeRecord(base, BYZANTINE)?.templeRites;
    return rites === undefined ? undefined : read(rites);
  };

/** The grace a rite costs the Byzantines when `people` live in the settlement. */
const riteCostAt = (rite: components.Rite, people: number): FactReader =>
  byzantineRites((rites) => systems.riteCost(rites[rite].graceAtTen, rites.graceMax, people));

/** What a minute of sword fighting takes the nation off the bar of `channel`, the time's `timePct` included,
 *  where its clip is lighter than the common one. */
const combatDrain =
  (tribe: number, channel: number, timePct: number): FactReader =>
  (base) => {
    const own = workDrainPerMinutePct(base, ATTACK_ATOMIC, JOB_SOLDIER_SWORD, tribe, channel);
    const common = combatDrainPerMinutePct(base, channel);
    return own === undefined || common === undefined || own >= common ? undefined : own + timePct;
  };

/** 1 where the nation's house of `id` may stand off grass. Only a block's `when` reads it, no text. */
const houseAnyGround =
  (tribe: number, id: string): FactReader =>
  (base) => {
    const house = base.content.buildings.find((row) => row.id === id)?.typeId;
    return house !== undefined && systems.houseOnAnyGround(base.content, tribe, house) ? 1 : undefined;
  };

/** The numbers of the nations' bonuses, each read for one nation. */
const BONUS_FACTS: Readonly<Record<string, Fact>> = {
  'nation.viking.fishPacePct': whole(paceGain(VIKING, JOB_FISHER)),
  'nation.viking.woodPacePct': whole(paceGain(VIKING, JOB_COLLECTOR, 'wood')),
  'nation.viking.woodCarrySaved': twoDecimals(carrySaved(VIKING, JOB_COLLECTOR, 'wood')),
  'nation.viking.fightXpFactor': oneDecimal(fightExperienceFactor(VIKING)),
  'nation.viking.combatPct': whole(combatDrain(VIKING, HUNGER, DRAIN.hunger)),
  'nation.viking.combatStaminaPct': whole(combatDrain(VIKING, REST, DRAIN.fatigue)),
  'nation.frank.cadaverPct': whole((base) => {
    const pct = bonus(systems.huntCadaverPctOf(base.content, FRANK), PERCENT);
    return pct === undefined ? undefined : pct - PERCENT;
  }),
  'nation.frank.slaughterLossPct': whole((base) => {
    const pct = bonus(systems.slaughterYieldPctOf(base.content, FRANK), PERCENT);
    return pct === undefined ? undefined : PERCENT - pct;
  }),
  'nation.frank.workshopMaxPct': whole((base) =>
    bonus(systems.experienceMaxPctOf(base.content, FRANK, JOB_SMITH), PERCENT),
  ),
  'nation.frank.workshopLessonPct': whole((base) => {
    const pct = bonus(systems.experienceMaxPctOf(base.content, FRANK, JOB_SMITH), PERCENT);
    return pct === undefined ? undefined : pct - PERCENT;
  }),
  'nation.frank.workshopMaxBonusUnits': oneDecimal((base) => {
    const pct = bonus(systems.experienceMaxPctOf(base.content, FRANK, JOB_SMITH), PERCENT);
    return pct === undefined
      ? undefined
      : systems.experienceBonusTenths(pct) / systems.OUTPUT_TENTHS_PER_UNIT;
  }),
  'nation.byzantine.drillLimit': whole((base) => systems.soldierDrillLimitOf(base.content, BYZANTINE)),
  'nation.byzantine.coinPoints': whole(coinPoints(BYZANTINE)),
  'nation.byzantine.fightXpFactor': oneDecimal(fightExperienceFactor(BYZANTINE)),
  'nation.byzantine.careTime': duration(byzantineRites((rites) => rites.divineCare.seconds)),
  'nation.byzantine.carePct': whole(byzantineRites((rites) => rites.divineCare.leftPct)),
  'nation.byzantine.ageTime': duration(byzantineRites((rites) => rites.goldenAge.seconds)),
  'nation.byzantine.agePct': whole(byzantineRites((rites) => rites.goldenAge.bonusTenths * PCT_PER_TENTH)),
  'nation.byzantine.graceCoin': whole(byzantineRites((rites) => rites.gracePerUnit)),
  'nation.byzantine.graceCoinFull': whole(byzantineRites((rites) => systems.graceOfUnitAt(rites, PERCENT))),
  'nation.byzantine.graceMax': whole(byzantineRites((rites) => rites.graceMax)),
  'nation.byzantine.careCost20': whole(riteCostAt('divineCare', 20)),
  'nation.byzantine.careCost100': whole(riteCostAt('divineCare', 100)),
  'nation.byzantine.careCost300': whole(riteCostAt('divineCare', 300)),
  'nation.byzantine.ageCost20': whole(riteCostAt('goldenAge', 20)),
  'nation.byzantine.ageCost100': whole(riteCostAt('goldenAge', 100)),
  'nation.byzantine.ageCost300': whole(riteCostAt('goldenAge', 300)),
  'nation.byzantine.riteStep': whole(byzantineRites(() => systems.RITE_PEOPLE_STEP)),
  'nation.saracen.scoutSight': whole((base) => systems.jobSightNodesOf(base.content, SARACEN, JOB_SCOUT)),
  'nation.saracen.scoutSightFull': whole((base) => {
    const sight = systems.jobSightNodesOf(base.content, SARACEN, JOB_SCOUT);
    return sight === undefined ? undefined : sight + systems.SCOUT_SIGHT_AT_FULL_NODES;
  }),
  'nation.saracen.wellAnyGround': whole(houseAnyGround(SARACEN, 'work_well_00')),
  'nation.egypt.buildPacePct': whole(paceGain(EGYPTIAN, JOB_BUILDER)),
  'nation.egypt.builderPair': whole(pairOnEveryTrip(EGYPTIAN, JOB_BUILDER)),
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

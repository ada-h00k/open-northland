import { ATTACK_ATOMIC } from '@open-northland/content/catalog/atomics';
import { VIKING } from '@open-northland/content/catalog/buildings';
import { CIVILIZATIONS } from '@open-northland/content/catalog/civilizations';
import {
  JOB_BAKER,
  JOB_CIVILIST,
  JOB_PRIEST,
  JOB_SOLDIER_SWORD,
  JOB_SOLDIER_UNARMED,
  JOB_WOMAN,
} from '@open-northland/content/catalog/jobs';
import type { LodgingWear } from '@open-northland/data';
import { components, systems, TICKS_PER_MINUTE, TICKS_PER_SECOND } from '@open-northland/sim';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { CRITICAL_CHANCE_PCT, HUMAN_HITPOINTS, STRENGTH_PCT } from '../combat.js';
import {
  clipNeedPct,
  clipOf,
  clipSeconds,
  duration,
  equipOf,
  type Fact,
  type FactReader,
  type FactValue,
  minutes,
  needPct,
  oneDecimal,
  PERCENT,
  postsOf,
  seconds,
  stockOf,
  twoDecimals,
  whole,
} from './reader.js';

const PER_MILLE = 1000;

const DRAIN = systems.NEED_DRAIN_PCT_PER_MINUTE;
const TENTHS = 10;

const { HUNGER, REST } = systems.ATOMIC_EVENT_CHANNEL;

/** Percent of Energy, or of the bar `channel` names, a minute of `tribe`'s `jobType` clip for `atomicId`
 *  takes on top of the time: its events over its length. */
export function workDrainPerMinutePct(
  base: KnowledgeBase,
  atomicId: number | undefined,
  jobType: number,
  tribe?: number,
  channel: number = HUNGER,
): FactValue {
  const clip = atomicId === undefined ? undefined : clipOf(base, atomicId, jobType, tribe);
  if (clip === undefined || clip.length <= 0) return undefined;
  // A drain only: a clip without food events reads 0, never -0.
  const units = Math.max(0, -systems.atomicEventChannelDelta(base.content, clip.name, channel));
  return (needPct(units) * TICKS_PER_MINUTE) / clip.length;
}

/** What a minute of sword fighting takes, at the rate of the nations whose clips set it; a nation with a
 *  lighter clip is the article's exception. */
export function combatDrainPerMinutePct(base: KnowledgeBase, channel: number = HUNGER): FactValue {
  const rates = CIVILIZATIONS.flatMap(
    (tribe) => workDrainPerMinutePct(base, ATTACK_ATOMIC, JOB_SOLDIER_SWORD, tribe, channel) ?? [],
  );
  return rates.length === 0 ? undefined : Math.max(...rates);
}

/** What a minute at work takes of `channel`, the time's `timePct` included. Every trade's clip drains at
 *  one rate, so the baker's stands for all. */
const workPct =
  (channel: number, timePct: number): FactReader =>
  (base) => {
    const bread = base.content.goods.find((row) => row.id === 'bread')?.atomics.produce;
    const own = workDrainPerMinutePct(base, bread, JOB_BAKER, undefined, channel);
    return own === undefined ? undefined : own + timePct;
  };

/** What a minute of fighting takes of `channel`, the time's `timePct` included. */
const combatPct =
  (channel: number, timePct: number): FactReader =>
  (base) => {
    const own = combatDrainPerMinutePct(base, channel);
    return own === undefined ? undefined : own + timePct;
  };

const homeWare = (base: KnowledgeBase, good: string) => base.goodById.get(good)?.homeQuality ?? undefined;

const sleepPct = (base: KnowledgeBase, jobType: number): FactValue =>
  clipNeedPct(base, systems.SLEEP_ATOMIC_ID, jobType, systems.ATOMIC_EVENT_CHANNEL.REST);

const scaled =
  (read: FactReader, factor: number) =>
  (base: KnowledgeBase): FactValue => {
    const value = read(base);
    return value === undefined ? undefined : value * factor;
  };

const manSleepPct: FactReader = (base) => sleepPct(base, JOB_CIVILIST);

const womanSleepPct: FactReader = (base) => sleepPct(base, JOB_WOMAN);

/** The `source` activities of an extra family that wear out one delivered piece of furniture. */
function furnitureCovers(base: KnowledgeBase, source: keyof LodgingWear): FactValue {
  const ware = homeWare(base, 'furniture');
  return ware?.effect === 'lodging' ? Math.ceil(ware.deliveryValue / ware.wear[source]) : undefined;
}

const pctFactor = (pct: FactValue): FactValue => (pct === undefined ? undefined : pct / PERCENT);

const rageOf = (base: KnowledgeBase) => equipOf(base, 'potion_berserker')?.rage;
const agilityPotionOf = (base: KnowledgeBase) => equipOf(base, 'potion_agility');
/** What a pace or damage percent adds to, or takes off, the whole. */
const gainPct = (pct: FactValue): FactValue => (pct === undefined ? undefined : pct - PERCENT);
const fireOf = (base: KnowledgeBase) => equipOf(base, 'amulet_fire')?.fireOnHit;
const jarFireOf = (base: KnowledgeBase) => equipOf(base, 'greek_fire')?.burningShots;
const stoneFireOf = (base: KnowledgeBase) =>
  base.content.vehicles.find((row) => row.burningShots !== undefined)?.burningShots;
const lossPct = (pct: FactValue): FactValue => (pct === undefined ? undefined : PERCENT - pct);

/** The hitpoints one use of a healing good gives back. */
const mendedBy =
  (id: string): FactReader =>
  (base) => {
    const mend = equipOf(base, id)?.mend;
    return mend === undefined ? undefined : systems.mendedHitpoints(mend, HUMAN_HITPOINTS);
  };

/** The health under which a healing good is used. */
const mendedBelow =
  (id: string): FactReader =>
  (base) => {
    const pct = equipOf(base, id)?.mend?.belowPct;
    return pct === undefined ? undefined : (HUMAN_HITPOINTS * pct) / PERCENT;
  };

const regenTicks = HUMAN_HITPOINTS / systems.REGENERATION_HITPOINTS_PER_TICK;

const starveTicks = HUMAN_HITPOINTS / systems.STARVATION_HITPOINTS_PER_TICK;

/** A home ware's `field` in delivered units. */
function wareRatio(base: KnowledgeBase, good: string, field: 'capacity' | 'fetchBelow'): FactValue {
  const ware = homeWare(base, good);
  return ware === undefined || ware.effect === 'lodging' ? undefined : ware[field] / ware.deliveryValue;
}

/** One delivered unit of oil's burn, a use a second. */
function oilBurnSeconds(base: KnowledgeBase): FactValue {
  const ware = homeWare(base, 'holy_oil');
  return ware === undefined || ware.effect === 'lodging' ? undefined : ware.deliveryValue / ware.useCost;
}

export const NEED_FACTS: Readonly<Record<string, Fact>> = {
  'need.drivePct': whole(needPct(systems.NEED_DRIVE_UNITS)),
  'need.passingChatPct': whole(needPct(systems.CHAT_PASSING_UNITS)),
  'need.criticalPct': whole(needPct(systems.NEED_CRITICAL_UNITS)),
  'need.satedPct': whole(needPct(systems.NEED_SATED_UNITS)),
  'need.overfillPct': whole(needPct(systems.NEED_RESERVE_UNITS + systems.NEED_OVERFILL_UNITS)),
  'need.startMinPct': whole(needPct(systems.NEED_RESERVE_UNITS - systems.NEED_INIT_SPREAD_UNITS)),
  'need.energyMinutePct': whole(DRAIN.hunger),
  'need.staminaMinutePct': whole(DRAIN.fatigue),
  'walk.energyPct': whole(DRAIN.hunger + systems.WALK_DRAIN_TENTHS_PER_MINUTE / TENTHS),
  'need.companyMinutePct': whole(DRAIN.enjoyment),
  'work.energyPct': whole(workPct(HUNGER, DRAIN.hunger)),
  'work.staminaPct': whole(workPct(REST, DRAIN.fatigue)),
  'combat.energyPct': whole(combatPct(HUNGER, DRAIN.hunger)),
  'combat.staminaPct': whole(combatPct(REST, DRAIN.fatigue)),
  'need.companyDrinkPct': whole(needPct(systems.COMPANY_DRINK_UNITS)),
  ...Object.fromEntries(
    Object.entries(systems.BAREFOOT_DRAIN_TENTHS_PER_MINUTE).flatMap(([ground, { empty, laden }]) => [
      [`barefoot.${ground}Pct`, oneDecimal(empty / TENTHS)],
      [`barefoot.${ground}LadenPct`, oneDecimal(laden / TENTHS)],
    ]),
  ),
  'fatigue.tiredAttackPct': whole(components.TIRED_ATTACK_DRAG_PCT),
  'fatigue.spentAttackPct': whole(components.SPENT_ATTACK_DRAG_PCT),
  'fatigue.tiredAimPct': whole(systems.TIRED_AIM_MALUS_PCT),
  'fatigue.spentAimPct': whole(systems.SPENT_AIM_MALUS_PCT),
  'sleep.manSeconds': oneDecimal((base) => clipSeconds(base, systems.SLEEP_ATOMIC_ID, JOB_CIVILIST)),
  'sleep.womanSeconds': oneDecimal((base) => clipSeconds(base, systems.SLEEP_ATOMIC_ID, JOB_WOMAN)),
  'sleep.soldierSeconds': oneDecimal((base) =>
    clipSeconds(base, systems.SLEEP_ATOMIC_ID, JOB_SOLDIER_UNARMED),
  ),
  'sleep.manAwayPct': whole(scaled(manSleepPct, 1 / systems.AWAY_REST_DIVISOR)),
  'sleep.manHomePct': whole(manSleepPct),
  'sleep.womanAwayPct': whole(scaled(womanSleepPct, 1 / systems.AWAY_REST_DIVISOR)),
  'sleep.womanHomePct': whole(womanSleepPct),
  'sleep.soldierPct': whole((base) => sleepPct(base, JOB_SOLDIER_UNARMED)),
  'pray.seconds': oneDecimal((base) => clipSeconds(base, systems.PRAY_ATOMIC_ID, JOB_CIVILIST)),
  'pray.pct': whole((base) =>
    clipNeedPct(base, systems.PRAY_ATOMIC_ID, JOB_CIVILIST, systems.ATOMIC_EVENT_CHANNEL.PIETY),
  ),
  'talk.shortSeconds': oneDecimal((base) => clipSeconds(base, components.TALK_ATOMIC_ID, JOB_WOMAN)),
  'talk.longSeconds': oneDecimal((base) => clipSeconds(base, components.TALK_ATOMIC_ID, JOB_CIVILIST)),
  'talk.pct': whole((base) =>
    clipNeedPct(base, components.TALK_ATOMIC_ID, JOB_CIVILIST, systems.ATOMIC_EVENT_CHANNEL.LEISURE),
  ),
  'meal.seconds': oneDecimal((base) => clipSeconds(base, systems.EAT_ATOMIC_ID, JOB_CIVILIST)),
  'meal.plainPct': whole((base) => base.goodById.get('bread')?.meal?.hungerPct),
  'meal.plainHomePct': whole((base) => base.goodById.get('bread')?.meal?.homeHungerPct),
  'meal.candyPct': whole((base) => base.goodById.get('candy')?.meal?.hungerPct),
  'meal.candyHomePct': whole((base) => base.goodById.get('candy')?.meal?.homeHungerPct),
  'meal.candyCompanyPct': whole((base) => base.goodById.get('candy')?.meal?.leisurePct),
  'alert.standTo': whole(systems.STAND_TO_RADIUS_NODES),
  'alert.restClearance': whole(systems.REST_CLEARANCE_NODES),
};

export const HEALTH_FACTS: Readonly<Record<string, Fact>> = {
  'health.human': whole(HUMAN_HITPOINTS),
  'health.regenPerSecond': whole(systems.REGENERATION_HITPOINTS_PER_TICK * TICKS_PER_SECOND),
  'health.regenMinutes': whole(minutes(regenTicks)),
  'health.regenTime': duration(seconds(regenTicks)),
  'health.starvePerSecond': whole(systems.STARVATION_HITPOINTS_PER_TICK * TICKS_PER_SECOND),
  'health.starveTime': duration(seconds(starveTicks)),
  'health.nearDeath': whole((HUMAN_HITPOINTS * systems.NEAR_DEATH_PER_MILLE) / PER_MILLE),
  'blessing.range': whole(systems.BLESSING_SEARCH_RANGE),
  'blessing.radius': whole(systems.BLESSING_RADIUS),
  'blessing.radiusFull': whole(systems.BLESSING_RADIUS_AT_FULL),
  'blessing.health': whole(systems.BLESSING_HITPOINTS),
  'blessing.healthFull': whole(systems.BLESSING_HITPOINTS_AT_FULL),
  'blessing.healTime': duration(HUMAN_HITPOINTS / systems.BLESSING_HITPOINTS),
  'blessing.pietyPct': oneDecimal(needPct(systems.BLESSING_PIETY_UNITS)),
  'blessing.ceiling': whole(systems.blessedHitpointCeiling(HUMAN_HITPOINTS)),
  'blessing.oilHealth': whole(systems.OIL_HITPOINTS),
  'blessing.oilUnits': whole((base) => stockOf(base, 'work_temple', 'holy_oil')),
  'blessing.army': whole((base) => {
    const units = stockOf(base, 'work_temple', 'holy_oil');
    const surplus = systems.blessedHitpointCeiling(HUMAN_HITPOINTS) - HUMAN_HITPOINTS;
    return typeof units === 'number' ? (units * systems.OIL_HITPOINTS) / surplus : undefined;
  }),
  'blessing.priests': whole((base) => postsOf(base, 'work_temple', JOB_PRIEST)),
  'draught.healBelow': whole(mendedBelow('potion_heal_big')),
  'draught.healSip': whole(mendedBy('potion_heal_big')),
  'draught.healSeconds': whole((base) => equipOf(base, 'potion_heal_big')?.mend?.seconds),
  'draught.healPerSecond': whole((base) => {
    const sip = mendedBy('potion_heal_big')(base);
    const seconds = equipOf(base, 'potion_heal_big')?.mend?.seconds;
    return sip === undefined || seconds === undefined ? undefined : sip / seconds;
  }),
  'draught.healUses': whole((base) => equipOf(base, 'potion_heal_big')?.uses),
  'draught.healSmallUses': whole((base) => equipOf(base, 'potion_heal_small')?.uses),
  'draught.foodPotionUses': whole((base) => equipOf(base, 'potion_food_small')?.uses),
  'draught.foodPotionBigUses': whole((base) => equipOf(base, 'potion_food_big')?.uses),
  'draught.staminaPotionUses': whole((base) => equipOf(base, 'potion_stamina_small')?.uses),
  'draught.staminaPotionBigUses': whole((base) => equipOf(base, 'potion_stamina_big')?.uses),
  'draught.meadUses': whole((base) => equipOf(base, 'mead')?.uses),
  'draught.meadReliefPct': whole((base) => equipOf(base, 'mead')?.needDrainRelief?.pct),
  'draught.meadReliefTime': duration((base) => {
    const ticks = equipOf(base, 'mead')?.needDrainRelief?.ticks;
    return ticks === undefined ? undefined : seconds(ticks);
  }),
  'draught.meadDrinkPct': whole(needPct(systems.DRAIN_RELIEF_DRINK_UNITS)),
  // Plain food has no page of its own, so its class is read off the content.
  'draught.foodPct': whole(
    (base) => base.content.goods.find((good) => good.id === 'food_simple')?.equip?.restorePct?.hunger,
  ),
  'draught.provisionsMeals': whole(
    (base) => equipOf(base, 'provisions')?.bundle?.holds.find(({ good }) => good === 'food_simple')?.units,
  ),
  'draught.cakeWalk': whole(() => systems.CANDY_INSTEAD_OF_BAG_NODES),
  'draught.foodPotionPct': whole((base) => equipOf(base, 'potion_food_small')?.restorePct?.hunger),
  'draught.staminaPotionPct': whole((base) => equipOf(base, 'potion_stamina_small')?.restorePct?.fatigue),
  'fire.small': whole((base) => fireOf(base)?.small.burn),
  'fire.big': whole((base) => fireOf(base)?.big.burn),
  'fire.smallSeconds': whole((base) => fireOf(base)?.small.seconds),
  'fire.bigSeconds': whole((base) => fireOf(base)?.big.seconds),
  'fire.doublesPct': whole(PERCENT / systems.IGNITE_GAIN_PCT),
  'fire.amuletBare': whole((base) => fireOf(base)?.ignite.bare),
  'fire.amuletMetal': whole((base) => fireOf(base)?.ignite.metal),
  'fire.amuletStructure': whole((base) => fireOf(base)?.ignite.structure),
  'fire.jarBare': whole((base) => jarFireOf(base)?.ignite.bare),
  'fire.jarMetal': whole((base) => jarFireOf(base)?.ignite.metal),
  'fire.jarStructure': whole((base) => jarFireOf(base)?.ignite.structure),
  'fire.stoneBare': whole((base) => stoneFireOf(base)?.ignite.bare),
  'fire.stoneMetal': whole((base) => stoneFireOf(base)?.ignite.metal),
  'fire.stoneStructure': whole((base) => stoneFireOf(base)?.ignite.structure),
  'fire.houseSmall': whole((base) => fireOf(base)?.house.small.burn),
  'fire.houseBig': whole((base) => fireOf(base)?.house.big.burn),
  'fire.houseSmallSeconds': whole((base) => fireOf(base)?.house.small.seconds),
  'fire.houseBigSeconds': whole((base) => fireOf(base)?.house.big.seconds),
  'fire.vehicleSmall': whole((base) => fireOf(base)?.vehicle.small.burn),
  'fire.vehicleBig': whole((base) => fireOf(base)?.vehicle.big.burn),
  'fire.vehicleSmallSeconds': whole((base) => fireOf(base)?.vehicle.small.seconds),
  'fire.vehicleBigSeconds': whole((base) => fireOf(base)?.vehicle.big.seconds),
  'poison.uses': whole((base) => equipOf(base, 'poison')?.uses),
  'poison.pct': whole((base) => equipOf(base, 'poison')?.poisonOnHit?.damagePct),
  'poison.seconds': whole((base) => equipOf(base, 'poison')?.poisonOnHit?.seconds),
  'poison.healingLostPct': whole((base) => lossPct(equipOf(base, 'poison')?.poisonOnHit?.healingPct)),
  'draught.beerUses': whole((base) => equipOf(base, 'beer')?.uses),
  'draught.beerHold': duration((base) => equipOf(base, 'beer')?.companyHoldSeconds),
  'balm.uses': whole((base) => equipOf(base, 'balm_heal')?.uses),
  'balm.seconds': whole((base) => equipOf(base, 'balm_heal')?.mend?.seconds),
  'balm.perSecond': whole((base) => {
    const mend = equipOf(base, 'balm_heal')?.mend;
    return mend?.kind === 'balm' ? mend.hitpointsPerSecond : undefined;
  }),
  'gear.keptPct': whole(systems.KEPT_USES_PCT),
  'balm.below': whole(mendedBelow('balm_heal')),
  'spice.uses': whole((base) => equipOf(base, 'spice')?.uses),
  'spice.energyPct': whole((base) => equipOf(base, 'spice')?.mealBonusPct?.hunger),
  'spice.staminaPct': whole((base) => equipOf(base, 'spice')?.mealBonusPct?.fatigue),
  'amulet.needPct': whole((base) => equipOf(base, 'amulet_food')?.restorePct?.hunger),
  'amulet.strengthFactor': oneDecimal(STRENGTH_PCT / PERCENT),
  'amulet.critChancePct': whole(CRITICAL_CHANCE_PCT),
  'amulet.critFactor': oneDecimal((base) =>
    pctFactor(equipOf(base, 'amulet_crithit')?.criticalHit?.damagePct),
  ),
  'amulet.stunBasePct': whole(systems.CRITICAL_STUN_BASE_PCT),
  'amulet.stunSeconds': whole(seconds(systems.CRITICAL_STUN_TICKS)),
  'amulet.comboFactor': twoDecimals((base) => {
    const critical = pctFactor(equipOf(base, 'amulet_crithit')?.criticalHit?.damagePct);
    return critical === undefined ? undefined : (critical * STRENGTH_PCT) / PERCENT;
  }),
  'amulet.defenseFactor': oneDecimal((base) => pctFactor(equipOf(base, 'amulet_defense')?.damageTakenPct)),
  'thunder.holdSeconds': whole((base) => equipOf(base, 'amulet_thunder')?.shockOnHit?.bolt.holdSeconds),
  'amulet.slots': whole(components.MISC_EQUIP_SLOTS),
  'cloak.seconds': whole((base) => equipOf(base, 'desert_cloak')?.hidesAfterSeconds),
  'cloak.ambushFactor': oneDecimal((base) => pctFactor(equipOf(base, 'desert_cloak')?.ambush?.damagePct)),
  'cloak.ambushSeconds': whole((base) => equipOf(base, 'desert_cloak')?.ambush?.meleeSeconds),
  'cloak.rushPct': whole((base) => gainPct(equipOf(base, 'desert_cloak')?.ambush?.rushPacePct)),
  'cloak.springs': whole((base) => equipOf(base, 'desert_cloak')?.ambush?.springsWithin),
  'brew.uses': whole((base) => equipOf(base, 'potion_berserker')?.uses),
  'brew.rageSeconds': whole((base) => rageOf(base)?.seconds),
  'brew.attackPct': whole((base) => gainPct(rageOf(base)?.attackPacePct)),
  'brew.walkPct': whole((base) => gainPct(rageOf(base)?.walkPacePct)),
  'brew.takenPct': whole((base) => lossPct(rageOf(base)?.damageTakenPct)),
  'brew.spentSeconds': whole((base) => rageOf(base)?.spentSeconds),
  'brew.spentAttackPct': whole((base) => lossPct(rageOf(base)?.spentAttackPacePct)),
  'brew.spentWalkPct': whole((base) => lossPct(rageOf(base)?.spentWalkPacePct)),
  'brew.renewSeconds': whole(systems.RAGE_RENEWAL_SECONDS),
  'agility.uses': whole((base) => agilityPotionOf(base)?.uses),
  'agility.seconds': whole((base) => agilityPotionOf(base)?.agility?.seconds),
  'agility.dodgePct': whole((base) => agilityPotionOf(base)?.agility?.dodgeChancePct),
  'agility.hasteSeconds': whole((base) => agilityPotionOf(base)?.agility?.hasteSeconds),
  'agility.walkPct': whole((base) => gainPct(agilityPotionOf(base)?.agility?.walkPacePct)),
  'greekFire.uses': whole((base) => equipOf(base, 'greek_fire')?.uses),
  'greekFire.bodyPct': whole(components.BURNING_ARROW_VS_BODY_PCT - PERCENT),
  'greekFire.structurePct': whole(components.BURNING_ARROW_VS_STRUCTURE_PCT - PERCENT),
};

/** What a child costs at each settlement size, `tier1` the smallest; the largest has no upper end. */
const CHILD_FOOD_FACTS: Readonly<Record<string, Fact>> = Object.fromEntries(
  systems.CHILD_FOOD_TIERS.flatMap(({ people, food }, i): [string, Fact][] => {
    const next = systems.CHILD_FOOD_TIERS[i + 1];
    const tier = `childFood.tier${i + 1}`;
    return [
      [`${tier}.from`, whole(people)],
      ...(next === undefined ? [] : [[`${tier}.to`, whole(next.people - 1)] satisfies [string, Fact]]),
      [`${tier}.food`, whole(food)],
      [`${tier}.withCrockery`, whole(food - systems.CROCKERY_CHILD_FOOD_SAVING)],
    ];
  }),
);

export const LIFE_FACTS: Readonly<Record<string, Fact>> = {
  'age.yearSeconds': oneDecimal(seconds(systems.ADULT_AGE_TICKS) / systems.ADULT_AGE_YEARS),
  'age.childYears': oneDecimal((systems.CHILD_AGE_TICKS * systems.ADULT_AGE_YEARS) / systems.ADULT_AGE_TICKS),
  'age.adultYears': whole(systems.ADULT_AGE_YEARS),
  'age.childTime': duration(seconds(systems.CHILD_AGE_TICKS)),
  'age.adultTime': duration(seconds(systems.ADULT_AGE_TICKS)),
  ...CHILD_FOOD_FACTS,
  // Every nation's couple takes as long, so the Vikings' clip stands for all.
  'family.coupleTime': duration((base) => seconds(systems.makeLoveDuration(base.content, VIKING))),
  'family.coupleCompanyPct': whole((base) =>
    needPct(systems.makeLoveCompanyUnits(base.content, VIKING, false)),
  ),
  'childFood.crockerySaving': whole(systems.CROCKERY_CHILD_FOOD_SAVING),
  'home.factor': whole(systems.AT_HOME_FACTOR),
  'home.larder': whole((base) => stockOf(base, 'home_level_00', 'food_simple')),
  'home.candyLarder': whole((base) => stockOf(base, 'home_level_00', 'food_extra')),
  'home.wareUnits': whole((base) => wareRatio(base, 'crockery', 'capacity')),
  'home.crockeryUses': whole((base) => {
    const ware = homeWare(base, 'crockery');
    return ware === undefined || ware.effect === 'lodging' ? undefined : ware.deliveryValue / ware.useCost;
  }),
  'home.furnitureChildren': whole((base) => furnitureCovers(base, 'child')),
  'home.furnitureSleeps': whole((base) => furnitureCovers(base, 'sleep')),
  'home.furnitureMeals': whole((base) => furnitureCovers(base, 'meal')),
  'home.crockeryFetchBelow': whole((base) => wareRatio(base, 'crockery', 'fetchBelow')),
  'home.oilFetchBelow': whole((base) => wareRatio(base, 'holy_oil', 'fetchBelow')),
  'oil.burnTime': duration(oilBurnSeconds),
  'oil.fullBurnTime': duration((base) => {
    const burn = oilBurnSeconds(base);
    const units = wareRatio(base, 'holy_oil', 'capacity');
    return burn === undefined || units === undefined ? undefined : burn * units;
  }),
  'assistant.counterMax': whole(components.ASSISTANT_COUNTER_MAX),
  'assistant.experienceLimit': whole(components.DEFAULT_ASSISTANT_EXPERIENCE_LIMIT),
  'assistant.flagMin': whole(systems.FOLLOW_FLAG_BAND.min),
  'assistant.flagMax': whole(systems.FOLLOW_FLAG_BAND.max),
};

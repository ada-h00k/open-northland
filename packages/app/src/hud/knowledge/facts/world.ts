import { VIKING } from '@open-northland/content/catalog/buildings';
import { FRANK } from '@open-northland/content/catalog/civilizations';
import { JOB_ARMORER, JOB_HUNTER } from '@open-northland/content/catalog/jobs';
import { type GoodQuantity, ROAD_RESISTANCE } from '@open-northland/data';
import { DEFAULT_NODE_ROUGHNESS, ECONOMY_WINDOW_TICKS, systems, TICKS_PER_SECOND } from '@open-northland/sim';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { SETTLEMENT_REACH_NODES } from '../../tool-panel/messages/fight-areas.js';
import {
  IDLE_SWEEPS_BEFORE_MESSAGE,
  SNAPSHOT_SWEEP_INTERVAL_TICKS,
} from '../../tool-panel/messages/from-snapshot.js';
import { STORAGE_FULL_GRACE_TICKS } from '../../tool-panel/messages/storage-full.js';
import { PRODUCTION_STALL_GRACE_TICKS } from '../../tool-panel/messages/workshop-stalls.js';
import { ANIMAL_TARGET, landed } from '../combat.js';
import {
  clipNeedPct,
  clipSeconds,
  type Fact,
  type FactReader,
  type FactValue,
  fixedOneDecimal,
  goodTypeOf,
  minutes,
  PERCENT,
  seconds,
  stockOf,
  twoDecimals,
  vehicleOf,
  vehiclePace,
  weaponRow,
  whole,
} from './reader.js';

const amountOf = (
  base: KnowledgeBase,
  rows: readonly GoodQuantity[] | undefined,
  good: string,
): FactValue => {
  const goodType = goodTypeOf(base, good);
  return rows?.find((row) => row.goodType === goodType)?.amount;
};

const vehicleSlotsOf = (base: KnowledgeBase, id: string): FactValue =>
  base.content.vehicles.find((row) => row.id === id)?.vehicleSlots;

const warshipOf = (base: KnowledgeBase) => base.content.vehicles.find((row) => row.id === 'ship_small');

/** The Viking warship's departure from the type, in percent above it. */
const drakkarGainPct = (base: KnowledgeBase, trait: 'speedPct' | 'hitpointsPct'): FactValue => {
  const ship = warshipOf(base);
  const pct = ship === undefined ? undefined : systems.vehicleTribeTraits(ship, VIKING)[trait];
  return pct === undefined ? undefined : pct - PERCENT;
};

const drakkarCount = (base: KnowledgeBase, trait: 'passengerSlots' | 'deckArchers'): FactValue => {
  const ship = warshipOf(base);
  return ship === undefined ? undefined : systems.vehicleTribeTraits(ship, VIKING)[trait];
};

/** The mixed herd of the one nation that keeps one. */
const mixedHerdOf = (base: KnowledgeBase) =>
  base.content.tribes.find((row) => row.mixedHerd !== undefined)?.mixedHerd;

/** The speed a full caravan loses, in percent. */
const caravanLossPct = (base: KnowledgeBase): FactValue => {
  const type = base.content.vehicles.find((row) => row.id === 'caravan');
  return type === undefined ? undefined : systems.fullCartSpeedLossPercent(base.content, type);
};

const hunterHutOf = (base: KnowledgeBase) => base.content.buildings.find((row) => row.game !== undefined);

/** What one body gives at the hunter's hut. */
const dressedOf =
  (good: string): FactReader =>
  (base) =>
    amountOf(base, hunterHutOf(base)?.recipes[0]?.outputs, good);

/** What `hunters` hunters of one player find for all his huts, in percent of one alone. */
const hutTogether =
  (hunters: number): FactReader =>
  (base) => {
    const game = hunterHutOf(base)?.game;
    return game === undefined ? undefined : systems.gameFoundPct(game, hunters);
  };

const hutEach =
  (hunters: number): FactReader =>
  (base) => {
    const together = hutTogether(hunters)(base);
    return together === undefined ? undefined : Math.floor(together / hunters);
  };

/** The signs an animal takes the only hunter of a player on open ground at `experiencePct`. */
const hutSigns =
  (experiencePct: number): FactReader =>
  (base) => {
    const game = hunterHutOf(base)?.game;
    if (game === undefined) return undefined;
    return Math.ceil((game.signsPerAnimal * PERCENT) / (PERCENT + (game.skillPct * experiencePct) / PERCENT));
  };

/** How long the hut's hunter is at one sign: one he looks round for, or one he sets at his feet. */
const hutSignSeconds =
  (looksRound: boolean): FactReader =>
  (base) => {
    const sign = hunterHutOf(base)?.game?.signs.find((row) => row.headings.length > 0 === looksRound);
    const clip = sign === undefined ? undefined : clipSeconds(base, sign.atomic, JOB_HUNTER, FRANK);
    return sign === undefined || clip === undefined ? undefined : clip * sign.times;
  };

const HALFWAY_TO_THE_WILD = systems.WILD_GROUND_NODES / 2;

const produceAtomic = (base: KnowledgeBase, good: string): FactValue =>
  base.content.goods.find((row) => row.id === good)?.atomics.produce;

/** The Religion one run of `good` costs its maker, in percent. */
function pietyCost(base: KnowledgeBase, good: string, jobType: number): FactValue {
  const atomic = produceAtomic(base, good);
  if (atomic === undefined) return undefined;
  const delta = clipNeedPct(base, atomic, jobType, systems.ATOMIC_EVENT_CHANNEL.PIETY);
  return delta === undefined ? undefined : -delta;
}

const chestCount = (good: string, kind: 'magical' | 'wooden'): number | undefined => {
  const reward = [...systems.CHEST_CONTENTS.values()]
    .filter((row) => row.kind === 'goods' && row.good === good)
    .at(-1);
  return reward?.kind === 'goods' ? reward.count[kind] : undefined;
};

const chestAnimals = (tribe: string): number | undefined => {
  const reward = [...systems.CHEST_CONTENTS.values()].find(
    (row) => row.kind === 'animals' && row.tribe === tribe,
  );
  return reward?.kind === 'animals' ? reward.count : undefined;
};

const chestSettlers: FactReader = () => {
  const reward = [...systems.CHEST_CONTENTS.values()].find((row) => row.kind === 'settlers');
  return reward?.kind === 'settlers' ? reward.count : undefined;
};

export const WORLD_FACTS: Readonly<Record<string, Fact>> = {
  'pace.cartRoad': fixedOneDecimal(vehiclePace(ROAD_RESISTANCE, false, 0)),
  'pace.handcartRoadFull': fixedOneDecimal(
    vehiclePace(ROAD_RESISTANCE, false, systems.HANDCART_FULL_SPEED_LOSS_PERCENT),
  ),
  'pace.oxcartRoadFull': fixedOneDecimal(
    vehiclePace(ROAD_RESISTANCE, false, systems.DRAWN_CART_FULL_SPEED_LOSS_PERCENT),
  ),
  'pace.caravanRoadFull': fixedOneDecimal((base) => {
    const loss = caravanLossPct(base);
    return loss === undefined ? undefined : vehiclePace(ROAD_RESISTANCE, false, loss);
  }),
  'pace.catapultRoad': fixedOneDecimal(vehiclePace(ROAD_RESISTANCE, true, 0)),
  'pace.catapultLand': twoDecimals(vehiclePace(DEFAULT_NODE_ROUGHNESS, true, 0)),
  'pace.ship': whole((base) => {
    const ticks = vehicleOf(base, 'ship_small')?.moveTicks;
    return ticks === undefined ? undefined : TICKS_PER_SECOND / ticks;
  }),
  'vehicle.mooringDistance': whole((base) => warshipOf(base)?.passengerVector?.distance),
  'vehicle.shipSlots': whole((base) => vehicleSlotsOf(base, 'ship_small')),
  'vehicle.bigShipSlots': whole((base) => vehicleSlotsOf(base, 'ship_big')),
  'vehicle.cargoSearch': whole(systems.VEHICLE_CARGO_SEARCH_RADIUS),
  'vehicle.spill': whole(systems.VEHICLE_CARGO_SPILL_RADIUS),
  'ship.firePct': whole(systems.SHIP_FIRE_HEALTH_PERCENT),
  'ship.fireLoss': whole(systems.SHIP_FIRE_DAMAGE_PER_SECOND),
  'ship.stoneFactor': whole(systems.SHIP_SIEGE_DAMAGE_FACTOR),
  'deck.archers': whole(systems.DECK_ARCHER_LIMIT),
  'ship.seats': whole((base) => warshipOf(base)?.passengerSlots),
  'drakkar.fasterPct': whole((base) => drakkarGainPct(base, 'speedPct')),
  'drakkar.healthPct': whole((base) => drakkarGainPct(base, 'hitpointsPct')),
  'drakkar.seats': whole((base) => drakkarCount(base, 'passengerSlots')),
  'drakkar.archers': whole((base) => drakkarCount(base, 'deckArchers')),
  'deck.rangeLoss': whole(systems.DECK_RANGE_PENALTY_POINTS),
  // A shot interval scales linearly with the clip, so a 100-tick clip reads the slowdown as a percent.
  'deck.slowerPct': whole(systems.deckShotIntervalTicks(PERCENT) - PERCENT),
  'livestock.pair': whole(systems.BREEDING_PAIR),
  'draught.kept': whole(systems.DRAUGHT_BREEDING_PAIR),
  'draught.keptPlusOne': whole(systems.DRAUGHT_BREEDING_PAIR + 1),
  'livestock.captureRange': whole(systems.LIVESTOCK_CAPTURE_RANGE),
  'livestock.scatterRange': whole(systems.SCATTER_RANGE),
  'livestock.growMinutes': whole(minutes(systems.ANIMAL_ADULT_AGE_TICKS)),
  'livestock.farmHerd': whole((base) => stockOf(base, 'work_animal_farm', 'sheep')),
  'livestock.mixedHerd': whole((base) => mixedHerdOf(base)?.limit),
  'livestock.alongSecond': whole((base) => mixedHerdOf(base)?.alongPct[0]),
  'livestock.alongThird': whole((base) => mixedHerdOf(base)?.alongPct[1]),
  'livestock.alongFourth': whole((base) => mixedHerdOf(base)?.alongPct[2]),
  'livestock.sheepWool': whole((base) => amountOf(base, base.goodById.get('sheep')?.slaughterYield, 'wool')),
  'livestock.sheepMeat': whole((base) => amountOf(base, base.goodById.get('sheep')?.slaughterYield, 'meat')),
  'livestock.cattleLeather': whole((base) =>
    amountOf(base, base.goodById.get('cattle')?.slaughterYield, 'leather'),
  ),
  'livestock.cattleMeat': whole((base) =>
    amountOf(base, base.goodById.get('cattle')?.slaughterYield, 'meat'),
  ),
  'livestock.goatsLeather': whole((base) =>
    amountOf(base, base.goodById.get('goats')?.slaughterYield, 'leather'),
  ),
  'livestock.goatsMeat': whole((base) => amountOf(base, base.goodById.get('goats')?.slaughterYield, 'meat')),
  'livestock.camelsLeather': whole((base) =>
    amountOf(base, base.goodById.get('camels')?.slaughterYield, 'leather'),
  ),
  'livestock.camelsMeat': whole((base) =>
    amountOf(base, base.goodById.get('camels')?.slaughterYield, 'meat'),
  ),
  'hut.hunters': whole(
    (base) => hunterHutOf(base)?.workers.find((slot) => slot.jobType === JOB_HUNTER)?.count,
  ),
  'hut.meat': whole(dressedOf('meat')),
  'hut.leather': whole(dressedOf('leather')),
  'hut.near': whole(systems.TRAIL_NEAREST_NODES),
  'hut.far': whole(systems.TRAIL_FARTHEST_NODES),
  'hut.wild': whole(systems.WILD_GROUND_NODES),
  'hut.townSign': whole(systems.TOWN_SIGN_PCT),
  'hut.halfGap': whole(HALFWAY_TO_THE_WILD),
  'hut.halfSign': whole(systems.signPctAtGap(HALFWAY_TO_THE_WILD)),
  'hut.outermost': whole(systems.TRAIL_OUTERMOST_NODES),
  'hut.flagNear': whole(systems.FLAG_TRAIL_NODES),
  'hut.gameFar': whole(systems.GAME_FARTHEST_NODES),
  'hut.snareSeconds': whole(hutSignSeconds(false)),
  'hut.trackSeconds': whole(hutSignSeconds(true)),
  'hut.signMinutes': whole(minutes(systems.SIGN_TICKS)),
  'hut.skill': whole((base) => hunterHutOf(base)?.game?.skillPct),
  'hut.bodies': whole((base) => stockOf(base, 'work_hunter_hut', 'game')),
  'hut.shelf': whole((base) => stockOf(base, 'work_hunter_hut', 'meat')),
  'hut.signsNovice': whole(hutSigns(0)),
  'hut.signsMaster': whole(hutSigns(PERCENT)),
  'hut.pastLast': whole((base) => {
    const shares = hunterHutOf(base)?.game?.hunterSharePct.length;
    return shares === undefined ? undefined : shares + 1;
  }),
  'hut.countOne': whole(1),
  'hut.countTwo': whole(2),
  'hut.countFour': whole(4),
  'hut.countEight': whole(8),
  'hut.togetherOne': whole(hutTogether(1)),
  'hut.togetherTwo': whole(hutTogether(2)),
  'hut.togetherFour': whole(hutTogether(4)),
  'hut.togetherEight': whole(hutTogether(8)),
  'hut.eachOne': whole(hutEach(1)),
  'hut.eachTwo': whole(hutEach(2)),
  'hut.eachFour': whole(hutEach(4)),
  'hut.eachEight': whole(hutEach(8)),
  'wild.skillCadaver': whole(systems.SKILL_CADAVER_PCT),
  'wild.aggro': whole(systems.ANIMAL_AGGRO_RADIUS_NODES),
  'wild.giveUp': whole(systems.ANIMAL_ACQUIRE_RANGE_NODES),
  'wild.angrySeconds': whole((base) => {
    const ticks = base.animals.find((row) => row.getAngry)?.angryTicks;
    return ticks === undefined ? undefined : seconds(ticks);
  }),
  'wild.flight': whole(systems.FLIGHT_REACH_NODES),
  'wild.kinAlarm': whole(systems.KIN_ALARM_RADIUS_NODES),
  'wild.growthMinutes': whole(minutes(systems.BREEDING_SPAN_TICKS * systems.BREEDING_SPANS_PER_ROUND)),
  'wild.breedingShare': whole(systems.LEADER_UPKEEP_PERIOD_TICKS / systems.BREEDING_SPAN_TICKS),
  'wild.huntChase': whole(systems.HUNT_CHASE_SLACK_NODES),
  'wild.hunterShot': whole((base) => {
    const weapon = weaponRow(base, VIKING, 'hunter_bow');
    return weapon === undefined ? undefined : landed(weapon, ANIMAL_TARGET);
  }),
  'vision.scout': whole(systems.SCOUT_VISION_NODES),
  'vision.hero': whole(systems.HERO_VISION_NODES),
  'vision.soldier': whole(systems.SOLDIER_VISION_NODES),
  'vision.cart': whole(systems.CART_VISION_NODES),
  'vision.headquarters': whole(systems.HEADQUARTERS_VISION_NODES),
  'vision.ship': whole(systems.SHIP_VISION_NODES),
  'vision.building': whole(systems.BUILDING_VISION_NODES),
  'vision.siege': whole(systems.SIEGE_VISION_NODES),
  'vision.adult': whole(systems.CIVILIAN_VISION_NODES),
  'vision.child': whole(systems.CHILD_VISION_NODES),
  'explore.maxFailedLegs': whole(systems.EXPLORE_MAX_FAILED_LEGS),
  'chest.singleWooden': whole(chestCount('potion_food_small', 'wooden') ?? 0),
  'chest.singleMagical': whole(chestCount('potion_food_small', 'magical') ?? 0),
  'chest.bulkWooden': whole(chestCount('potion_heal_big', 'wooden') ?? 0),
  'chest.bulkMagical': whole(chestCount('potion_heal_big', 'magical') ?? 0),
  'chest.wearWooden': whole(chestCount('armor_chain', 'wooden') ?? 0),
  'chest.wearMagical': whole(chestCount('armor_chain', 'magical') ?? 0),
  'chest.foodWooden': whole(chestCount('food_simple', 'wooden') ?? 0),
  'chest.foodMagical': whole(chestCount('food_simple', 'magical') ?? 0),
  'chest.settlers': whole(chestSettlers),
  'chest.wolves': whole(chestAnimals('wolves') ?? 0),
  'chest.lions': whole(chestAnimals('lions') ?? 0),
  'notice.settlementReach': whole(SETTLEMENT_REACH_NODES),
  'notice.yardRetrySeconds': whole(seconds(systems.UNREACHABLE_GOAL_MEMO_TICKS)),
  'notice.noGathererSeconds': whole(seconds(PRODUCTION_STALL_GRACE_TICKS)),
  'notice.idleSeconds': whole(seconds(IDLE_SWEEPS_BEFORE_MESSAGE * SNAPSHOT_SWEEP_INTERVAL_TICKS)),
  'match.graceSeconds': whole(seconds(systems.MATCH_DEATH_GRACE_TICKS)),
  'match.scoreEconomyMinutes': whole(minutes(ECONOMY_WINDOW_TICKS)),
  'piety.lowPct': whole((base) => pietyCost(base, 'bow_short', JOB_ARMORER)),
  'piety.highPct': whole((base) => pietyCost(base, 'bow_long', JOB_ARMORER)),
  'notice.storageFullSeconds': whole(seconds(STORAGE_FULL_GRACE_TICKS)),
};

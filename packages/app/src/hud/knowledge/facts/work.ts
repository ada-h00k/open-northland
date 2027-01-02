import { VIKING } from '@open-northland/content/catalog/buildings';
import {
  FARM_FIELD_RADIUS,
  FARM_MAX_FIELDS,
  FIELD_GROWTH_STAGES,
  WHEAT_WORK_REPEATS,
} from '@open-northland/content/catalog/farming';
import { WOOD_YIELD_PER_NODE } from '@open-northland/content/catalog/felling';
import {
  JOB_BUILDER,
  JOB_CARRIER,
  JOB_CIVILIST,
  JOB_COLLECTOR,
  JOB_FARMER,
  JOB_FISHER,
  JOB_HERBALIST,
  JOB_JOINER,
  JOB_TRADER,
} from '@open-northland/content/catalog/jobs';
import {
  BUILDING_KIND,
  ROAD_RESISTANCE,
  SPOILS_HITPOINTS,
  TRADE_OFFER_MAX_AMOUNT,
  TRADE_OFFER_MAX_COUNT,
  TRADE_OFFER_MAX_OPEN,
} from '@open-northland/data';
import {
  CARRIER_WALK_RANGE_NODES,
  components,
  DEFAULT_NODE_ROUGHNESS,
  PRODUCTION_COUNT_MAX,
  SIGNPOST_LINK_RANGE_NODES,
  systems,
  TICKS_PER_MINUTE,
  TICKS_PER_SECOND,
  TRADE_ROUTE_HOUSES,
  WALK_RANGE_NODES,
} from '@open-northland/sim';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { STAR_FULL, STAR_TIER_STEP } from '../../../view/projections/experience-stars.js';
import { PRACTISED_LEARNING_TIMES } from '../../experience-gain.js';
import { buildingCost } from '../base.js';
import {
  buildingOf,
  clipOf,
  clipSeconds,
  diagonal,
  drillSeconds,
  duration,
  equipOf,
  type Fact,
  type FactReader,
  type FactValue,
  fixedOneDecimal,
  formatted,
  goodNeedOf,
  goodTypeOf,
  lessonSeconds,
  minutes,
  oneDecimal,
  PERCENT,
  QUOTED_EXPERIENCE_PCT,
  recipeAmountOf,
  seconds,
  stockOf,
  trackFacts,
  trackOf,
  twoDecimals,
  vehicleOf,
  vehiclePace,
  weaponRow,
  whole,
  workMinuteFacts,
} from './reader.js';

/** The one house that runs a market, the Saracens' bazaar. */
const bazaarOf = (base: KnowledgeBase) => base.content.buildings.find((row) => row.market !== undefined);
/** What no army razes as a nation's house: a vehicle leaves its yard, and a wonder stands only on authored maps. */
const UNRAZED_KINDS: ReadonlySet<string> = new Set([BUILDING_KIND.vehicle, BUILDING_KIND.wonder]);
/** What razing each house a playable nation raises brings at the full rate. */
function houseSpoils(base: KnowledgeBase): readonly number[] {
  const spoils = bazaarOf(base)?.market?.spoils;
  if (spoils === undefined) return [];
  return base.buildings.flatMap((house) =>
    UNRAZED_KINDS.has(house.row.kind)
      ? []
      : [...house.houses.values()].flatMap(({ hitpoints }) =>
          hitpoints === null || hitpoints === undefined ? [] : systems.spoilsWorth(spoils, { hitpoints }),
        ),
  );
}
const bazaarCrewOf = (base: KnowledgeBase, jobType: number): FactValue =>
  bazaarOf(base)?.workers.find((slot) => slot.jobType === jobType)?.count;

/** The experience percents the construction table shows a row of. */
const BUILD_SAMPLES_PCT = [0, 25, 50, 75, 100] as const;

/** A cart's unit is lifted twice: into the cart and out of it. */
const LIFTS_PER_UNIT = 2;

/** The hold fills, in percent, the cart load table shows a row of. */
const CART_FILL_SAMPLES_PCT = [0, 25, 50, 75, 100] as const;

/** The ticks the walking table's two weight rows add to a step. */
const LOW_ROW_TICKS = 1;

const HIGH_ROW_TICKS = 2;

/** The combined weights the walking table's two rows open at. */
const LOW_STEP_WEIGHT = LOW_ROW_TICKS * systems.EQUIPMENT_WEIGHT_PER_STEP_TICK;

const HIGH_STEP_WEIGHT = HIGH_ROW_TICKS * systems.EQUIPMENT_WEIGHT_PER_STEP_TICK;

/** Regrowths that seed are told as so many out of ten. */
const IN_TEN = 10;

/** The heaviest load of a walking table row that opens at `from`: the next row's opening, less one. */
const rowTop = (from: number): number => from + systems.EQUIPMENT_WEIGHT_PER_STEP_TICK - 1;

const fixedTwoDecimals = formatted(2, 2);

const groundRoughness = (base: KnowledgeBase, ground: string): FactValue =>
  base.content.trianglePatternTypes.find((row) => row.debugName === ground)?.moveResistance;

/** A step's seconds on `ground` for a shod walker, changed by `over`. */
function stepAt(roughness: FactValue, over: Partial<typeof systems.UNMODIFIED_STEP> = {}): FactValue {
  if (roughness === undefined) return undefined;
  return seconds(systems.walkStepTicks(roughness, { ...systems.UNMODIFIED_STEP, shoes: true, ...over }));
}

/** What `over` adds to a shod step on common land, in seconds. */
const stepExtra = (over: Partial<typeof systems.UNMODIFIED_STEP>): number =>
  (stepAt(DEFAULT_NODE_ROUGHNESS, over) ?? 0) - (stepAt(DEFAULT_NODE_ROUGHNESS) ?? 0);

const WIND_AMULET = 'amulet_speed';

/** A shod step's seconds at `roughness` for a bearer of the wind amulet. */
function windStepAt(base: KnowledgeBase, roughness: FactValue): FactValue {
  const equip = equipOf(base, WIND_AMULET);
  if (equip === undefined) return undefined;
  return stepAt(roughness, {
    stepTicksSaved: equip.walkStepTicksSaved ?? 0,
    stepPenaltyPct: equip.walkStepPenaltyPct ?? systems.FULL_STEP_PENALTY_PCT,
  });
}
/** What a load in the hands adds to a shod step on common land, in seconds. */
export const CARRY_STEP_EXTRA_SECONDS = stepExtra({ carrying: true });

const shoeSteps = (base: KnowledgeBase, roughness: FactValue): FactValue => {
  const uses = equipOf(base, 'shoes')?.uses;
  return uses === undefined || roughness === undefined ? undefined : Math.ceil(uses / roughness);
};

const roadSaving = (base: KnowledgeBase, ground: string): FactValue => {
  const road = stepAt(ROAD_RESISTANCE);
  const off = stepAt(groundRoughness(base, ground));
  return road === undefined || off === undefined ? undefined : PERCENT * (1 - road / off);
};

/** The whole course in `good`: its producer trade's lesson points and its own. */
function courseSeconds(base: KnowledgeBase, good: string): FactValue {
  const goodType = goodTypeOf(base, good);
  if (goodType === undefined) return undefined;
  const points = systems.schoolCoursePoints(base.content, VIKING, 'good', goodType, null);
  return points === undefined ? undefined : lessonSeconds(base, points);
}

/** A good's or a job's practice requirement, in repeats of its track. */
const goodNeed = (base: KnowledgeBase, good: string): FactValue => {
  const goodType = goodTypeOf(base, good);
  return goodType === undefined ? undefined : goodNeedOf(base, goodType);
};

const jobNeed = (base: KnowledgeBase, job: string): FactValue =>
  base.jobById.get(job)?.requirements.find((row) => row.route === 'need')?.amount;

const PARCHMENT = 'parchment';

/** The whole works a carried parchment teaches on top of its bearer's own. */
const parchmentWorks = (base: KnowledgeBase): FactValue => {
  const uses = equipOf(base, PARCHMENT)?.uses;
  return uses === undefined ? undefined : uses / systems.EXPERIENCE_XP_PER_WORK;
};

/** How much a work teaches on track `id`, in percent of a whole one. */
const lessonPct = (base: KnowledgeBase, id: string): FactValue => {
  const factor = trackOf(base, id)?.experienceFactor;
  return factor === undefined ? undefined : (factor * PERCENT) / systems.EXPERIENCE_XP_PER_WORK;
};

/** The fight points a carried parchment adds before it is used up. */
const parchmentFightPoints = (base: KnowledgeBase): FactValue => {
  const uses = equipOf(base, PARCHMENT)?.uses;
  return uses === undefined
    ? undefined
    : uses / (systems.RAISE_USES_PER_FIGHT_UNIT * systems.FIGHT_EXPERIENCE_UNITS_PER_POINT);
};

/** What a parchment gives as a tool at full experience, `scale` of its whole percent. */
const parchmentToolShare = (base: KnowledgeBase, scale: number): FactValue => {
  const pct = equipOf(base, PARCHMENT)?.fullExperienceBonusPct;
  return pct === undefined ? undefined : pct * scale;
};

const TOOLS = [
  ['bare', null],
  ['wooden', 'tool_wooden'],
  ['iron', 'tool_iron'],
] as const;

const workFactor = (base: KnowledgeBase, tool: string | null): FactValue =>
  tool === null ? systems.BARE_HANDS_WORK_FACTOR_PCT : equipOf(base, tool)?.workFactorPct;

function strokes(base: KnowledgeBase, track: string, pct: number, tool: string | null): FactValue {
  const repeats = trackOf(base, track)?.baseRepeatCounter;
  const factor = workFactor(base, tool);
  return repeats === undefined || factor === undefined
    ? undefined
    : systems.unitStrokeHundredths(repeats, pct, factor) / systems.STROKE_HUNDREDTHS;
}

/** What a unit of work teaches a novice who carries `units` of it home, in the ticks of `workSeconds` and the way. */
const noviceWorkTicks = (workSeconds: FactValue, units: number): FactValue =>
  workSeconds === undefined
    ? undefined
    : workSeconds * TICKS_PER_SECOND + units * systems.CARRIED_UNIT_WORK_TICKS;

function toolBonus(base: KnowledgeBase, tool: string): number {
  const toolPct = equipOf(base, tool)?.productionBonusPct ?? 0;
  return systems.percentToTenths(toolPct) / systems.OUTPUT_TENTHS_PER_UNIT;
}

/** How long `repeats` plays of `good`'s harvest clip take `jobType`. */
function harvestSeconds(base: KnowledgeBase, good: string, jobType: number, repeats: FactValue): FactValue {
  const atomic = base.content.goods.find((row) => row.id === good)?.atomics.harvest;
  const clip = atomic === undefined ? undefined : clipSeconds(base, atomic, jobType);
  return clip === undefined || repeats === undefined ? undefined : clip * repeats;
}

/** A novice collector's strokes at one unit of `good`, a whole tree of wood. */
const novicePieceSeconds = (base: KnowledgeBase, good: string, track: string): FactValue =>
  harvestSeconds(base, good, JOB_COLLECTOR, trackOf(base, track)?.baseRepeatCounter);

/** One fish at a novice's casts: each cast but the last ends on the failed clip, the last on the catch. */
function fishSeconds(base: KnowledgeBase): FactValue {
  const casts = trackOf(base, 'fisher_general')?.baseRepeatCounter;
  const cast = clipSeconds(base, systems.FISH_CAST_ATOMIC, JOB_FISHER);
  const failed = clipSeconds(base, systems.FISH_FAILED_ATOMIC, JOB_FISHER);
  const caught = clipSeconds(base, systems.FISH_CAUGHT_ATOMIC, JOB_FISHER);
  if (casts === undefined || cast === undefined || failed === undefined || caught === undefined)
    return undefined;
  return casts * cast + (casts - 1) * failed + caught;
}

/** How many trees a novice fells before an iron tool wears out. */
function ironToolTrees(base: KnowledgeBase): FactValue {
  const uses = equipOf(base, 'tool_iron')?.uses;
  const perTree = strokes(base, 'collector_wood', 0, 'tool_iron');
  return uses === undefined || perTree === undefined ? undefined : Math.floor(uses / perTree);
}

/**
 * The one-way route on which a handcart and an ox cart move the same goods in the same time: both shod
 * pullers go out full and come back empty, so the handcart's lift lead is spent on the ox cart's pace.
 */
function cartParRoute(base: KnowledgeBase, roughness: FactValue): FactValue {
  const handcart = vehicleOf(base, 'handcart')?.stockSlots;
  const oxcart = vehicleOf(base, 'oxcart')?.stockSlots;
  const handcartLift = cartLiftSeconds(base, 'handcart');
  const oxcartLift = cartLiftSeconds(base, 'oxcart');
  const empty = stepAt(roughness);
  const handcartFull = stepAt(roughness, { cartSpeedLossPercent: systems.HANDCART_FULL_SPEED_LOSS_PERCENT });
  const oxcartFull = stepAt(roughness, { cartSpeedLossPercent: systems.DRAWN_CART_FULL_SPEED_LOSS_PERCENT });
  if (
    handcart === undefined ||
    oxcart === undefined ||
    handcartLift === undefined ||
    oxcartLift === undefined ||
    empty === undefined ||
    handcartFull === undefined ||
    oxcartFull === undefined
  ) {
    return undefined;
  }
  const liftLead = LIFTS_PER_UNIT * (oxcartLift - handcartLift);
  return liftLead / ((handcartFull + empty) / handcart - (oxcartFull + empty) / oxcart);
}

export const BUILD_TABLE_FACTS: Readonly<Record<string, Fact>> = Object.fromEntries(
  BUILD_SAMPLES_PCT.flatMap((pct) =>
    TOOLS.map(([name, tool]) => [
      `build.perUnit.${pct}.${name}`,
      oneDecimal((base) => {
        const points = buildPoints(base, pct, tool);
        return points === undefined ? undefined : systems.STEPS_PER_UNIT / points;
      }),
    ]),
  ),
);

/** A novice's strokes and casts per unit with each tool, a master's with the iron one, and the pieces a tool
 *  adds to every cycle. */
export const TOOL_FACTS: Readonly<Record<string, Fact>> = {
  'tool.masterStrokes.iron': oneDecimal((base) => strokes(base, 'collector_wood', PERCENT, 'tool_iron')),
  'tool.masterCasts.iron': twoDecimals((base) => strokes(base, 'fisher_general', PERCENT, 'tool_iron')),
  ...Object.fromEntries(
    TOOLS.flatMap(([name, tool]) => [
      [`tool.strokes.${name}`, oneDecimal((base) => strokes(base, 'collector_wood', 0, tool))],
      [`tool.casts.${name}`, oneDecimal((base) => strokes(base, 'fisher_general', 0, tool))],
      ...(tool === null
        ? []
        : [
            [`tool.bonus.${name}`, fixedOneDecimal((base) => toolBonus(base, tool))],
            [
              `tool.fieldPct.${name}`,
              whole((base) => toolBonus(base, tool) * systems.REAP_TOOL_BONUS_SHARE_PCT),
            ],
          ]),
    ]),
  ),
};

function buildPoints(base: KnowledgeBase, pct: number, tool: string | null): FactValue {
  const factor = workFactor(base, tool);
  return factor === undefined
    ? undefined
    : systems.swingStepHundredths(pct, factor) / systems.STROKE_HUNDREDTHS;
}

/** The points a first home's bill comes to. */
const homeBillPoints: FactReader = (base) => {
  const home = buildingOf(base, 'home_level_00');
  return home === undefined
    ? undefined
    : buildingCost(home, VIKING).reduce((units, row) => units + row.amount, 0);
};

const homeSwings = (base: KnowledgeBase, pct: number, tool: string | null): FactValue => {
  const units = homeBillPoints(base);
  const points = buildPoints(base, pct, tool);
  return units === undefined || points === undefined
    ? undefined
    : Math.ceil((units * systems.STEPS_PER_UNIT) / points);
};

const swingSeconds: FactReader = (base) => clipSeconds(base, systems.BUILD_HOUSE_ATOMIC_ID, JOB_BUILDER);

const homeSeconds = (base: KnowledgeBase, pct: number, tool: string | null): FactValue => {
  const swings = homeSwings(base, pct, tool);
  const swing = swingSeconds(base);
  return swings === undefined || swing === undefined ? undefined : swings * swing;
};

const MASTER_PCT = PERCENT;

const liftClipTicks = (base: KnowledgeBase): FactValue =>
  clipOf(base, systems.PICKUP_ATOMIC_ID, JOB_CIVILIST)?.length;

/** One unit's lift into or out of `vehicle`, by the sim's own share of the lifting clip. */
const cartLiftSeconds = (base: KnowledgeBase, vehicle: string): FactValue => {
  const clip = liftClipTicks(base);
  const type = base.content.vehicles.find((row) => row.id === vehicle);
  return clip === undefined || type === undefined
    ? undefined
    : seconds(systems.cartLiftTicks(base.content, type, clip));
};

/** A cart's speed loss at `fillPct` of its hold, by the sim's own rule. */
const cartLossAt = (fullLossPct: number, fillPct: number): number =>
  systems.loadSpeedLossPercent(fullLossPct, fillPct, PERCENT);

export const CART_LOAD_FACTS: Readonly<Record<string, Fact>> = Object.fromEntries(
  CART_FILL_SAMPLES_PCT.flatMap((fill) => {
    const handcart = cartLossAt(systems.HANDCART_FULL_SPEED_LOSS_PERCENT, fill);
    const oxcart = cartLossAt(systems.DRAWN_CART_FULL_SPEED_LOSS_PERCENT, fill);
    return [
      [`vehicle.fill.${fill}`, whole(fill)],
      [`vehicle.handcartLoss.${fill}`, whole(handcart)],
      [`vehicle.oxcartLoss.${fill}`, whole(oxcart)],
      [`pace.handcartLand.${fill}`, fixedOneDecimal(vehiclePace(DEFAULT_NODE_ROUGHNESS, false, handcart))],
      [`pace.oxcartLand.${fill}`, fixedOneDecimal(vehiclePace(DEFAULT_NODE_ROUGHNESS, false, oxcart))],
    ];
  }),
);

/** How far a goods search reaches on `ground`: its budget spent at the ground's cost per point. */
function goodsReach(base: KnowledgeBase, ground: string): FactValue {
  const roughness = groundRoughness(base, ground);
  return roughness === undefined ? undefined : Math.floor(systems.GOODS_SEARCH_SPAN.budget / roughness);
}

export const WALK_FACTS: Readonly<Record<string, Fact>> = {
  'reach.walk': whole(WALK_RANGE_NODES),
  'reach.carrier': whole(CARRIER_WALK_RANGE_NODES),
  'reach.walkRoute': whole(components.WALK_ROUTE_STEPS),
  'reach.carrierRoute': whole(components.CARRIER_WALK_ROUTE_STEPS),
  'reach.link': whole(SIGNPOST_LINK_RANGE_NODES),
  'reach.linkRoute': whole(components.SIGNPOST_LINK_STEPS),
  'reach.goods': whole(components.GOODS_SEARCH_RANGE_NODES),
  'reach.goodsSand': whole((base) => goodsReach(base, 'sand')),
  'reach.goodsMountain': whole((base) => goodsReach(base, 'mountain')),
  'reach.goodsSnow': whole((base) => goodsReach(base, 'snow')),
  'reach.spacing': whole(components.SIGNPOST_SPACING_NODES),
  'reach.displace': whole(components.SIGNPOST_DISPLACE_RADIUS_NODES),
  'reach.bushAtHand': whole(systems.BUSH_AT_HAND_NODES),
  'reach.spill': whole(systems.SPILL_MAX_RADIUS),
  'step.road': fixedTwoDecimals(stepAt(ROAD_RESISTANCE) ?? 0),
  'step.land': fixedTwoDecimals(stepAt(DEFAULT_NODE_ROUGHNESS) ?? 0),
  'step.landBrief': twoDecimals(stepAt(DEFAULT_NODE_ROUGHNESS) ?? 0),
  'pace.walkerLand': oneDecimal(1 / (stepAt(DEFAULT_NODE_ROUGHNESS) ?? Number.POSITIVE_INFINITY)),
  'step.sand': fixedTwoDecimals((base) => stepAt(groundRoughness(base, 'sand'))),
  'step.mountain': fixedTwoDecimals((base) => stepAt(groundRoughness(base, 'mountain'))),
  'step.snow': fixedTwoDecimals((base) => stepAt(groundRoughness(base, 'snow'))),
  'step.roadBare': fixedTwoDecimals(stepAt(ROAD_RESISTANCE, { shoes: false }) ?? 0),
  'step.landBare': fixedTwoDecimals(stepAt(DEFAULT_NODE_ROUGHNESS, { shoes: false }) ?? 0),
  'step.sandBare': fixedTwoDecimals((base) => stepAt(groundRoughness(base, 'sand'), { shoes: false })),
  'step.mountainBare': fixedTwoDecimals((base) =>
    stepAt(groundRoughness(base, 'mountain'), { shoes: false }),
  ),
  'step.snowBare': fixedTwoDecimals((base) => stepAt(groundRoughness(base, 'snow'), { shoes: false })),
  'step.roadSavedOnLandPct': whole((base) => roadSaving(base, 'land')),
  'step.roadSavedOnSandPct': whole((base) => roadSaving(base, 'sand')),
  'step.roadSavedOnMountainPct': whole((base) => roadSaving(base, 'mountain')),
  'step.roadSavedOnSnowPct': whole((base) => roadSaving(base, 'snow')),
  'step.carryExtra': twoDecimals(CARRY_STEP_EXTRA_SECONDS),
  'step.tiredExtra': twoDecimals(stepExtra({ tired: true })),
  'step.childExtra': twoDecimals(stepExtra({ age: 'child' })),
  'step.weightLowExtra': twoDecimals(stepExtra({ equipmentWeight: LOW_STEP_WEIGHT })),
  'step.weightHighExtra': twoDecimals(stepExtra({ equipmentWeight: HIGH_STEP_WEIGHT })),
  'step.weightLowFrom': whole(LOW_STEP_WEIGHT),
  'step.weightLowTo': whole(rowTop(LOW_STEP_WEIGHT)),
  'step.weightHighFrom': whole(HIGH_STEP_WEIGHT),
  'step.weightHighTo': whole(rowTop(HIGH_STEP_WEIGHT)),
  'step.amuletSaved': twoDecimals((base) => {
    const saved = equipOf(base, WIND_AMULET)?.walkStepTicksSaved;
    return saved === undefined ? undefined : seconds(saved);
  }),
  'step.amuletPenaltyPct': whole((base) => equipOf(base, WIND_AMULET)?.walkStepPenaltyPct),
  'step.roadWind': fixedTwoDecimals((base) => windStepAt(base, ROAD_RESISTANCE)),
  'step.landWind': fixedTwoDecimals((base) => windStepAt(base, DEFAULT_NODE_ROUGHNESS)),
  'step.sandWind': fixedTwoDecimals((base) => windStepAt(base, groundRoughness(base, 'sand'))),
  'step.mountainWind': fixedTwoDecimals((base) => windStepAt(base, groundRoughness(base, 'mountain'))),
  'step.snowWind': fixedTwoDecimals((base) => windStepAt(base, groundRoughness(base, 'snow'))),
  'step.shortest': twoDecimals(seconds(systems.MIN_STEP_TICKS)),
  'step.carrierOnRoad': twoDecimals(stepAt(ROAD_RESISTANCE, { carrying: true }) ?? 0),
  'step.plateSoldierOnLand': twoDecimals((base) => {
    const sword = weaponRow(base, VIKING, 'long_sword')?.weight;
    const armor = base.armor.find((row) => row.goodType === goodTypeOf(base, 'armor_plate'))?.weight;
    if (sword === undefined || armor === undefined) return undefined;
    return stepAt(DEFAULT_NODE_ROUGHNESS, { equipmentWeight: sword + armor });
  }),
  'step.traderFullCart': twoDecimals(
    stepAt(DEFAULT_NODE_ROUGHNESS, { cartSpeedLossPercent: systems.HANDCART_FULL_SPEED_LOSS_PERCENT }) ?? 0,
  ),
  'weight.shortBow': whole((base) => weaponRow(base, VIKING, 'short_bow')?.weight),
  'weight.woodenSpear': whole((base) => weaponRow(base, VIKING, 'wooden_spear')?.weight),
  'weight.ironSpear': whole((base) => weaponRow(base, VIKING, 'iron_spear')?.weight),
  'shoes.road': whole((base) => shoeSteps(base, ROAD_RESISTANCE)),
  'shoes.land': whole((base) => shoeSteps(base, DEFAULT_NODE_ROUGHNESS)),
  'shoes.sand': whole((base) => shoeSteps(base, groundRoughness(base, 'sand'))),
  'shoes.mountain': whole((base) => shoeSteps(base, groundRoughness(base, 'mountain'))),
  'shoes.snow': whole((base) => shoeSteps(base, groundRoughness(base, 'snow'))),
  'shoes.carryWear': whole(systems.CARRYING_WEAR_FACTOR),
  'shoes.roadWear': whole(DEFAULT_NODE_ROUGHNESS / ROAD_RESISTANCE),
};

export const WORK_FACTS: Readonly<Record<string, Fact>> = {
  'build.homeUnits': whole(homeBillPoints),
  'build.swingSeconds': twoDecimals(swingSeconds),
  'build.noviceSwings': whole((base) => homeSwings(base, 0, null)),
  'build.noviceIronSwings': whole((base) => homeSwings(base, 0, 'tool_iron')),
  'build.masterIronSwings': whole((base) => homeSwings(base, MASTER_PCT, 'tool_iron')),
  'build.noviceSeconds': oneDecimal((base) => homeSeconds(base, 0, null)),
  'build.noviceIronSeconds': oneDecimal((base) => homeSeconds(base, 0, 'tool_iron')),
  'build.masterIronSeconds': oneDecimal((base) => homeSeconds(base, MASTER_PCT, 'tool_iron')),
  'repair.minPerSwing': whole((base) => {
    const points = buildPoints(base, 0, null);
    return points === undefined ? undefined : points * systems.HITPOINTS_PER_REPAIR_STEP;
  }),
  'repair.maxPerSwing': whole((base) => {
    const points = buildPoints(base, MASTER_PCT, 'tool_iron');
    return points === undefined ? undefined : points * systems.HITPOINTS_PER_REPAIR_STEP;
  }),
  'repair.crew': whole(systems.REPAIR_CREW_LIMIT),
  'repair.calmSeconds': whole(seconds(systems.REPAIR_CALM_TICKS)),
  'workshop.counterMax': whole(PRODUCTION_COUNT_MAX),
  'gather.treeYield': whole(WOOD_YIELD_PER_NODE),
  'gather.strokes': whole((base) => trackOf(base, 'collector_wood')?.baseRepeatCounter),
  'gather.wheatStrokes': whole(WHEAT_WORK_REPEATS),
  'gather.herbStrokes': whole((base) => trackOf(base, 'herb_general')?.baseRepeatCounter),
  'gather.casts': whole((base) => trackOf(base, 'fisher_general')?.baseRepeatCounter),
  'gather.oreNeed': whole((base) => goodNeed(base, 'iron')),
  'gather.treeSeconds': whole((base) => novicePieceSeconds(base, 'wood', 'collector_wood')),
  'gather.stoneSeconds': whole((base) => novicePieceSeconds(base, 'stone', 'collector_stone')),
  'gather.oreSeconds': whole((base) => novicePieceSeconds(base, 'iron', 'collector_iron')),
  'gather.mushroomSeconds': whole((base) => harvestSeconds(base, 'mushroom', JOB_COLLECTOR, 1)),
  'gather.wheatSeconds': whole((base) => harvestSeconds(base, 'wheat', JOB_FARMER, WHEAT_WORK_REPEATS)),
  'gather.herbSeconds': whole((base) =>
    harvestSeconds(base, 'herb', JOB_HERBALIST, trackOf(base, 'herb_general')?.baseRepeatCounter),
  ),
  'gather.fishSeconds': whole(fishSeconds),
  'field.waterings': whole(FIELD_GROWTH_STAGES - 1),
  'field.stageSeconds': whole(seconds(systems.LANDSCAPE_GROWTH_PERIOD_TICKS)),
  'field.max': whole(FARM_MAX_FIELDS),
  'field.radius': whole(FARM_FIELD_RADIUS),
  'field.diagonal': whole(diagonal(FARM_FIELD_RADIUS)),
  'field.reclaimSeconds': whole(seconds(systems.STRANDED_FIELD_RECLAIM_TICKS)),
  'bush.regrowSeconds': whole(seconds(systems.BERRY_REGROW_TICKS)),
  'bush.stageSeconds': whole(seconds(systems.BERRY_STAGE_TICKS)),
  'fish.regrowSeconds': whole(seconds(systems.FISH_REPRODUCTION_TICKS)),
  'fish.swarmMax': whole(systems.MAX_FISH_PER_SWARM),
  'regrow.minMinutes': whole(minutes(systems.REGROWTH_DELAY.tree.minTicks)),
  'regrow.maxMinutes': whole(
    minutes(systems.REGROWTH_DELAY.tree.minTicks + systems.REGROWTH_DELAY.tree.spreadTicks),
  ),
  'regrow.mushroomMinMinutes': oneDecimal(minutes(systems.REGROWTH_DELAY.mushroom.minTicks)),
  'regrow.mushroomMaxMinutes': oneDecimal(
    minutes(systems.REGROWTH_DELAY.mushroom.minTicks + systems.REGROWTH_DELAY.mushroom.spreadTicks),
  ),
  'regrow.forestTrees': whole(systems.REGROWTH_FOREST_TREES),
  'regrow.roadHexes': whole(systems.REGROWTH_ROAD_FREE_RINGS),
  'regrow.inTen': whole((PERCENT - systems.REGROWTH_FAIL_PERCENT) / IN_TEN),
  'tree.growMinutes': whole(minutes(systems.TREE_GROWTH_PERIOD_TICKS)),
  'tool.uses': whole((base) => equipOf(base, 'tool_iron')?.uses),
  'tool.ironTrees': whole(ironToolTrees),
  'haul.carry': whole(components.CARRY_CAPACITY),
  'haul.crockeryDelivery': whole(components.CARRY_CAPACITY + systems.CROCKERY_BONUS_UNITS),
  'haul.groundStack': whole(systems.MAX_GROUND_STACK),
  'haul.minimumMax': whole(components.STORAGE_MINIMUM_MAX),
  'haul.handcart': whole((base) => vehicleOf(base, 'handcart')?.stockSlots),
  'haul.oxcart': whole((base) => vehicleOf(base, 'oxcart')?.stockSlots),
  'haul.caravan': whole((base) => vehicleOf(base, 'caravan')?.stockSlots),
  'haul.cartTopUp': whole(systems.CART_TOP_UP_REACH),
  'haul.pair': whole(systems.PAIR_UNITS),
  'haul.pairReach': whole(systems.PAIR_TOP_UP_REACH),
  'flag.radius': whole(components.DEFAULT_WORK_FLAG_RADIUS),
  'flag.diagonal': whole(diagonal(components.DEFAULT_WORK_FLAG_RADIUS)),
  'flag.hunter': whole(components.HUNTER_WORK_FLAG_RADIUS),
  'flag.fisher': whole(systems.FISH_SHORE_SEARCH_RADIUS),
  'flag.fisherDiagonal': whole(diagonal(systems.FISH_SHORE_SEARCH_RADIUS)),
  'flag.snap': whole(systems.WORK_FLAG_SNAP_MAX_RADIUS),
  'trade.stops': whole(TRADE_ROUTE_HOUSES),
  'trade.offerMaxAmount': whole(TRADE_OFFER_MAX_AMOUNT),
  'trade.offerMaxCount': whole(TRADE_OFFER_MAX_COUNT),
  'trade.offerMaxOpen': whole(TRADE_OFFER_MAX_OPEN),
  'trade.handsSeconds': oneDecimal((base) => {
    const clip = liftClipTicks(base);
    return clip === undefined ? undefined : seconds(clip);
  }),
  'trade.handcartSeconds': fixedOneDecimal((base) => cartLiftSeconds(base, 'handcart')),
  'trade.oxcartSeconds': fixedOneDecimal((base) => cartLiftSeconds(base, 'oxcart')),
  'trade.cartParLand': whole((base) => cartParRoute(base, DEFAULT_NODE_ROUGHNESS)),
  'trade.cartParRoad': whole((base) => cartParRoute(base, ROAD_RESISTANCE)),
  'market.merchants': whole((base) => bazaarCrewOf(base, JOB_TRADER)),
  'market.carriers': whole((base) => bazaarCrewOf(base, JOB_CARRIER)),
  'market.purse': whole((base) => bazaarOf(base)?.market?.purse),
  'market.pursePerPerson': whole((base) => bazaarOf(base)?.market?.pursePerPerson),
  'market.spoilsSoldier': whole((base) => bazaarOf(base)?.market?.spoils?.soldier),
  'market.spoilsCivilian': whole((base) => bazaarOf(base)?.market?.spoils?.civilian),
  'market.spoilsBuilding': whole((base) => bazaarOf(base)?.market?.spoils?.building),
  'market.spoilsHitpoints': whole(SPOILS_HITPOINTS),
  'market.spoilsWeakest': whole((base) => Math.min(...houseSpoils(base))),
  'market.spoilsStrongest': whole((base) => Math.max(...houseSpoils(base))),
  'market.spoilsHalf': whole((base) => {
    const spoils = bazaarOf(base)?.market?.spoils;
    return spoils === undefined ? undefined : spoils.depth / spoils.soldier;
  }),
  'market.buyPct': whole((base) => bazaarOf(base)?.market?.buyPct),
  'market.floorPct': whole((base) => bazaarOf(base)?.market?.sellFloorPct),
  'market.ceilingPct': whole((base) => bazaarOf(base)?.market?.buyCeilingPct),
  'market.recovery': duration((base) => bazaarOf(base)?.market?.recoverySeconds),
  'market.dealTime': duration((base) => bazaarOf(base)?.market?.dealSeconds),
  'market.talk': whole((base) => bazaarOf(base)?.market?.talkValue),
  'market.workReach': whole(systems.VISIT_WORK_REACH_NODES),
  'market.idleReach': whole(systems.VISIT_IDLE_REACH_NODES),
  'market.workRest': duration(seconds(systems.VISIT_WORK_REST_TICKS)),
  'market.idleRest': duration(seconds(systems.VISIT_IDLE_REST_TICKS)),
  ...workMinuteFacts('wood', 'collector_wood', (base) =>
    noviceWorkTicks(novicePieceSeconds(base, 'wood', 'collector_wood'), WOOD_YIELD_PER_NODE),
  ),
  ...workMinuteFacts('craft', 'collector_stone', (base) =>
    noviceWorkTicks(novicePieceSeconds(base, 'stone', 'collector_stone'), 1),
  ),
  ...workMinuteFacts('fish', 'fisher_general', (base) => noviceWorkTicks(fishSeconds(base), 1)),
  ...workMinuteFacts(
    'walk',
    'scout_general',
    () => (TICKS_PER_MINUTE * PERCENT) / systems.WALK_LESSON_PER_MINUTE,
  ),
  ...trackFacts('pick', 'collector_mushroom'),
  ...trackFacts('field', 'farmer_general'),
  ...trackFacts('workshop', 'smith_general'),
  ...trackFacts('build', 'builder_general'),
  ...trackFacts('haul', 'carrier_general'),
  'exp.carrySeconds': whole(seconds(systems.CARRIED_UNIT_WORK_TICKS)),
  'exp.firstWorkTimes': whole(systems.FIRST_WORK_WEIGHT / systems.LAST_WORK_WEIGHT),
  'exp.furtherInputPct': whole((systems.FURTHER_INPUT_LESSON_TENTHS * PERCENT) / systems.PIECE_LESSON_TENTHS),
  'exp.selfFilledPct': whole(
    (systems.SELF_FILLED_INPUT_LESSON_TENTHS * PERCENT) / systems.PIECE_LESSON_TENTHS,
  ),
  'exp.bakerPct': whole((base) => lessonPct(base, 'baker_general')),
  'exp.brewerPct': whole((base) => lessonPct(base, 'brewer_general')),
  'exp.breederPct': whole((base) => lessonPct(base, 'breeder_general')),
  'exp.masteryBonusUnits': oneDecimal(systems.MASTERY_BONUS_TENTHS / systems.OUTPUT_TENTHS_PER_UNIT),
  'exp.quotedPct': whole(QUOTED_EXPERIENCE_PCT),
  'exp.secondFishIn': whole(PERCENT / systems.SECOND_FISH_PCT_AT_FULL),
  'exp.animalFightPoints': whole(systems.ANIMAL_FIGHT_POINTS_LIMIT),
  'star.step': whole(STAR_TIER_STEP),
  'star.full': whole(STAR_FULL),
  'exp.carrierTrader': whole((base) => jobNeed(base, 'trader')),
  'exp.furnitureNeed': whole((base) => goodNeed(base, 'furniture')),
  'parchment.factor': oneDecimal((base) => {
    const pct = equipOf(base, PARCHMENT)?.experienceGainPct;
    return pct === undefined ? undefined : pct / PERCENT;
  }),
  'parchment.works': whole(parchmentWorks),
  'parchment.fight': whole(parchmentFightPoints),
  'parchment.pieces': oneDecimal((base) => parchmentToolShare(base, 1 / PERCENT)),
  'parchment.pacePct': whole((base) => parchmentToolShare(base, 1)),
  'parchment.fieldPct': whole((base) =>
    parchmentToolShare(base, systems.REAP_TOOL_BONUS_SHARE_PCT / PERCENT),
  ),
  'parchment.leather': whole((base) => recipeAmountOf(base, PARCHMENT, 'leather')),
  'cloak.wool': whole((base) => recipeAmountOf(base, 'desert_cloak', 'wool')),
  'cloak.works': whole((base) => goodNeed(base, 'desert_cloak')),
  'school.seats': whole((base) => buildingOf(base, 'school')?.schoolSize),
  'practice.factor': oneDecimal(PRACTISED_LEARNING_TIMES),
  'practice.withParchment': oneDecimal((base) => {
    const pct = equipOf(base, PARCHMENT)?.experienceGainPct;
    return pct === undefined ? undefined : (pct + systems.PRACTICE_GAIN_PCT) / PERCENT;
  }),
  'practice.courseSeconds': whole(seconds(systems.PRACTICE_COURSE_TICKS)),
  'practice.belowPct': whole(systems.PRACTICE_BELOW_PCT),
  'practice.atOnce': whole(systems.PRACTICE_FROM_WORK_AT_ONCE),
  'practice.seatsKeptFree': whole(systems.PRACTICE_SEATS_KEPT_FREE),
  'practice.idleSeconds': whole(seconds(systems.PRACTICE_IDLE_TICKS)),
  'barracks.seats': whole((base) => buildingOf(base, 'barracks')?.schoolSize),
  'barracks.drillSeconds': oneDecimal((base) => drillSeconds(base, systems.BARRACKS_DRILL_TICKS)),
  'barracks.gearStock': whole((base) => stockOf(base, 'barracks', 'sword_long')),
  'barracks.foodStock': whole((base) => stockOf(base, 'barracks', 'food_simple')),
  'barracks.coinStock': whole((base) => stockOf(base, 'barracks', 'coin')),
  'course.oreSeconds': oneDecimal((base) => courseSeconds(base, 'iron')),
  'course.tradeSeconds': oneDecimal((base) => {
    const points = systems.schoolCoursePoints(base.content, VIKING, 'job', JOB_JOINER, null);
    return points === undefined ? undefined : lessonSeconds(base, points);
  }),
  'course.shortSeconds': oneDecimal((base) => courseSeconds(base, 'armor_leather')),
  'course.commonSeconds': oneDecimal((base) => courseSeconds(base, 'bow_long')),
  'course.healSeconds': oneDecimal((base) => courseSeconds(base, 'potion_heal_big')),
  'course.handcartSeconds': oneDecimal((base) => courseSeconds(base, 'handcart')),
  'course.oxcartSeconds': oneDecimal((base) => courseSeconds(base, 'oxcart')),
  'course.shipSeconds': oneDecimal((base) => courseSeconds(base, 'ship_small')),
};

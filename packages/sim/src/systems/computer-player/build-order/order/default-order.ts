import { LATE_GAME_FROM_TICKS, LATE_LATE_GAME_SETTLERS, minutesToTicks } from '../../game-phase.js';
import type { BuildOrder, BuildOrderEntry, PlaceEntry, PlacementAffinity, StepHold } from './entries.js';
import { MILITARY_LINE } from './military-line.js';

/** How near a water-drinking workshop (the bakery, the brewery, the animal farm) a well must stand to
 *  serve it, in world-metric nodes (authored); a farther one gets another well beside the workshop. */
export const WELL_REACH_NODES = 12;

/** How near a brewery or a drying house its hive must stand to count as its honey source, in world-metric nodes
 *  (authored): wider than the well's reach, since the well entry serving the same brewery comes first in the
 *  list and takes the nearest room, and the carrier walks the little further for honey. */
const HIVE_REACH_NODES = 18;

/** How far a store's coverage reaches, in world-metric nodes (authored): well over a tower's, since a
 *  warehouse serves carriers rather than bows, and the base is a store too. */
const STORE_COVERAGE_RADIUS_NODES = 32;

/** The most homes the housing lane raises (owner ruling): about fourteen top-tier homes on a rich seat.
 *  The other archetypes cap it lower (`./seat-order.ts`), and the room their land holds lifts them up to
 *  it (`../ground/room.ts`): a bigger settlement makes a stronger player on every plan. */
export const HOUSING_HOMES_CAP = 14;

/** The two deposits a joinery or a smithy draws on, in the order its recipes weigh them. */
const WOOD_AND_IRON: readonly PlacementAffinity[] = [
  { kind: 'resource', good: 'wood' },
  { kind: 'resource', good: 'iron' },
];

/** The pottery fetches a unit of wood for every one of clay (measured: 25 and 24 % of the trips to it). */
const CLAY_AND_WOOD: readonly PlacementAffinity[] = [
  { kind: 'resource', good: 'mud' },
  { kind: 'resource', good: 'wood' },
];

const IRON_AND_WOOD: readonly PlacementAffinity[] = [
  { kind: 'resource', good: 'iron' },
  { kind: 'resource', good: 'wood' },
];

/** A well beside the first `building` with none in reach; the entry is skipped once every such building
 *  has one. `cap` only caps the seat's wells: one for the opening mill and bakeries and one for every
 *  other water-drinking building the order raises up to this step, counted as if the lines ran one after
 *  another, so it bounds the wells rather than matching the other lines' progress. */
function wellBeside(building: string, cap: number): PlaceEntry {
  return {
    kind: 'place',
    building: 'work_well_00',
    count: cap,
    near: [{ kind: 'building', id: building }],
    unlessWithin: { building, radius: WELL_REACH_NODES },
  };
}

/** The mason hut, by the stone its gatherers work. */
const MASON_HUT: PlaceEntry = {
  kind: 'place',
  building: 'work_mason_hut_00',
  count: 1,
  near: [{ kind: 'resource', good: 'stone' }],
};

/** The wells the seat may own when the bread line raises one beside its mill (authored): the mill's own,
 *  and one more the seat may own already out of the mill's reach. */
const OPENING_WELLS_CAP = 2;

/** The wells the seat may own when the first brewery gets one beside it (authored): those of the mill, the
 *  bakeries and the animal farm stand by then, seldom in the brewery's reach, and its one carrier fetches the
 *  water, the honey and the herbs of every bottle. */
const BREWERY_WELLS_CAP = 8;

/** The settlers one brewery keeps in mead (measured on magiczny_las and krwawa_rzeka): with the slower skill
 *  growth it brews 55-170 bottles an hour, 110 on average, an adult drinks 1.15 to 1.3 bottles an hour of
 *  the four-sip, seven-minute mead, and the seat counts its children too, about 1.11 settlers per adult, so
 *  a good brewery keeps about 150 settlers. Owner ruling: no more than three breweries. */
const SETTLERS_PER_BREWERY = 150;

const SECOND_BREWERY_FROM_SETTLERS = SETTLERS_PER_BREWERY;

const THIRD_BREWERY_FROM_SETTLERS = 2 * SETTLERS_PER_BREWERY;

/** Owner ruling: a rich seat bakes in about four upper bakeries, the third and fourth, like the breweries,
 *  once the people eat that much bread. Authored figures, sized to the eaters: magiczny_las seats count
 *  64-265 settlers at game minute 90, so by then the third stands on the grown seats, the fourth on the
 *  largest. */
const THIRD_BAKERY_FROM_SETTLERS = 150;

const FOURTH_BAKERY_FROM_SETTLERS = 220;

/** Owner ruling: the second joinery belongs to the late game. Authored figure: grown magiczny_las seats pass
 *  it at about game minute 75. */
const SECOND_JOINERY_FROM_SETTLERS = 105;

/** Owner ruling: one armory with two armourers and a porter lasts very long, so the second comes only in
 *  the late late game. */
const SECOND_ARMORY_FROM_SETTLERS = LATE_LATE_GAME_SETTLERS;

/** The herb huts a seat raises for its druids over those of its breweries or drying houses (authored): the
 *  draughts take one or two herbs each, and one hut with its first herbalist, about 65 herbs an hour, was
 *  seen to leave the brewery alone short of them. */
const DRUID_HERB_HUTS = 1;

/** The `count`th hive, beside `building`, unless one stands in its reach. */
function hiveBeside(building: string, count: number): PlaceEntry {
  return {
    kind: 'place',
    building: 'work_hive_00',
    count,
    near: [{ kind: 'building', id: building }],
    unlessWithin: { building, radius: HIVE_REACH_NODES },
  };
}

/** Herb huts, `count` in all, beside the breweries: a hut's herbs are about what one brewery or drying house
 *  uses (measured), so unlike the hive and the well neither shares one. Placed whatever the crews of those
 *  standing, whose herbalists beyond the first work only while herbs run short
 *  (`../../workforce/staffing-rows.ts`). */
function herbHuts(count: number): PlaceEntry {
  return {
    kind: 'place',
    building: 'work_herb_hut',
    count,
    near: [{ kind: 'building', id: 'work_brewery' }],
    ground: 'plantable',
    aheadOfCrews: true,
  };
}

/** The `count`th brewery beside the others once the seat counts `fromSettlers` settlers. */
export function laterBrewery(count: number, fromSettlers: number): PlaceEntry {
  return {
    kind: 'place',
    building: 'work_brewery',
    count,
    near: [{ kind: 'building', id: 'work_brewery' }],
    holdUntil: { kind: 'settlers', count: fromSettlers },
  };
}

export const SECOND_BREWERY = laterBrewery(2, SECOND_BREWERY_FROM_SETTLERS);

export const THIRD_BREWERY = laterBrewery(3, THIRD_BREWERY_FROM_SETTLERS);

/** `brewery`, then its herb hut beside the druids' own, and a hive and a well beside it unless theirs stand
 *  in reach. */
function withSupplies(brewery: PlaceEntry, wellCap: number): BuildOrderEntry[] {
  const { count } = brewery;
  return [
    brewery,
    { ...herbHuts(count + DRUID_HERB_HUTS), serves: { building: 'work_brewery', count } },
    hiveBeside('work_brewery', count),
    wellBeside('work_brewery', wellCap),
  ];
}

/** The `count`th drying house beside the others once the seat counts `fromSettlers` settlers, then its herb
 *  hut beside the druids' own, and a hive beside it unless one stands in reach. */
function dryingHouseWithSupplies(count: number, fromSettlers: number): BuildOrderEntry[] {
  return [
    {
      kind: 'place',
      building: 'work_drying_house',
      count,
      near: [{ kind: 'building', id: 'work_drying_house' }],
      holdUntil: { kind: 'settlers', count: fromSettlers },
    },
    {
      ...herbHuts(count + DRUID_HERB_HUTS),
      near: [{ kind: 'building', id: 'work_drying_house' }],
      serves: { building: 'work_drying_house', count },
    },
    hiveBeside('work_drying_house', count),
  ];
}

/** The seat makes the big healing potion. */
const BIG_POTION: StepHold = { kind: 'good', good: 'potion_heal_big' };

/** The top pottery stands: it alone makes the crockery the potions take. */
const TOP_POTTERY: StepHold = { kind: 'built', building: 'work_pottery_02' };

/** The coiner has learned the amulets: the strength and the defence amulet share one discovery threshold. */
const AMULETS: StepHold = { kind: 'good', good: 'amulet_strength' };

/** Owner ruling: food first, then the people, then the weapons and the joiner, and only then the special
 *  paths: the gold gatherer and the first mint wait until the upper bakery, the brewery (or the drying
 *  house), the upper smithy and the upper joinery stand. A building the seat can never raise (the smithy of
 *  a seat without iron, the brewery of a nation without mead) drops out of the wait. */
export const AFTER_FOOD_AND_ARMS: StepHold = {
  kind: 'all',
  holds: [
    { kind: 'built', building: 'work_bakery_01' },
    { kind: 'built', building: 'work_brewery' },
    { kind: 'built', building: 'work_drying_house' },
    { kind: 'built', building: 'work_smithy_01' },
    { kind: 'built', building: 'work_joinery_01' },
  ],
};

/** The same order kept on the first tiers: what the druids' herb hut and mushrooms wait for, since each
 *  druid's brews take a long training. Authored: he brews 15 batches before his first draught, seen to take
 *  15-25 game minutes on magiczny_las and krwawa_rzeka, so a line waiting for the upper tiers has nothing
 *  for the army when the peace ends. */
export const AFTER_FIRST_FOOD_AND_ARMS: StepHold = {
  kind: 'all',
  holds: [
    { kind: 'built', building: 'work_bakery_00' },
    { kind: 'built', building: 'work_brewery' },
    { kind: 'built', building: 'work_drying_house' },
    { kind: 'built', building: 'work_smithy_00' },
    { kind: 'built', building: 'work_joinery_00' },
  ],
};

/** What the druid's hut waits for: his training oil takes no herbs, so the brewery loses nothing to him, and
 *  waiting for it and the smithy too kept the hut up to half an hour behind his trade. Authored. */
const AFTER_FIRST_BREAD_AND_TOOLS: StepHold = {
  kind: 'all',
  holds: [
    { kind: 'built', building: 'work_bakery_00' },
    { kind: 'built', building: 'work_joinery_00' },
  ],
};

/** The homes every seat's opening raises (owner ruling): a roomy or rich seat raises more on top. */
const OPENING_HOMES = 3;

/** From when the mason hut's marble tier stops giving way (authored): with the slower growth one of the core
 *  buildings stays due for an hour on krwawa_rzeka, and the upper bakery, the druids' brews and the mint all
 *  wait on the tiles and marble. */
const MATERIAL_TIERS_FROM_TICKS = minutesToTicks(40);

/**
 * When the mason hut goes up a tier (owner ruling: the mill, the bakery, the homes, the joinery, the animal
 * farm, the well and the tailor come before it, since the marble only that tier makes goes into later
 * buildings and an early upgrade takes the builders from the core). The upgrade gives way only while one of
 * those is ready to be placed and has no site yet, so it follows right behind them rather than waiting for a
 * building that takes tiles; a step of another line already wanting tiles or marble, as the upper bakery once
 * the baker has learned its candy, lets it go at once, and so does the clock at {@link
 * MATERIAL_TIERS_FROM_TICKS}. The tier unlocks only with the marble discovery.
 */
export const MATERIAL_TIERS_DUE: StepHold = {
  kind: 'any',
  holds: [
    {
      kind: 'noneDue',
      buildings: [
        'home_level_00',
        'work_mill_00',
        'work_well_00',
        'work_bakery_00',
        'work_joinery_00',
        'work_animal_farm',
        'work_tailor_00',
      ],
    },
    { kind: 'wanted', good: 'tile' },
    { kind: 'wanted', good: 'ornament' },
    { kind: 'tick', tick: MATERIAL_TIERS_FROM_TICKS },
  ],
};

/** The mason hut's marble tier, the last step of the materials line. */
export const UPPER_MASON_HUT: BuildOrderEntry = {
  kind: 'upgrade',
  building: 'work_mason_hut_01',
  count: 1,
  holdUntil: MATERIAL_TIERS_DUE,
};

/** The pottery straight up to its top tier, right behind the bread, waiting on no core building: its
 *  crockery adds one food to each delivery into a home. Measured on seven maps under a 60-minute peace
 *  against the mason hut's hold, with a piece serving 20 deliveries: a tenth more food and births by game
 *  minute 60. */
const EARLY_CROCKERY: readonly BuildOrderEntry[] = [
  { kind: 'upgrade', building: 'work_pottery_01', count: 1, firstRank: true },
  { kind: 'upgrade', building: 'work_pottery_02', count: 1, lockPasses: true, firstRank: true },
];

/** Druid huts up to `count`, beside the ones standing. */
export function druidHuts(count: number): PlaceEntry {
  return {
    kind: 'place',
    building: 'work_druid_01',
    count,
    near: [{ kind: 'building', id: 'work_druid_01' }],
    needsResources: ['mushroom'],
  };
}

/** The druid huts after the first, once the seat makes the big healing potion. */
const POTION_HUTS: StepHold = { kind: 'all', holds: [BIG_POTION, TOP_POTTERY] };

export const FIRST_UPPER_DRUID_HUT: BuildOrderEntry = {
  kind: 'upgrade',
  building: 'work_druid_01',
  count: 1,
};

const SECOND_DRUID_HUTS: BuildOrderEntry = { ...druidHuts(2), holdUntil: POTION_HUTS };

export const FOURTH_DRUID_HUTS: BuildOrderEntry = { ...druidHuts(4), holdUntil: POTION_HUTS };

/** The herb hut growing for the druids, beside their hut: it goes up with it, since herbs take long to grow
 *  and the first draughts are brewed as soon as the druid has learned them. */
const DRUID_HERB_HUT: BuildOrderEntry = {
  ...herbHuts(1 + DRUID_HERB_HUTS),
  near: [{ kind: 'building', id: 'work_druid_00' }],
  needsResources: ['mushroom'],
};

/** Owner ruling: by the rally flag, so its priests bless the army waiting there; beside the barracks while the
 *  seat keeps no flag. It goes up over the site pace once the druids' steps before it stand, since the army it
 *  serves is growing by then. */
export const TEMPLE: BuildOrderEntry = {
  kind: 'place',
  building: 'work_temple',
  count: 1,
  near: [{ kind: 'rallyFlag' }],
  needsResources: ['mushroom'],
  atUnlock: true,
};

/** Owner ruling: from the late game a seat with room raises a second top pottery once its druid huts are
 *  placed, since one crockery potter cannot keep their potions in crockery; a cramped seat, one with no
 *  room, one without the druids and an easy seat keep to one (`./seat-order.ts`, `../../difficulty.ts`). */
export const SECOND_TOP_POTTERY: BuildOrderEntry = {
  kind: 'place',
  building: 'work_pottery_02',
  count: 2,
  near: CLAY_AND_WOOD,
  holdUntil: { kind: 'tick', tick: LATE_GAME_FROM_TICKS },
};

/** Mints up to `count`, by the gold. */
function mints(count: number): PlaceEntry {
  return {
    kind: 'place',
    building: 'work_coin_mint',
    count,
    near: [{ kind: 'resource', good: 'gold' }],
    needsResources: ['gold'],
  };
}

export const FIRST_MINT: PlaceEntry = {
  ...mints(1),
  holdUntil: AFTER_FOOD_AND_ARMS,
};

/** The second and third mint; a seat with little gold keeps to the first (`./seat-order.ts`). */
export const LATER_MINTS: readonly BuildOrderEntry[] = [{ ...mints(2), holdUntil: AMULETS }, mints(3)];

/** The second to fourth upper smithy, plate and mail arming the army; a seat with little iron forges its
 *  weapons in two (`./seat-order.ts`). Owner ruling: on an iron-rich seat the army wears plate and mail, so
 *  all three come as soon as the smith learns them, one step not behind the crews of those standing, which
 *  never waits for one copy's site to finish before placing the next. */
export const LATE_SMITHIES: readonly BuildOrderEntry[] = [
  { kind: 'place', building: 'work_smithy_01', count: 4, near: IRON_AND_WOOD, aheadOfCrews: true },
];

/** Owner ruling: a seat with room opens on four or five lower-tier homes, so more of its couples have
 *  children from the start; a cramped seat keeps to the first three (`./seat-order.ts`). */
export const ROOMY_OPENING_HOMES: BuildOrderEntry = { kind: 'place', building: 'home_level_00', count: 4 };

/** Owner ruling: a rich seat (room, iron and gold to spare) opens on five homes, ends on six upper smithies,
 *  about four upper bakeries and four mints; every other archetype leaves these steps out
 *  (`./seat-order.ts`). */
const RICH_OPENING_HOMES: BuildOrderEntry = { kind: 'place', building: 'home_level_00', count: 5 };

const RICH_SMITHIES: readonly BuildOrderEntry[] = [
  { kind: 'place', building: 'work_smithy_01', count: 5, near: [{ kind: 'resource', good: 'iron' }] },
  { kind: 'place', building: 'work_smithy_01', count: 6, near: [{ kind: 'resource', good: 'iron' }] },
];

const RICH_MINT: BuildOrderEntry = mints(4);

const RICH_BAKERIES: readonly BuildOrderEntry[] = [
  {
    kind: 'place',
    building: 'work_bakery_00',
    count: 3,
    near: [{ kind: 'building', id: 'work_mill_00' }],
    holdUntil: { kind: 'settlers', count: THIRD_BAKERY_FROM_SETTLERS },
  },
  // Counted after every other water drinker the order raises, the last druid well's 17 included.
  wellBeside('work_bakery_00', 18),
  { kind: 'upgrade', building: 'work_bakery_01', count: 3 },
  {
    kind: 'place',
    building: 'work_bakery_00',
    count: 4,
    near: [{ kind: 'building', id: 'work_mill_00' }],
    holdUntil: { kind: 'settlers', count: FOURTH_BAKERY_FROM_SETTLERS },
  },
  wellBeside('work_bakery_00', 19),
  { kind: 'upgrade', building: 'work_bakery_01', count: 4 },
];

export const RICH_STEPS: readonly BuildOrderEntry[] = [
  RICH_OPENING_HOMES,
  ...RICH_SMITHIES,
  ...RICH_BAKERIES,
  RICH_MINT,
];

/** Owner ruling: an iron-poor seat arms with tunics and wants many of them fast, so its second tailor follows
 *  right behind the first, not waiting for that one's crew; an iron-rich one sews leather and boots at one
 *  tailor until the upper tier stands (`./seat-order.ts`). Authored: waiting for the first tailor's crew, the
 *  second then waited for a free site behind every line raising a building the seat lacked, to game minute
 *  55-80 on krwawa_rzeka. */
export const EARLY_SECOND_TAILOR: BuildOrderEntry = {
  kind: 'place',
  building: 'work_tailor_00',
  count: 2,
  near: [
    { kind: 'building', id: 'work_tailor_00' },
    { kind: 'building', id: 'work_animal_farm' },
  ],
  aheadOfCrews: true,
  onlyWhen: 'cloth',
};

/** Owner ruling: a seat dressing its army in tunics runs two upper tailors, two of the four tailors on
 *  shoes and two on tunics (`workforce/craft-plans.ts`), and upgrades both as soon as the sewer learns the
 *  wool armour: one step ahead of the single upgrade, so the second never waits for the first one's site. */
export const SECOND_UPPER_TAILOR: BuildOrderEntry = {
  kind: 'upgrade',
  building: 'work_tailor_01',
  count: 2,
  onlyWhen: 'cloth',
};

export const ANIMAL_FARM: PlaceEntry = {
  kind: 'place',
  building: 'work_animal_farm',
  count: 1,
  near: [
    { kind: 'building', id: 'work_farm_00' },
    { kind: 'building', id: 'work_well_00' },
  ],
  onlyWhen: 'livestock',
};

/** Owner ruling: a tunic seat raises its second animal farm, its breeders split as the first's, early and
 *  without waiting for the first one's crew: the tailors dressing the army want its leather and wool, and
 *  its meat feeds the opening. It is a step of the bread line, so the clothing line's tailors never wait
 *  behind it. */
export const SECOND_ANIMAL_FARM: BuildOrderEntry = {
  kind: 'place',
  building: 'work_animal_farm',
  count: 2,
  near: [
    { kind: 'building', id: 'work_animal_farm' },
    { kind: 'building', id: 'work_farm_00' },
  ],
  aheadOfCrews: true,
  onlyWhen: 'livestock',
};

/** A well beside the second animal farm when the first one's stands out of reach; its cap counts every
 *  water drinker the lines raise before the late druid huts. */
export const SECOND_ANIMAL_FARM_WELL: BuildOrderEntry = wellBeside('work_animal_farm', 12);

export const FIRST_BAKERY: Extract<BuildOrderEntry, { kind: 'place' }> = {
  kind: 'place',
  building: 'work_bakery_00',
  count: 1,
  near: [
    { kind: 'building', id: 'work_mill_00' },
    { kind: 'building', id: 'work_well_00' },
  ],
  atUnlock: true,
};

/** Owner ruling: a second bakery where the seat has room; a cramped seat caps this at one
 *  (`./seat-order.ts`). It waits for the first one's baker like every copy (`../steps/holds.ts`). */
export const SECOND_BAKERY: BuildOrderEntry = {
  kind: 'place',
  building: 'work_bakery_00',
  count: 2,
  near: [{ kind: 'building', id: 'work_mill_00' }],
  firstRankWhileHungry: true,
};

/** The grain farm. Every bakery, brewery and animal farm downstream waits on its grain, so each of their
 *  lines opens on it, met by whichever line raised it, and holds until it stands. Owner ruling: it takes a
 *  large free area, since the animal farm, the mill, two bakeries and a well follow beside it and a short
 *  chain helps a lot. */
const GRAIN_FARM: BuildOrderEntry = {
  kind: 'place',
  building: 'work_farm_00',
  count: 1,
  ground: 'plantable',
  essential: true,
  room: ['work_animal_farm', 'work_mill_00', 'work_bakery_00', 'work_bakery_00', 'work_well_00'],
};

/** Owner ruling: the iron gatherer who climbs the smithy tree starts in game minute 15-30, once the
 *  opening's clay and stone gatherers have earned the potter and the mason. */
export const IRON_CLIMB_FROM_TICKS = minutesToTicks(15);

/** Owner ruling: the mushroom gatherer who earns the herbalist's trade starts in game minute 25-40. */
export const MUSHROOMS_FROM_TICKS = minutesToTicks(25);

/** Owner ruling: no herb hut before the bakery, so the gatherer who earns its trade waits for one too. */
const FIRST_BAKERY_STANDS: StepHold = { kind: 'built', building: 'work_bakery_00' };

/** The clay and the stone the seat stores before its clay gatherer and its second stone gatherer go back to the
 *  builders (authored): an opening runs short of builders, not of these. Two or three men built on
 *  wyspa_lupiezcow to game minute 24 beside 13-16 clay and up to 28 stone in piles, and on
 *  battle_for_the_four_hills_multiplayer one clay gatherer piled up 45-90 by minute 60. */
const CLAY_STOCKED = 12;
const SECOND_STONE_STOCKED = 10;

/** The mushrooms the seat stores before its gatherers stop (owner ruling: they piled up to 199-306 by game
 *  minute 110 on magiczny_las): every druid shelf the healing line raises full, six huts of ten. */
const MUSHROOMS_STOCKED = 60;

/** The gold gatherer who earns the coiner starts with the iron climb (authored): the mint's bill waits on
 *  the tile and marble tiers anyway, which stand around then on magiczny_las. */
export const GOLD_FROM_TICKS = IRON_CLIMB_FROM_TICKS;

export const GOLD_GATHERER: Extract<BuildOrderEntry, { kind: 'collector' }> = {
  kind: 'collector',
  good: 'gold',
  fromTick: GOLD_FROM_TICKS,
  holdUntil: AFTER_FOOD_AND_ARMS,
};

/** The tools joinery's third tier, for the carriers' handcarts (`workforce/craft-plans.ts`). */
export const HANDCART_JOINERY: BuildOrderEntry = {
  kind: 'upgrade',
  building: 'work_joinery_02',
  count: 1,
  belowTier: 'work_joinery_03',
};

/** The brewery line of a nation that makes no mead (owner ruling): it makes spices of honey and herbs
 *  in its place, one drying house for as many settlers as a brewery serves, each with a herb hut of its own and
 *  a hive in reach. The drying house opens with the dryer's trade, which a herbalist earns, and the
 *  herbalist's with a mushroom gatherer's. */
export const SPICE_LINE_STEPS: readonly BuildOrderEntry[] = [
  {
    kind: 'collector',
    good: 'mushroom',
    fromTick: MUSHROOMS_FROM_TICKS,
    holdUntil: FIRST_BAKERY_STANDS,
    stockedAt: MUSHROOMS_STOCKED,
  },
  {
    ...herbHuts(1),
    near: [{ kind: 'building', id: 'work_well_00' }],
    room: ['work_drying_house', 'work_hive_00'],
    firstRank: true,
  },
  {
    kind: 'place',
    building: 'work_drying_house',
    count: 1,
    near: [{ kind: 'building', id: 'work_herb_hut' }],
    firstRank: true,
  },
  {
    kind: 'place',
    building: 'work_hive_00',
    count: 1,
    near: [{ kind: 'building', id: 'work_drying_house' }],
    firstRank: true,
  },
  ...dryingHouseWithSupplies(2, SECOND_BREWERY_FROM_SETTLERS),
  ...dryingHouseWithSupplies(3, THIRD_BREWERY_FROM_SETTLERS),
];

/**
 * Authored: the build order is a plan, not extracted data. A placement charges the merged bill of its
 * whole tier chain, so the executor holds a line's step until every good of that bill is gathered, made
 * by a building the seat owns, or in store; within a line, the steps keep the order the materials and
 * the workshops they feed come in. Its `_01` workshop steps build straight to that tier because the
 * extracted `jobEnablesHouse` rows enable each tier as a separately placeable house type. The weapon shops
 * have a line of their own rather than a place in a late tail, since the garrison rung publishes only the
 * classes it can arm right now.
 */
export const DEFAULT_BUILD_ORDER: BuildOrder = {
  lines: [
    {
      id: 'opening',
      steps: [
        // Owner ruling: a seat opens on one wood, one clay and one stone gatherer, the opening hunter and
        // the farmer beside them. The clay and stone gatherers earn the potter and the mason.
        { kind: 'collector', good: 'wood' },
        { kind: 'collector', good: 'mud', stockedAt: CLAY_STOCKED },
        { kind: 'collector', good: 'stone' },
        GRAIN_FARM,
        // Owner ruling: farm, then potter and mason, then mill, then bakery, then the rest. The pottery and
        // the mason hut go up the moment they unlock, ahead of the mill: the school's bill takes the
        // potter's bricks and the mason's pillars, and every later bill waits on them. While locked they
        // are passed over, so the opening homes rise meanwhile.
        {
          kind: 'place',
          building: 'work_pottery_00',
          count: 1,
          near: CLAY_AND_WOOD,
          atUnlock: true,
          lockPasses: true,
        },
        { ...MASON_HUT, atUnlock: true, lockPasses: true },
        { kind: 'place', building: 'home_level_00', count: OPENING_HOMES },
        ROOMY_OPENING_HOMES,
        RICH_OPENING_HOMES,
        // Owner ruling: the school once the pottery stands, never before it, a core building, so every
        // trade discovered from here on is taught there rather than earned again by work. It has no
        // production ties, so it stands among the homes and leaves the farm's ground to its chain.
        {
          kind: 'place',
          building: 'school',
          count: 1,
          holdUntil: { kind: 'built', building: 'work_pottery_00' },
          amongHomes: true,
          core: true,
        },
        // Owner ruling: a second stone gatherer within the first 10-15 game minutes, since the roads and
        // the mason eat the most stone. He builds while stone enough lies about.
        { kind: 'collector', good: 'stone', count: 2, stockedAt: SECOND_STONE_STOCKED },
        // Owner ruling: the homes grow with the women, since their family slots bound the daughters. The
        // lane opens behind the pottery, school and mason, so the first upgrades find bricks and pillars,
        // and earlier on a food-rich seat (`../steps/housing.ts`).
        { kind: 'housing', building: 'home_level_00', count: HOUSING_HOMES_CAP },
      ],
    },
    {
      id: 'bread',
      steps: [
        GRAIN_FARM,
        // Owner ruling: the mill, and then the bakery, goes up the moment it unlocks, on every map.
        {
          kind: 'place',
          building: 'work_mill_00',
          count: 1,
          near: [{ kind: 'building', id: 'work_farm_00' }],
          atUnlock: true,
        },
        // The bakery's bill takes a pillar, so a mason hut the opening has not raised yet goes up with the
        // mill, ahead of the well, and its mason has the pillar made by the time the bakery's site opens.
        // It unlocks with the mason's trade, which the bakery's unlock also asks, and is passed over while
        // that is locked.
        { ...MASON_HUT, atUnlock: true, lockPasses: true },
        // Owner ruling: bread is the food the seat runs short of first, and little food means few children,
        // so one bakery follows the mill at once. Its well goes up first, beside the mill, while the baker
        // is still being earned, so it stands when the bakery does; a mill with a well in reach, or with no
        // room for one, passes it over. The cap counts a far well the seat may already own.
        { ...wellBeside('work_mill_00', OPENING_WELLS_CAP), atUnlock: true },
        FIRST_BAKERY,
        // A seat dressing its army in tunics only (`./seat-order.ts`).
        SECOND_ANIMAL_FARM,
        SECOND_ANIMAL_FARM_WELL,
        SECOND_BAKERY,
        // Every bakery drinks water like the brewery: one standing beyond a well's reach gets a well
        // beside it.
        wellBeside('work_bakery_00', 7),
        // Owner ruling: the adults live on mead and the bread feeds the children, so one upper-tier bakery
        // supplies a large village; the seat upgrades the bakeries it has and fills their crews before it
        // raises a third, and only a rich seat raises one.
        { kind: 'upgrade', building: 'work_bakery_01', count: 1 },
        { kind: 'upgrade', building: 'work_bakery_01', count: 2 },
        ...RICH_BAKERIES,
      ],
    },
    {
      id: 'homes',
      steps: [
        // From the late game the warehouses run as a lane, one site out of the four the late game opens
        // (authored): a warehouse wherever a workshop or a work flag stands beyond every store's reach, so
        // the smithies unload nearby and the ore piled at the mines gets carried in.
        {
          kind: 'storeCoverage',
          building: 'stock_02',
          radius: STORE_COVERAGE_RADIUS_NODES,
          lane: true,
          fromTick: LATE_GAME_FROM_TICKS,
        },
      ],
    },
    {
      id: 'materials',
      // Tiles and marble come only from these tiers, and homes, the armory, the upper bakeries and druids and
      // the mint all wait on them. Crockery comes only from the top pottery, which unlocks once the potter
      // has learned it.
      steps: [...EARLY_CROCKERY, UPPER_MASON_HUT],
    },
    {
      id: 'brewery',
      steps: [
        GRAIN_FARM,
        // The brewery brews with herbs and unlocks with the herbalist's trade, which a mushroom gatherer
        // earns while the baker earns the brewer's.
        {
          kind: 'collector',
          good: 'mushroom',
          fromTick: MUSHROOMS_FROM_TICKS,
          holdUntil: FIRST_BAKERY_STANDS,
          stockedAt: MUSHROOMS_STOCKED,
        },
        // Owner ruling: the first brewery, with its hive and well, ranks with the bakery and goes up the
        // moment it unlocks, since mead speeds the whole economy. Its herb hut goes up first, so herbs grow
        // while the brewery's site rises, with room left beside it for the brewery, its hive and a well: the
        // brewery's one carrier fetches all three of a bottle's inputs, so the shorter his rounds the more
        // it brews. The brewery brews nothing without honey, so the hive is raised while its site rises.
        {
          ...herbHuts(1),
          near: [{ kind: 'building', id: 'work_well_00' }],
          room: ['work_brewery', 'work_hive_00', 'work_well_00'],
          firstRank: true,
        },
        {
          kind: 'place',
          building: 'work_brewery',
          count: 1,
          near: [{ kind: 'building', id: 'work_herb_hut' }],
          firstRank: true,
        },
        {
          kind: 'place',
          building: 'work_hive_00',
          count: 1,
          near: [{ kind: 'building', id: 'work_brewery' }],
          firstRank: true,
        },
        { ...wellBeside('work_brewery', BREWERY_WELLS_CAP), firstRank: true },
        // Beside the first with a herb hut of its own, sharing its hive and well when they stand in reach;
        // a second hive and well beside it otherwise. The third, the last, beside the first two the same way.
        ...withSupplies(SECOND_BREWERY, 8),
        ...withSupplies(THIRD_BREWERY, 11),
      ],
    },
    {
      id: 'clothing',
      steps: [
        GRAIN_FARM,
        // Owner ruling: the animal farm and the tailors wait while the seat owns no pair of sheep or cattle.
        ANIMAL_FARM,
        // Its turn at a free site does not wait for the animal farm to stand: the hunter who earns the breeder
        // earns the sewer too, and his leather boots the seat's first men. Ahead of the farm it cost the seat a
        // tenth of its food at game minute 30 (measured on four maps).
        {
          kind: 'place',
          building: 'work_tailor_00',
          count: 1,
          near: [
            { kind: 'building', id: 'work_animal_farm' },
            { kind: 'building', id: 'work_farm_00' },
          ],
          onlyWhen: 'cloth',
          firstRank: true,
        },
        // The upper tier wants wool armour, which only a sewer working the lower tier learns to make. A seat
        // dressing its army in tunics only raises and upgrades both its tailors first (`./seat-order.ts`).
        EARLY_SECOND_TAILOR,
        // The animal farm drinks water like the brewery, so it gets a well beside it when none stands in
        // reach. Behind the tailor: as one more well it wins no free site from the workshops the seat lacks,
        // and ahead of him it held the first shoes back past game minute 55 on wyspa_egejska.
        wellBeside('work_animal_farm', 3),
        SECOND_UPPER_TAILOR,
        { kind: 'upgrade', building: 'work_tailor_01', count: 1, onlyWhen: 'cloth' },
        // The second tailor, counted with the upgraded one, so this adds one building: the upper tier
        // outright once the seat sources it (`../supply/direct-tier.ts`), else the small tailor as a
        // shoemaker.
        {
          kind: 'place',
          building: 'work_tailor_00',
          count: 2,
          near: [{ kind: 'building', id: 'work_tailor_01' }],
          onlyWhen: 'cloth',
        },
      ],
    },
    {
      id: 'tools',
      // The joinery works iron tools out of wood and iron: it stands between its two deposits, so its
      // carrier never walks far. The top-tier joineries of the military line work ships and catapults
      // first, so they neither meet this line's steps nor its upgrade, but on a seat with no room to grow
      // (`./seat-order.ts`).
      steps: [
        // The lower tier first: the furniture its upper tier wants is learned at it.
        {
          kind: 'place',
          building: 'work_joinery_00',
          count: 1,
          near: WOOD_AND_IRON,
          belowTier: 'work_joinery_03',
        },
        { kind: 'upgrade', building: 'work_joinery_01', count: 1, belowTier: 'work_joinery_03' },
        HANDCART_JOINERY,
        // Owner ruling: one joinery falls behind the handcarts, tools and furniture of a grown seat, so a
        // second follows, at the highest tier the seat sources and lifted to the first one's; a seat
        // short of ground keeps to one (`./seat-order.ts`).
        {
          kind: 'place',
          building: 'work_joinery_00',
          count: 2,
          near: WOOD_AND_IRON,
          belowTier: 'work_joinery_03',
          holdUntil: { kind: 'settlers', count: SECOND_JOINERY_FROM_SETTLERS },
          yieldsRoom: true,
        },
        { kind: 'upgrade', building: 'work_joinery_01', count: 2, belowTier: 'work_joinery_03' },
        { kind: 'upgrade', building: 'work_joinery_02', count: 2, belowTier: 'work_joinery_03' },
      ],
    },
    {
      id: 'weapons',
      // The smithy works its wares out of iron and wood, so it stands between the two deposits.
      // Its lower tier first: mail and plate, which its upper tier wants, are learned there.
      steps: [
        // Owner ruling: from game minute 15-30 an iron gatherer climbs the smithy tree, his iron making him
        // the first smith; the joinery's iron tools and the smithies take his ore.
        { kind: 'collector', good: 'iron', fromTick: IRON_CLIMB_FROM_TICKS },
        { kind: 'place', building: 'work_smithy_00', count: 1, near: IRON_AND_WOOD },
        { kind: 'upgrade', building: 'work_smithy_01', count: 1 },
        // Owner ruling: on a seat with iron the upper smithies' mail and plate arm the army, so once the
        // smith has learned them (the upper tier is enabled by that discovery) more upper smithies follow,
        // up to four, six on a rich seat; a seat with little iron stops at two, and one without iron in
        // reach raises none (`./seat-order.ts`). Up to the fourth they go up at once, the rich seat's fifth
        // and sixth each wait for the crews of those standing (`../steps/holds.ts`).
        ...LATE_SMITHIES,
        { kind: 'place', building: 'work_smithy_01', count: 2, near: IRON_AND_WOOD, aheadOfCrews: true },
        ...RICH_SMITHIES,
      ],
    },
    {
      id: 'armory',
      // Owner ruling: the armourer's workshop right after the first smithy, not behind the smithy's upgrade.
      // It turns wood into bows and spear shafts, so it stands by the wood like the joinery; its lower tier
      // first, where the long bow its upper tier wants is learned. A seat without iron raises no smithy,
      // which lets its armory go up at once.
      steps: [
        {
          kind: 'place',
          building: 'work_armory_00',
          count: 1,
          near: [{ kind: 'resource', good: 'wood' }],
          holdUntil: { kind: 'built', building: 'work_smithy_00' },
        },
        { kind: 'upgrade', building: 'work_armory_01', count: 1 },
        // The late late game runs out of long bows.
        {
          kind: 'place',
          building: 'work_armory_01',
          count: 2,
          near: [{ kind: 'resource', good: 'wood' }],
          holdUntil: { kind: 'settlers', count: SECOND_ARMORY_FROM_SETTLERS },
        },
      ],
    },
    MILITARY_LINE,
    {
      id: 'healing',
      // The big potion takes herbs, mushrooms and the top pottery's crockery, and the temple waits on the
      // druids' oil, so all of it stands only where the map holds mushrooms.
      // Owner ruling: one mushroom gatherer until potions are made in volume. The brewery line's gatherer
      // and herb hut usually meet these first steps long before the food and arms stand.
      steps: [
        {
          kind: 'collector',
          good: 'mushroom',
          fromTick: MUSHROOMS_FROM_TICKS,
          holdUntil: AFTER_FIRST_FOOD_AND_ARMS,
          stockedAt: MUSHROOMS_STOCKED,
        },
        // The herb hut comes first, beside a well, so its herbs are growing when the druids it draws beside
        // it stand; the brewery's hut stands in for it where the seat brews.
        {
          kind: 'place',
          building: 'work_herb_hut',
          count: 1,
          near: [{ kind: 'building', id: 'work_well_00' }],
          ground: 'plantable',
          needsResources: ['mushroom'],
          holdUntil: AFTER_FIRST_FOOD_AND_ARMS,
        },
        // Owner ruling: every nation's own brews are a focus of its seat, so once the first bread and tools
        // stand the druid's hut goes up the moment his trade is earned, and the builders raise it ahead of
        // their other sites (`../steps/food-first.ts`). The upper tier opens once he has learned the big
        // healing potion at the lower one.
        {
          kind: 'place',
          building: 'work_druid_00',
          count: 1,
          near: [{ kind: 'building', id: 'work_herb_hut' }],
          needsResources: ['mushroom'],
          holdUntil: AFTER_FIRST_BREAD_AND_TOOLS,
          atUnlock: true,
        },
        DRUID_HERB_HUT,
        { kind: 'upgrade', building: 'work_druid_01', count: 1 },
        // The druids brew with water: each druid step is followed by a well beside the hut with none in
        // reach.
        wellBeside('work_druid_01', 5),
        TEMPLE,
        // Owner ruling: one druid until he has learned the big healing potion. The huts after him brew in
        // volume, so they wait for the top pottery's crockery too, with a second mushroom gatherer to feed
        // them once they stand.
        SECOND_DRUID_HUTS,
        { kind: 'collector', good: 'mushroom', count: 2, stockedAt: MUSHROOMS_STOCKED },
        wellBeside('work_druid_01', 10),
        FOURTH_DRUID_HUTS,
        wellBeside('work_druid_01', 13),
        { ...druidHuts(6), holdUntil: POTION_HUTS },
        wellBeside('work_druid_01', 17),
        SECOND_TOP_POTTERY,
      ],
    },
    {
      id: 'brews',
      // The first upper hut, the healing line's own step, in a line where nothing else rises, on a seat fond of
      // its special goods alone (`../../difficulty.ts`): behind a herb hut or a well still rising in the healing
      // line it gave up its turn, and trained druids were seen to stand idle beside it for eleven game minutes.
      steps: [FIRST_UPPER_DRUID_HUT],
    },
    {
      id: 'coins',
      // Owner ruling: one mint early enough to earn experience, since the coiner learns the amulets the
      // big potion also wants; never two at once as the first. Once he has learned the amulets, the late
      // game's move into high-end equipment, two more follow (a rich seat's three), each waiting for the
      // crews of those standing (`../steps/holds.ts`). The gold gatherer and the first mint wait for the
      // upper food and arms.
      steps: [GOLD_GATHERER, FIRST_MINT, ...LATER_MINTS, RICH_MINT],
    },
  ],
  // Owner ruling: the economy first. The opening, so the farm, the first homes and the material workshops
  // take the first sites; then bread, drink, the tools (the handcarts matter a great deal), clothing (boots
  // speed every trade up; a seat dressing its army in tunics raises it ahead of the tools,
  // `./seat-order.ts`) and the first smithy steps; then the army the garrison waits on, the mint and the
  // druids, whose first steps also wait for the food and arms to stand ({@link AFTER_FOOD_AND_ARMS},
  // {@link AFTER_FIRST_FOOD_AND_ARMS}). The materials stand behind the bread for the pottery's crockery
  // ({@link EARLY_CROCKERY}, measured); their marble tier waits by its own hold ({@link MATERIAL_TIERS_DUE}).
  // The homes line holds only lanes.
  priority: [
    'opening',
    'bread',
    'materials',
    'brewery',
    'tools',
    'clothing',
    'weapons',
    'armory',
    'military',
    'coins',
    'healing',
    'homes',
  ],
};

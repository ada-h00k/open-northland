import type { EconomicSide } from '../../../../components/index.js';
import { seatNation } from '../../../../components/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import type { World } from '../../../../ecs/world.js';
import type { SystemContext } from '../../../context.js';
import { MID_GAME_FROM_TICKS } from '../../game-phase.js';
import { HUNTER_HUT } from '../../herd.js';
import {
  AFTER_FIRST_FOOD_AND_ARMS,
  AFTER_FOOD_AND_ARMS,
  ANIMAL_FARM,
  druidHuts,
  FIRST_MINT,
  FOURTH_DRUID_HUTS,
  GOLD_GATHERER,
  HANDCART_JOINERY,
  NEEDED_ANIMAL_FARMS,
  SECOND_ANIMAL_FARM,
  SECOND_ANIMAL_FARM_WELL,
  SECOND_BAKERY,
  TEMPLE,
  UPPER_MASON_HUT,
} from './default-order.js';
import type { BuildLine, BuildLineId, BuildOrderEntry, PlaceEntry, StepHold } from './entries.js';
import { CATAPULT_JOINERY } from './military-line.js';

/** What a nation changes about its seat's build order, over the archetype's tuning and under its sides: a
 *  step the sides or the map rule out still goes. */
export interface NationPlay {
  /** Steps of the default order the nation plays otherwise, each with what stands in its place. */
  readonly swaps?: ReadonlyMap<BuildOrderEntry, readonly BuildOrderEntry[]>;
  /** Lines only this nation plays, behind the order's own in the priority. */
  readonly lines?: readonly BuildLine[];
  /** What a seat that may raise its storm house (`../../storm-house.ts`) plays on top: the house's line, behind
   *  every other in the priority, and further swaps of default steps. */
  readonly storm?: {
    readonly line: BuildLine;
    readonly swaps: ReadonlyMap<BuildOrderEntry, readonly BuildOrderEntry[]>;
  };
  /** Lines moved right ahead of another in the priority, `onSide` only on a seat holding that side. */
  readonly raises?: readonly {
    readonly line: BuildLineId;
    readonly aheadOf: BuildLineId;
    readonly onSide?: EconomicSide;
  }[];
  /** Whether the seat plays the tunic sides' second animal farm and two early tailors on every side. */
  readonly dressesFromHerd?: true;
  /** Whether the seat raises a catapult joinery of its own early, one fed joiner earning it
   *  (`../../workforce/staffing-rows.ts`). */
  readonly ownCatapults?: true;
  /** Whether the seat answers a bakery hard to place with more hands on food early: a standing second
   *  hunter and more farmers once its mill stands (`../../workforce/food.ts`). */
  readonly foodHandsFirst?: true;
  /** Whether the seat keeps ground beside its farm and mill free for its first bakery
   *  (`../ground/placement.ts`). */
  readonly keepsBakeryGround?: true;
}

/** The settlers from which a Byzantine seat raises its catapult joinery (authored, owner ruling that its late
 *  game leans on its own catapults): Byzantine seats count 45-104 settlers at game minute 75 on
 *  magiczny_las and krwawa_rzeka, so even the smallest reaches it by then. */
const BYZANTINE_CATAPULTS_FROM_SETTLERS = 45;

/** The Byzantine catapult joinery, a step of the tools line right behind the handcarts' joinery: the joiner
 *  who earned that tier earns this one next, and no tower upgrade stands before it. While its tier is locked
 *  the line's second tools joinery passes it. */
export const BYZANTINE_CATAPULT_JOINERY: BuildOrderEntry = {
  ...CATAPULT_JOINERY,
  lockPasses: true,
  holdUntil: {
    kind: 'all',
    holds: [
      { kind: 'settlers', count: BYZANTINE_CATAPULTS_FROM_SETTLERS },
      { kind: 'tick', tick: MID_GAME_FROM_TICKS },
    ],
  },
};

/** A second grain farm, for the herd: each animal bred eats two wheat, more than one farm grows beside the
 *  mill's share for two animal farms (observed: 3-12 wheat left in store on krwawa_rzeka). It does not wait
 *  for the first farm's crew, whose second man leaves while the grain keeps up. */
const HERD_GRAIN_FARM: BuildOrderEntry = {
  kind: 'place',
  building: 'work_farm_00',
  count: 2,
  near: [{ kind: 'building', id: 'work_animal_farm' }],
  ground: 'plantable',
  aheadOfCrews: true,
  onlyWhen: 'livestock',
};

/** The second Egyptian druid hut, raised without waiting for the first one's crew or draughts: every druid
 *  brews his own 15 batches of training, so two train at once. */
const EGYPTIAN_SECOND_DRUID_HUT: BuildOrderEntry = { ...druidHuts(2), aheadOfCrews: true };

/** The further ones wait only for the balm, which takes no crockery. */
const EGYPTIAN_FOURTH_DRUID_HUTS: BuildOrderEntry = {
  ...druidHuts(4),
  holdUntil: { kind: 'good', good: 'balm_heal' },
};

/** The gold the pyramid's bill takes. */
const PYRAMID_GOLD = 4;

/** Owner ruling: the pyramid is Egypt's strong late game, so its bill, five times the next dearest, waits for
 *  the mid game and for the upper food and arms. */
const PYRAMID_FROM: StepHold = {
  kind: 'all',
  holds: [AFTER_FOOD_AND_ARMS, { kind: 'tick', tick: MID_GAME_FROM_TICKS }],
};

/** A second upper mason hut for the pyramid's stone blocks, in the materials line, so the pyramid never waits
 *  behind it: observed on multiplayer_008_militar, one hut's two masons took half an hour over the blocks
 *  with a hundred stone in store. */
const PYRAMID_MASON_HUT: BuildOrderEntry = {
  kind: 'place',
  building: 'work_mason_hut_01',
  count: 2,
  near: [{ kind: 'resource', good: 'stone' }],
  holdUntil: PYRAMID_FROM,
  aheadOfCrews: true,
  yieldsRoom: true,
};

/** Egypt's last house, whose priests charge its sandstorm, a line of its own so the long building holds no
 *  step of the druids'. The site opens once its builders can fetch the gold, or one whose gold never came
 *  would hold its place for good. */
const PYRAMID_LINE: BuildLine = {
  id: 'pyramid',
  steps: [
    {
      kind: 'place',
      building: 'work_pyramid',
      count: 1,
      near: [{ kind: 'building', id: 'work_druid_01' }],
      holdUntil: {
        kind: 'all',
        holds: [PYRAMID_FROM, { kind: 'stored', good: 'gold', units: PYRAMID_GOLD }],
      },
      oneOff: true,
      yieldsRoom: true,
    },
  ],
};

/** The settlers from which a Saracen seat raises its bazaar once it has roof tiles to spare, and those from which
 *  it raises it in any case (authored). Its homes want the same tiles: observed on bogata_kotlina, a bazaar begun
 *  among them stood half built for twenty minutes, and the town had half the homes and a tenth fewer people. */
const BAZAAR_FROM_SETTLERS = 45;
const BAZAAR_SPARE_TILES = 6;
const BAZAAR_AFTER_HOMES_SETTLERS = 350;

/** The Saracens' market. Owner ruling: the computer builds it, crews it and sells what it has too much of there,
 *  its herds' leather and wool above all. It stands by the base, where its goods lie and people pass, and a seat
 *  with no room for it clears none. */
export const BAZAAR: BuildOrderEntry = {
  kind: 'place',
  building: 'work_bazaar',
  count: 1,
  holdUntil: {
    kind: 'all',
    holds: [
      AFTER_FOOD_AND_ARMS,
      { kind: 'settlers', count: BAZAAR_FROM_SETTLERS },
      {
        kind: 'any',
        holds: [
          { kind: 'stored', good: 'tile', units: BAZAAR_SPARE_TILES },
          { kind: 'settlers', count: BAZAAR_AFTER_HOMES_SETTLERS },
        ],
      },
    ],
  },
  oneOff: true,
  yieldsRoom: true,
};

/** The hunters' hut: game, and so meat and leather, without a herd or its wheat. It stands on the outskirts,
 *  where its hunters find the wild ground they need, and goes up the moment it unlocks, its bill no more than a
 *  home's. With no ground for it the seat goes on to its animal farm and its tailors. */
const HUNTERS_ON_THE_OUTSKIRTS: PlaceEntry = {
  kind: 'place',
  building: HUNTER_HUT,
  count: 1,
  outskirts: true,
  aheadOfCrews: true,
  lockPasses: true,
  atUnlock: true,
  yieldsRoom: true,
};

/** The settlers from which a Frankish seat raises its second and its third hut (authored): all huts share the
 *  game, so the second pair of hunters adds two thirds of the first and the third pair two fifths. Measured on
 *  two maps, a second hut from 30 settlers cost a twentieth of the births by game minute 60. */
const SECOND_HUT_FROM_SETTLERS = 60;
const THIRD_HUT_FROM_SETTLERS = 110;

function laterHut(count: number, fromSettlers: number): PlaceEntry {
  const { atUnlock: _first, ...hut } = HUNTERS_ON_THE_OUTSKIRTS;
  return { ...hut, count, holdUntil: { kind: 'settlers', count: fromSettlers } };
}

/** The further huts, in a line of their own, so none holds the tailors behind the first. */
const HUNTING_LINE: BuildLine = {
  id: 'hunting',
  steps: [laterHut(2, SECOND_HUT_FROM_SETTLERS), laterHut(3, THIRD_HUT_FROM_SETTLERS)],
};

/** The most houses of a kind an {@link ownHouse} step lifts (authored): every copy the richest seat raises. */
const EVERY_COPY = 6;

/** The top houses one nation alone raises, each an upgrade of the common one, in the order a seat's builders go
 *  to them (`../steps/food-first.ts`). */
export const OWN_TOP_HOUSES = [
  'work_druid_02',
  'work_coin_mint_01',
  'work_tailor_02',
  'work_smithy_02',
  'work_brewery_01',
] as const;

/** The steps to one of {@link OWN_TOP_HOUSES}, whose third post serves its own goods: the first copy the moment
 *  one man has done the works that open it, the others once that one stands, so the trade is never out of work
 *  whole. A line of its own, since the trade's line waits on far more. */
function ownHouse(building: (typeof OWN_TOP_HOUSES)[number]): readonly BuildOrderEntry[] {
  return [
    { kind: 'upgrade', building, count: 1, lockPasses: true },
    {
      kind: 'upgrade',
      building,
      count: EVERY_COPY,
      lockPasses: true,
      holdUntil: { kind: 'built', building },
    },
  ];
}

/** The Franks' upper armoury, the one house that makes crossbows, ahead of their own smithies: behind a site
 *  still rising in the armoury line it was seen to go up 3 to 17 game minutes after it opened. */
const FRANKISH_LINES: readonly BuildLine[] = [
  {
    id: 'ownHouse',
    steps: [
      { kind: 'upgrade', building: 'work_armory_01', count: 1, lockPasses: true },
      ...ownHouse('work_smithy_02'),
    ],
  },
  { id: 'ownBrewery', steps: ownHouse('work_brewery_01') },
];

const HEALING_AHEAD_OF_COINS = { line: 'healing', aheadOf: 'coins' } as const;

/**
 * The build order's changes per nation, by the tribe's stable content id (authored). Owner ruling: every
 * nation makes and uses its own goods and leans on them, and Saracens live and dress off their herds.
 */
export const NATION_PLAY: Readonly<Record<string, NationPlay>> = {
  // The berserker's brew arms its many men in close combat.
  viking: { raises: [HEALING_AHEAD_OF_COINS] },
  // The smiths' nation, brewing mead and beer. Owner ruling: it lives off its hunters' hut, with one animal
  // farm, for sheep, where it lacks the iron to dress its army in (`../../herd.ts`).
  frank: {
    lines: [HUNTING_LINE, ...FRANKISH_LINES],
    raises: [
      { line: 'hunting', aheadOf: 'brewery' },
      { line: 'weapons', aheadOf: 'clothing', onSide: 'ironArms' },
    ],
    swaps: new Map<BuildOrderEntry, readonly BuildOrderEntry[]>([
      [ANIMAL_FARM, [HUNTERS_ON_THE_OUTSKIRTS, ANIMAL_FARM]],
      [SECOND_ANIMAL_FARM, []],
      [SECOND_ANIMAL_FARM_WELL, []],
      [NEEDED_ANIMAL_FARMS, []],
    ]),
  },
  // Its catapults and the Greek fire its druids brew; its coins drill its soldiers furthest. Its bakery
  // takes 249 nodes of ground against 54-93 of the other nations': placed wherever it still fitted, it stood
  // 17 cells from the mill on krwawa_rzeka and baked under half of a Viking one.
  byzantine: {
    ownCatapults: true,
    foodHandsFirst: true,
    keepsBakeryGround: true,
    lines: [{ id: 'ownHouse', steps: ownHouse('work_coin_mint_01') }],
    raises: [HEALING_AHEAD_OF_COINS],
    swaps: new Map<BuildOrderEntry, readonly BuildOrderEntry[]>([
      [HANDCART_JOINERY, [HANDCART_JOINERY, BYZANTINE_CATAPULT_JOINERY]],
      [CATAPULT_JOINERY, []],
      [GOLD_GATHERER, [{ ...GOLD_GATHERER, holdUntil: AFTER_FIRST_FOOD_AND_ARMS }]],
      [FIRST_MINT, [{ ...FIRST_MINT, holdUntil: AFTER_FIRST_FOOD_AND_ARMS }]],
    ]),
  },
  saracen: {
    dressesFromHerd: true,
    lines: [
      { id: 'ownHouse', steps: ownHouse('work_tailor_02') },
      { id: 'market', steps: [BAZAAR] },
    ],
    swaps: new Map([[SECOND_BAKERY, [SECOND_BAKERY, HERD_GRAIN_FARM]]]),
  },
  // Poison and balm, and the sandstorm that gives them time to work.
  egypt: {
    storm: {
      line: PYRAMID_LINE,
      swaps: new Map([[UPPER_MASON_HUT, [UPPER_MASON_HUT, PYRAMID_MASON_HUT]]]),
    },
    lines: [{ id: 'ownHouse', steps: ownHouse('work_druid_02') }],
    raises: [HEALING_AHEAD_OF_COINS],
    swaps: new Map([
      [TEMPLE, [EGYPTIAN_SECOND_DRUID_HUT, TEMPLE]],
      [FOURTH_DRUID_HUTS, [EGYPTIAN_FOURTH_DRUID_HUTS]],
    ]),
  },
};

/** The stable content id of the nation `player`'s seat places, or undefined for a seat with none. */
export function seatNationId(world: World, ctx: SystemContext, player: number): string | undefined {
  const nation = seatNation(world, player);
  return nation === undefined ? undefined : contentIndex(ctx.content).tribes.get(nation)?.id;
}

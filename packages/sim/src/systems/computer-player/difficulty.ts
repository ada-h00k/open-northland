import {
  AiControl,
  aiControlEntity,
  type BuildLineId,
  type ComputerDifficulty,
} from '../../components/index.js';
import type { World } from '../../ecs/world.js';
import {
  type BuildOrder,
  type BuildOrderEntry,
  type PlaceEntry,
  servesCappedCopy,
} from './build-order/order/entries.js';
import { BUILD_ORDER_LOOKAHEAD_ENTRIES, SITE_PACE_STEPS, type SitePace } from './build-order/order/limits.js';
import {
  LATE_GAME_FROM_TICKS,
  MID_GAME_FROM_TICKS,
  minutesToTicks,
  SITES_GROW_FROM_TICKS,
  secondsToTicks,
} from './game-phase.js';
import { HUNTER_HUT } from './herd.js';
import { ARMY_CAP_SOLDIERS } from './military/plan.js';
import {
  AI_CATAPULT_CAP,
  AI_CATAPULT_RESUME,
  CRAFT_PLANS_BY_BUILDING_ID,
  CRAFT_PLANS_BY_JOINERY_ROLE,
  type CraftPlan,
  EASY_CRAFT_PLANS,
  type JoineryRolePlans,
  joineryRolePlans,
} from './workforce/craft-plans.js';

/** A share as an integer fraction, so the sim never multiplies by a float. */
export interface Share {
  readonly num: number;
  readonly den: number;
}

/** `share` of `whole`, rounded down. */
export function shareOf(whole: number, share: Share): number {
  return Math.floor((whole * share.num) / share.den);
}

export function shareTimes(a: Share, b: Share): Share {
  return { num: a.num * b.num, den: a.den * b.den };
}

/** How a seat weighs its assaults, in permille of `assaultCost` (`military/assault-cost.ts`): 1000 is a wave
 *  spent to its last man. */
export interface AssaultRule {
  /** Whether the cost counts the houses the enemy shelters in, their bows and their walls. */
  readonly countsHouses: boolean;
  /** The dearest assault a wave sets out on. */
  readonly costLimit: number;
  /** The same for an army at its cap. */
  readonly fullArmyCostLimit: number;
  /** From this cost on a wave out turns back. */
  readonly retreatCost: number;
  /** The part of the army at home that stands at the door before all of it sets out as one wave, the men out
   *  for gear after it; null where whatever band stands at the door goes by itself (`military/plan.ts`). */
  readonly musterShare: Share | null;
  /** Whether a wave goes in as one body: not before half of it has gathered, unless the march's time runs
   *  out, and its archers behind the front rank (`military/march/index.ts`). */
  readonly closedUp: boolean;
  /** Whether a few raiders are met by a few men (`ai-shared/military/settlement-defence.ts`) while the people
   *  work on until they come close (`ai-shared/military/defence/alarm.ts`), and a wave out marches on, or one
   *  gathers on, under a raid the men at home outweigh (`military/raid-hold.ts`). */
  readonly leavesLightRaids: boolean;
  /** Whether the army at home follows a wave storming a town it could take by itself (`military/offensive.ts`). */
  readonly reinforces: boolean;
}

/** The hard seat's rule (authored). It sets out expecting to keep three men in four, and with most of its
 *  army, since one wave of all pays a fraction of what the same men pay in parts. It turns back well past
 *  the cost it sets out on, so a wave hardly launched is not called home at its first loss, and short of
 *  its last man. */
const CAREFUL_ASSAULT: AssaultRule = {
  countsHouses: true,
  costLimit: 400,
  fullArmyCostLimit: 800,
  retreatCost: 1000,
  musterShare: { num: 3, den: 5 },
  closedUp: true,
  leavesLightRaids: true,
  reinforces: true,
};

/** The lower levels' rule (authored): whatever band stands at the door sets out against an army up to about
 *  three times its own, whatever houses shoot from behind it, and no wave turns back. */
const CARELESS_ASSAULT: AssaultRule = {
  countsHouses: false,
  costLimit: 8000,
  fullArmyCostLimit: 8000,
  retreatCost: Number.POSITIVE_INFINITY,
  musterShare: null,
  closedUp: false,
  leavesLightRaids: false,
  reinforces: false,
};

/**
 * Everything a difficulty changes about one computer seat (authored), save how it plays a map won by holding
 * an area (`ground-play.ts`). The modules are the same at every level: `hard` is the full strategy, the lower
 * levels build slower, breed slower and stop earlier.
 */
export interface ComputerProfile {
  readonly difficulty: ComputerDifficulty;
  /** Open construction sites and build-order lookahead by game clock (`build-order/order/limits.ts`). */
  readonly sitePace: readonly SitePace[];
  /** How long a construction site the seat's pace frees stays empty before the build order starts the
   *  next site or upgrade on it. */
  readonly freeSitePauseTicks: number;
  /** The builder reserve in the opening, once the seat has grown, and from the late game on, plus
   *  `perCivilian` of the seat's civilians past the grown head count, none when null
   *  (`workforce/staffing.ts`). */
  readonly builders: {
    readonly opening: number;
    readonly grown: number;
    readonly late: number;
    readonly perCivilian: Share | null;
  };
  /** How many children, growing up or on the way, the seat keeps at once, as a share of its wives, at
   *  least one; null books every housed wife. */
  readonly birthShare: Share | null;
  /** The most fishers the seat keeps, as far as its water carries them (`workforce/fisher.ts`). */
  readonly fisherCap: number;
  /** The most of a building, by stable content id, that a `place`, `upgrade` or `housing` entry asks for
   *  (the housing lane's homes under the home chain's base tier): a higher count is cut to it, and an entry
   *  capped at zero is dropped. */
  readonly buildingCaps: Readonly<Record<string, number>>;
  /** Whether the late game's dense tower ring runs as a lane. */
  readonly denseTowerRing: boolean;
  /** Whether scouts stand watch on the enemies' roads once the seat has the people for them
   *  (`scout/lookouts.ts`). */
  readonly lookouts: boolean;
  /** Whether the towers rise where the enemies' roads come in and at the spots attacked again and again
   *  (`build-order/towers/tower-defence.ts`), as many as the war plan and the attack it expects ask for
   *  (`build-order/towers/tower-wish.ts`), and the archers go into those an attack will meet and out
   *  again (`ai-shared/military/defence/mobile-garrison.ts`). Else they ring the town toward the enemy,
   *  evenly manned for good. */
  readonly guardsRoads: boolean;
  /** Whether the first tailor takes a site while the animal farm still rises, rather than after it, and a
   *  hungry seat's second bakery one ahead of its other copies; and whether a hunters' hut goes up the moment
   *  it unlocks and more follow as the seat grows. */
  readonly eagerShops: boolean;
  /** Whether men keep to their posts: a seat short of builders gives up only as many of its gatherers past the first
   *  posts as it lacks builders, rather than all of them (`workforce/index.ts`), and past the peace the draft leaves
   *  its gatherers and the builders of its open sites at work (`callsWorkers`, `workforce/garrison.ts`). */
  readonly steadyPosts: boolean;
  /** Whether the seat's special goods, its nation's own above all, are a goal beside its strength (owner ruling: a
   *  seat is fond of them even where they pay little): its first upper druid's hut and the houses its nation alone
   *  raises go up as soon as they open (`build-order/order/default-order.ts`, `build-order/order/nation-steps.ts`)
   *  with the builders behind them (`build-order/steps/food-first.ts`), its draught has druids of its own
   *  (`workforce/craft-plans.ts`), and its priests alone burn the holy oil (`population.ts`). */
  readonly nationGoods: boolean;
  /** The catapult fleet the joinery builds up to, and falls back to before it builds again; a cap of zero
   *  drops the catapult joinery from the build order. */
  readonly catapults: { readonly cap: number; readonly resume: number };
  readonly craftPlans: Readonly<Record<string, CraftPlan>>;
  readonly joineryRolePlans: JoineryRolePlans;
  /** Whether recruits may be armed with a class's weaker weapons too, not only its best. */
  readonly weakerWeapons: boolean;
  /** Whether the seat sends a flank raid every so often after its peace, whatever its plan and posture
   *  (owner ruling: only the hard computer harasses this way; `strategy/military.ts`). */
  readonly flankRaids: boolean;
  /** The army at which the barracks sends the whole band. With `draftToCap`, also the most fighters the
   *  seat drafts. `floorShare` is the part of the strongest enemy's army the seat keeps as its floor.
   *  No wave marches before `firstWaveFromTick`, nor before the seat's peace ends, and the wave band
   *  grows from the later of the two (`military/plan.ts`). A `disciplined` seat raises a lost
   *  barracks again at once, even under attack (`build-order/turns.ts`), keeps its men
   *  without a weapon out of fights (`military/muster.ts`), calls its men in under the towers before an army they
   *  cannot beat (`military/tactics/home-battle.ts`), leaves alone a man on his way to a far stand
   *  (`military/strays.ts`), gives up a stand the enemy has overrun (`military/rally-stand.ts`), sends its
   *  posted archers for what sets their shots alight (`military/outfit.ts`), sits out its nation's wait past the
   *  peace and goes to war at parity once its army is at its cap, whatever edge its plan wants
   *  (`strategy/military.ts`). Over
   *  `memoryTicks` the enemy army it saw last and sees no more halves in its reckoning
   *  (`knowledge/intel/update.ts`); a seat that `reckonsUnseen` men takes an enemy for stronger than what it sees
   *  of him while that is less than a seat has by then (`military/enemy-strength.ts`). */
  readonly army: {
    readonly cap: number;
    readonly draftToCap: boolean;
    readonly floorShare: Share;
    readonly firstWaveFromTick: number;
    readonly assault: AssaultRule;
    readonly disciplined: boolean;
    readonly memoryTicks: number;
    readonly reckonsUnseen: boolean;
  };
}

/** How many builders a hard seat's pool keeps (authored). Claimed right after minimum staffing, so
 *  construction never starves, and before every top-up tier, so the surplus ladder distributes only what is
 *  beyond the reserve. Measured on seven maps under a 60-minute peace: the sites wait on goods rather than on
 *  hands, so eight builders raise all but one of the buildings of twelve by game minute 60, and the men freed
 *  make a tenth more food and tools; four fall far behind. */
export const BUILDER_CAP = 8;

/** A hard seat's reserve once it has grown (`LATE_GAME_CIVILIANS`, `workforce/staffing-plan.ts`)
 *  (authored). */
const GROWN_SEAT_BUILDER_CAP = 10;

/** A hard seat's reserve from the late game on, whatever the head count (authored): the build order then
 *  keeps four sites open (`build-order/order/limits.ts`). */
export const LATE_GAME_BUILDER_CAP = 16;

/** The share of a hard seat's civilians past the grown head count it adds to its builder reserve (owner
 *  ruling: a large seat keeps more builders, 20 and more in the late game of a rich map; authored rate).
 *  Basis: observed on magiczny_las, where large seats reached the late cap on every seat while their head
 *  counts still grew. One in sixteen gives a late seat of 250 civilians 27 builders and one of 150 21. */
const HARD_BUILDERS_PER_CIVILIAN: Share = { num: 1, den: 16 };

/** The medium seat's share (authored): it keeps two sites open, so half the hard rate. */
const MEDIUM_BUILDERS_PER_CIVILIAN: Share = { num: 1, den: 32 };

/** The fishers a hard seat posts on rich water, and those of the lower difficulties (authored). Measured on
 *  wyspa_egejska: four fed the seat a quarter more by game minute 70 than two, and it counted a tenth more people. */
const HARD_FISHER_CAP = 4;
const LOWER_FISHER_CAP = 2;

/** How long a hard seat's memory of an army takes to halve (authored): the men the seat kills come off it at
 *  once, and an army out of sight grows more often than it goes, so a memory that faded within minutes sent
 *  waves out at towns whose army was all there, to turn back as it came into sight. The lower levels' is
 *  about the time an army seen at the border can march off or be rebuilt. */
const HARD_FORCE_MEMORY_TICKS = minutesToTicks(10);
const LOWER_FORCE_MEMORY_TICKS = minutesToTicks(2);

const WHOLE: Share = { num: 1, den: 1 };
const HALF: Share = { num: 1, den: 2 };
const THIRD: Share = { num: 1, den: 3 };
const THREE_QUARTERS: Share = { num: 3, den: 4 };

const HARD: ComputerProfile = {
  difficulty: 'hard',
  sitePace: SITE_PACE_STEPS,
  freeSitePauseTicks: 0,
  builders: {
    opening: BUILDER_CAP,
    grown: GROWN_SEAT_BUILDER_CAP,
    late: LATE_GAME_BUILDER_CAP,
    perCivilian: HARD_BUILDERS_PER_CIVILIAN,
  },
  birthShare: null,
  fisherCap: HARD_FISHER_CAP,
  buildingCaps: {},
  denseTowerRing: true,
  lookouts: true,
  guardsRoads: true,
  eagerShops: true,
  steadyPosts: true,
  nationGoods: true,
  catapults: { cap: AI_CATAPULT_CAP, resume: AI_CATAPULT_RESUME },
  craftPlans: CRAFT_PLANS_BY_BUILDING_ID,
  joineryRolePlans: CRAFT_PLANS_BY_JOINERY_ROLE,
  weakerWeapons: false,
  flankRaids: true,
  army: {
    cap: ARMY_CAP_SOLDIERS,
    draftToCap: false,
    floorShare: WHOLE,
    firstWaveFromTick: 0,
    assault: CAREFUL_ASSAULT,
    disciplined: true,
    memoryTicks: HARD_FORCE_MEMORY_TICKS,
    reckonsUnseen: true,
  },
};

/** The one construction site of the easy seat in every phase, and of the medium one in its opening hour. */
const ONE_SITE = 1;
/** The medium seat's construction sites from its second hour on. */
const MEDIUM_GROWN_SITES = 2;

const MEDIUM_CATAPULT_CAP = 8;
const MEDIUM_CATAPULT_RESUME = 6;
const MEDIUM_FIRST_WAVE_FROM_TICKS = minutesToTicks(90);
const MEDIUM_FREE_SITE_PAUSE_TICKS = secondsToTicks(30);

const MEDIUM: ComputerProfile = {
  difficulty: 'medium',
  sitePace: [
    { fromTick: 0, sites: ONE_SITE, lookahead: BUILD_ORDER_LOOKAHEAD_ENTRIES },
    {
      fromTick: MID_GAME_FROM_TICKS,
      sites: MEDIUM_GROWN_SITES,
      lookahead: BUILD_ORDER_LOOKAHEAD_ENTRIES + 1,
    },
    {
      fromTick: LATE_GAME_FROM_TICKS,
      sites: MEDIUM_GROWN_SITES,
      lookahead: BUILD_ORDER_LOOKAHEAD_ENTRIES + 2,
    },
  ],
  freeSitePauseTicks: MEDIUM_FREE_SITE_PAUSE_TICKS,
  builders: { opening: 7, grown: 9, late: 12, perCivilian: MEDIUM_BUILDERS_PER_CIVILIAN },
  birthShare: HALF,
  fisherCap: LOWER_FISHER_CAP,
  buildingCaps: {
    home_level_00: 8,
    work_smithy_01: 4,
    work_brewery: 2,
    work_drying_house: 2,
    work_hive_00: 2,
    work_druid_01: 4,
    work_armory_01: 2,
    work_coin_mint: 2,
  },
  denseTowerRing: true,
  lookouts: false,
  guardsRoads: false,
  eagerShops: false,
  steadyPosts: false,
  nationGoods: false,
  catapults: { cap: MEDIUM_CATAPULT_CAP, resume: MEDIUM_CATAPULT_RESUME },
  craftPlans: CRAFT_PLANS_BY_BUILDING_ID,
  joineryRolePlans: joineryRolePlans(MEDIUM_CATAPULT_CAP, MEDIUM_CATAPULT_RESUME),
  weakerWeapons: false,
  flankRaids: false,
  army: {
    cap: 100,
    draftToCap: true,
    floorShare: THREE_QUARTERS,
    firstWaveFromTick: MEDIUM_FIRST_WAVE_FROM_TICKS,
    assault: CARELESS_ASSAULT,
    disciplined: false,
    memoryTicks: LOWER_FORCE_MEMORY_TICKS,
    reckonsUnseen: false,
  },
};

const EASY_FIRST_WAVE_FROM_TICKS = minutesToTicks(120);
const EASY_FREE_SITE_PAUSE_TICKS = secondsToTicks(90);

const EASY: ComputerProfile = {
  difficulty: 'easy',
  sitePace: [
    { fromTick: 0, sites: ONE_SITE, lookahead: BUILD_ORDER_LOOKAHEAD_ENTRIES },
    { fromTick: SITES_GROW_FROM_TICKS, sites: ONE_SITE, lookahead: BUILD_ORDER_LOOKAHEAD_ENTRIES + 1 },
    { fromTick: LATE_GAME_FROM_TICKS, sites: ONE_SITE, lookahead: BUILD_ORDER_LOOKAHEAD_ENTRIES + 2 },
  ],
  freeSitePauseTicks: EASY_FREE_SITE_PAUSE_TICKS,
  // One open site in every phase: a larger crew would stand idle.
  builders: { opening: 6, grown: 8, late: 8, perCivilian: null },
  birthShare: THIRD,
  fisherCap: LOWER_FISHER_CAP,
  buildingCaps: {
    home_level_00: 5,
    work_smithy_01: 2,
    work_brewery: 1,
    work_drying_house: 1,
    work_hive_00: 1,
    work_herb_hut: 2,
    work_druid_01: 1,
    work_armory_01: 1,
    work_coin_mint: 1,
    work_pottery_02: 1,
    // Its bill would keep the seat's one site for most of an hour.
    work_pyramid: 0,
  },
  denseTowerRing: false,
  lookouts: false,
  guardsRoads: false,
  eagerShops: false,
  steadyPosts: false,
  nationGoods: false,
  catapults: { cap: 0, resume: 0 },
  craftPlans: { ...CRAFT_PLANS_BY_BUILDING_ID, ...EASY_CRAFT_PLANS },
  joineryRolePlans: joineryRolePlans(0, 0),
  weakerWeapons: true,
  flankRaids: false,
  army: {
    cap: 60,
    draftToCap: true,
    floorShare: HALF,
    firstWaveFromTick: EASY_FIRST_WAVE_FROM_TICKS,
    assault: CARELESS_ASSAULT,
    disciplined: false,
    memoryTicks: LOWER_FORCE_MEMORY_TICKS,
    reckonsUnseen: false,
  },
};

export const AI_PROFILES: Readonly<Record<ComputerDifficulty, ComputerProfile>> = {
  easy: EASY,
  medium: MEDIUM,
  hard: HARD,
};

/** The profile `player`'s seat plays by; a seat with no computer player reads as hard. */
export function computerProfileOf(world: World, player: number): ComputerProfile {
  const carrier = aiControlEntity(world, player);
  return AI_PROFILES[carrier === null ? 'hard' : world.get(carrier, AiControl).difficulty];
}

/** The tailor of {@link ComputerProfile.eagerShops}. */
const FIRST_TAILOR_ID = 'work_tailor_00';

/** The lines only a seat fond of its special goods plays ({@link ComputerProfile.nationGoods}). */
const SPECIAL_GOODS_LINES: readonly BuildLineId[] = ['ownHouse', 'ownBrewery', 'brews'];

const trimmedOrders = new WeakMap<BuildOrder, Map<ComputerDifficulty, BuildOrder>>();

/** `order` as `profile` plays it: counts cut to its {@link ComputerProfile.buildingCaps}, and the catapult
 *  joinery, the dense tower ring and the lines of further hunters' huts and of {@link SPECIAL_GOODS_LINES} dropped
 *  where it goes without them;
 *  the priority stays. The hard profile gets `order` itself, so the caches keyed on the order stay shared. */
export function profileBuildOrder(order: BuildOrder, profile: ComputerProfile): BuildOrder {
  if (profile.difficulty === 'hard') return order;
  let byDifficulty = trimmedOrders.get(order);
  if (byDifficulty === undefined) {
    byDifficulty = new Map();
    trimmedOrders.set(order, byDifficulty);
  }
  let trimmed = byDifficulty.get(profile.difficulty);
  if (trimmed === undefined) {
    trimmed = {
      lines: order.lines
        .filter((line) => line.id !== 'hunting' || profile.eagerShops)
        .filter((line) => !SPECIAL_GOODS_LINES.includes(line.id) || profile.nationGoods)
        .map((line) => ({
          id: line.id,
          steps: line.steps.flatMap((entry) => {
            const kept = trimEntry(entry, profile);
            return kept === null ? [] : [kept];
          }),
        })),
      priority: order.priority,
    };
    byDifficulty.set(profile.difficulty, trimmed);
  }
  return trimmed;
}

function trimEntry(entry: BuildOrderEntry, profile: ComputerProfile): BuildOrderEntry | null {
  switch (entry.kind) {
    case 'place': {
      if (entry.role === 'catapult' && profile.catapults.cap === 0) return null;
      if (servesCappedCopy(entry, profile.buildingCaps)) return null;
      const eager =
        entry.building === FIRST_TAILOR_ID ||
        entry.building === HUNTER_HUT ||
        entry.firstRankWhileHungry === true;
      const step = eager && !profile.eagerShops ? inLineTurn(entry) : entry;
      return cappedCount(step, profile.buildingCaps[entry.building]);
    }
    case 'upgrade':
    case 'housing':
      return cappedCount(entry, profile.buildingCaps[entry.building]);
    case 'towerCoverage':
      return entry.lane === true && !profile.denseTowerRing ? null : entry;
    case 'collector':
    case 'storeCoverage':
      return entry;
  }
}

/** `entry` without its ranks and its place at its unlock: it waits while a site of its line still rises. */
function inLineTurn(entry: PlaceEntry): PlaceEntry {
  const { firstRank: _always, firstRankWhileHungry: _hungry, atUnlock: _unlock, ...step } = entry;
  return step;
}

function cappedCount<E extends { readonly count: number }>(entry: E, cap: number | undefined): E | null {
  if (cap === undefined || entry.count <= cap) return entry;
  return cap === 0 ? null : { ...entry, count: cap };
}

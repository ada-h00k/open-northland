import { AiControl, aiControlEntity, type ComputerDifficulty } from '../../components/index.js';
import type { World } from '../../ecs/world.js';
import type { BuildOrder, BuildOrderEntry } from './build-order/order/entries.js';
import { BUILD_ORDER_LOOKAHEAD_ENTRIES, SITE_PACE_STEPS, type SitePace } from './build-order/order/limits.js';
import { LATE_GAME_FROM_TICKS, minutesToTicks, SITES_GROW_FROM_TICKS, secondsToTicks } from './game-phase.js';
import {
  AI_CATAPULT_CAP,
  AI_CATAPULT_RESUME,
  CRAFT_PLANS_BY_JOINERY_ROLE,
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

/** Whether a seat sends raids, small bands apart from its waves (owner ruling). `freely`: on its own account,
 *  whatever its war plan and posture, as often as plan and nation say; `rarely`: only while its posture is to
 *  harass, one or two a match; `never`. */
export type RaidHabit = 'freely' | 'rarely' | 'never';

/**
 * Everything a difficulty changes about one computer seat (authored). Every level plays by the same rules and
 * differs only by these figures: a lower one builds and breeds slower, keeps a smaller army and brings less of it
 * later, and sees and answers less (owner ruling: weaker, slower and more careless, never stupid).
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
   *  capped at zero is dropped. No house of the food chains is capped: more of them go up only as the town runs
   *  short, so a cap would starve it, and a lower level is smaller by its homes and births. */
  readonly buildingCaps: Readonly<Record<string, number>>;
  /** The catapult fleet the joinery builds up to, and falls back to before it builds again; a cap of zero
   *  drops the catapult joinery from the build order. */
  readonly catapults: {
    readonly cap: number;
    readonly resume: number;
    /** Whether the seat clicks each one's target itself (owner ruling, `military/tactics/catapult-aim.ts`). */
    readonly aimed: boolean;
  };
  readonly joineryRolePlans: JoineryRolePlans;
  readonly army: {
    /** The most fighters the seat drafts, before its war plan's part of that; null for no limit. */
    readonly cap: number | null;
    /** Of the soldiers its people and its strongest enemy ask for, the part the seat keeps
     *  (`workforce/garrison.ts`). */
    readonly keptShare: Share;
    /** No wave, raid or landing sets out before this tick, nor before the seat's peace ends, and the wave band
     *  grows from the later of the two (`military/plan.ts`). */
    readonly firstWaveFromTick: number;
    /** How long past its peace the seat first goes for an area the map is won by holding
     *  (`military/operations/hold.ts`). */
    readonly groundDelayTicks: number;
    /** The most of its army that is out in a wave or a hold; the rest stays at home. A landing takes as
     *  many as its ships seat, whatever part that is. */
    readonly strikeShare: Share;
    /** Owner ruling: only the hard computer raids on its own account (`strategy/military.ts`). */
    readonly raids: RaidHabit;
    /** Every how many of the seat's decisions its army gets new orders (`military/index.ts`); its towers, its alarm
     *  and the men who go out at a raid answer on every one. */
    readonly ordersEveryDecisions: number;
  };
  readonly watch: {
    /** The most scouts who stand watch on the enemies' roads (`scout/lookouts.ts`). */
    readonly lookouts: number;
    /** Over how long the enemy army the seat saw last and sees no more halves in its reckoning
     *  (`knowledge/intel/update.ts`). */
    readonly memoryTicks: number;
    /** The part of the army an enemy of his age may have beyond what it saw that the seat allows for
     *  (`military/enemy-strength.ts`). */
    readonly unseenShare: Share;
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
 *  waves out at towns whose army was all there, to turn back as it came into sight. */
const HARD_FORCE_MEMORY_TICKS = minutesToTicks(10);

const WHOLE: Share = { num: 1, den: 1 };
const HALF: Share = { num: 1, den: 2 };
const THIRD: Share = { num: 1, den: 3 };
const NONE: Share = { num: 0, den: 1 };
const TWO_THIRDS: Share = { num: 2, den: 3 };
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
  catapults: { cap: AI_CATAPULT_CAP, resume: AI_CATAPULT_RESUME, aimed: true },
  joineryRolePlans: CRAFT_PLANS_BY_JOINERY_ROLE,
  army: {
    cap: null,
    keptShare: WHOLE,
    firstWaveFromTick: 0,
    groundDelayTicks: 0,
    strikeShare: WHOLE,
    raids: 'freely',
    ordersEveryDecisions: 1,
  },
  watch: { lookouts: 4, memoryTicks: HARD_FORCE_MEMORY_TICKS, unseenShare: WHOLE },
};

/** The hard strategy whole: what makes it harder is the seat's bonus (`COMPUTER_BONUSES`). */
const EXTREME: ComputerProfile = { ...HARD, difficulty: 'extreme' };

/** The one construction site of the easy seat in every phase, and of the medium one in its opening. */
const ONE_SITE = 1;
/** The medium seat's construction sites once its opening is over, and when that is (authored): with one site for
 *  the whole hour of peace its first smithy stood a quarter of an hour after the peace. */
const MEDIUM_GROWN_SITES = 2;
const MEDIUM_GROWS_FROM_TICKS = minutesToTicks(25);

const MEDIUM_CATAPULT_CAP = 8;
const MEDIUM_CATAPULT_RESUME = 6;
const MEDIUM_FIRST_WAVE_FROM_TICKS = minutesToTicks(90);
const MEDIUM_FREE_SITE_PAUSE_TICKS = secondsToTicks(30);

const MEDIUM: ComputerProfile = {
  difficulty: 'medium',
  sitePace: [
    { fromTick: 0, sites: ONE_SITE, lookahead: BUILD_ORDER_LOOKAHEAD_ENTRIES },
    {
      fromTick: MEDIUM_GROWS_FROM_TICKS,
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
  birthShare: TWO_THIRDS,
  fisherCap: LOWER_FISHER_CAP,
  buildingCaps: {
    home_level_00: 8,
    work_smithy_01: 4,
    work_druid_01: 4,
    work_armory_01: 2,
    work_coin_mint: 2,
  },
  catapults: { cap: MEDIUM_CATAPULT_CAP, resume: MEDIUM_CATAPULT_RESUME, aimed: false },
  joineryRolePlans: joineryRolePlans(MEDIUM_CATAPULT_CAP, MEDIUM_CATAPULT_RESUME),
  army: {
    cap: 100,
    keptShare: THREE_QUARTERS,
    firstWaveFromTick: MEDIUM_FIRST_WAVE_FROM_TICKS,
    groundDelayTicks: minutesToTicks(12),
    strikeShare: THREE_QUARTERS,
    raids: 'rarely',
    ordersEveryDecisions: 2,
  },
  watch: { lookouts: 1, memoryTicks: minutesToTicks(5), unseenShare: THIRD },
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
  birthShare: HALF,
  fisherCap: LOWER_FISHER_CAP,
  buildingCaps: {
    home_level_00: 5,
    work_smithy_01: 2,
    work_druid_01: 1,
    work_armory_01: 1,
    work_coin_mint: 1,
    work_pottery_02: 1,
    // Its bill would keep the seat's one site for most of an hour.
    work_pyramid: 0,
  },
  catapults: { cap: 0, resume: 0, aimed: false },
  joineryRolePlans: joineryRolePlans(0, 0),
  army: {
    cap: 60,
    keptShare: HALF,
    firstWaveFromTick: EASY_FIRST_WAVE_FROM_TICKS,
    groundDelayTicks: minutesToTicks(25),
    strikeShare: HALF,
    raids: 'never',
    ordersEveryDecisions: 3,
  },
  watch: { lookouts: 0, memoryTicks: minutesToTicks(2), unseenShare: NONE },
};

export const AI_PROFILES: Readonly<Record<ComputerDifficulty, ComputerProfile>> = {
  easy: EASY,
  medium: MEDIUM,
  hard: HARD,
  extreme: EXTREME,
};

/** The profile `player`'s seat plays by; a seat with no computer player reads as hard. */
export function computerProfileOf(world: World, player: number): ComputerProfile {
  const carrier = aiControlEntity(world, player);
  return AI_PROFILES[carrier === null ? 'hard' : world.get(carrier, AiControl).difficulty];
}

const trimmedOrders = new WeakMap<BuildOrder, Map<ComputerDifficulty, BuildOrder>>();

/** `order` as `profile` plays it: counts cut to its {@link ComputerProfile.buildingCaps}, and the catapult
 *  joinery dropped where it goes without; the priority stays. A profile that cuts nothing gets `order` itself, so
 *  the caches keyed on the order stay shared. */
export function profileBuildOrder(order: BuildOrder, profile: ComputerProfile): BuildOrder {
  if (Object.keys(profile.buildingCaps).length === 0 && profile.catapults.cap > 0) return order;
  let byDifficulty = trimmedOrders.get(order);
  if (byDifficulty === undefined) {
    byDifficulty = new Map();
    trimmedOrders.set(order, byDifficulty);
  }
  let trimmed = byDifficulty.get(profile.difficulty);
  if (trimmed === undefined) {
    trimmed = {
      lines: order.lines.map((line) => ({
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
    case 'place':
      if (entry.role === 'catapult' && profile.catapults.cap === 0) return null;
      return cappedCount(entry, profile.buildingCaps[entry.building]);
    case 'upgrade':
    case 'housing':
      return cappedCount(entry, profile.buildingCaps[entry.building]);
    case 'towerCoverage':
    case 'collector':
    case 'storeCoverage':
      return entry;
  }
}

function cappedCount<E extends { readonly count: number }>(entry: E, cap: number | undefined): E | null {
  if (cap === undefined || entry.count <= cap) return entry;
  return cap === 0 ? null : { ...entry, count: cap };
}

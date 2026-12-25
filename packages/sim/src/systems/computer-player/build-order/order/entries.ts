import type { BuildLineId, StepKey } from '../../../../components/ai/computer-player.js';
import type { JoineryRole } from '../../joinery-role.js';

/** Where a placement gravitates, on top of the always-on near-base rule; `../ground/affinity.ts` resolves
 *  each kind to a node. */
export type PlacementAffinity =
  | { readonly kind: 'building'; readonly id: string }
  /** The good's nearest live deposit, or the seat's store holding the most of the good once none stands. */
  | { readonly kind: 'resource'; readonly good: string }
  | { readonly kind: 'mapCentre' }
  /** The rally flag the seat planted for its barracks, the barracks itself while it has none. */
  | { readonly kind: 'rallyFlag' }
  /** The nearest water beside the seat's land a ship can sail, a body that also touches the enemy's
   *  continent first. A hard rule, unlike the others: the spot lands close enough to that water for the
   *  workshop's ship yard. */
  | { readonly kind: 'shore' };

/**
 * What a step waits for while its line holds on it. A hold the seat can never meet (a building or good
 * missing from the content, a discovery it can never make, a building or the good's maker no unskipped step
 * raises) lets the step act; within `all` only that hold drops out.
 */
export type StepHold =
  /** A standing building of the id at that tier or above; a rising site does not count. */
  | { readonly kind: 'built'; readonly building: string }
  /** A placed one, its site counting, unless the seat's defence comes first. */
  | { readonly kind: 'placedUnlessDefending'; readonly building: string }
  /** The seat has discovered how to make the good. */
  | { readonly kind: 'good'; readonly good: string }
  /** A step heading another line wants the good: it holds on nothing of its own, its tier is open to the
   *  seat and its bill takes the good. */
  | { readonly kind: 'wanted'; readonly good: string }
  /** No step heading another line is ready to place one of `buildings` (`../steps/holds.ts`). */
  | { readonly kind: 'noneDue'; readonly buildings: readonly string[] }
  /** The seat needs ships, for a rival over the sea or its colony (`../../sea-route.ts`), and its defence
   *  does not come first. */
  | { readonly kind: 'shipPath' }
  /** The seat counts `count` settlers. */
  | { readonly kind: 'settlers'; readonly count: number }
  /** The clock reaches `leadTicks` before the seat's military deadline (`../../military/deadline.ts`),
   *  lifted at once while its defence comes first. */
  | { readonly kind: 'deadline'; readonly leadTicks: number }
  /** The seat stores `units` of the good at home where a builder may fetch them, a workshop's own input
   *  aside. Unlike the other holds it never drops out. */
  | { readonly kind: 'stored'; readonly good: string; readonly units: number }
  /** The clock reaches `tick`. */
  | { readonly kind: 'tick'; readonly tick: number }
  /** The seat's land is built up and its store spares a lower tower (`../towers/filled-towers.ts`). */
  | { readonly kind: 'filledGround' }
  | { readonly kind: 'all'; readonly holds: readonly StepHold[] }
  | { readonly kind: 'any'; readonly holds: readonly StepHold[] };

/** The defence a tower ring wants, in garrison seats summed over the defence circles covering a node:
 *  `village` over every building, `front` over the front's band (`../towers/tower-defence.ts`). */
export interface DefenceWants {
  readonly village: number;
  readonly front: number;
}

/** What an `onlyWhen` step is skipped without: a need of ships, for a rival over the sea or a colony kept
 *  (`../../sea-route.ts`), a pair of either livestock species, or wool or leather for its tailors, a hunters'
 *  house's included (`../../herd.ts`). */
type SeatCondition = 'needsShips' | 'livestock' | 'cloth';

export type BuildOrderEntry =
  /** Place `count` buildings of the stable content id. */
  | {
      readonly kind: 'place';
      readonly building: string;
      readonly count: number;
      /** What pulls the spot toward itself. */
      readonly near?: readonly PlacementAffinity[];
      /** The footprint on sowable ground, or where none fits, beside free sowable ground
       *  (`../ground/placement.ts`). */
      readonly ground?: 'plantable';
      /** The map goods the building exists to work up: an unmet entry is skipped while the map holds none of
       *  any one of them, like a collector entry. */
      readonly needsResources?: readonly string[];
      /** Skips the entry while every one of the seat's named buildings (at that tier or above) has one of the
       *  buildings the entry counts within `radius` world-metric nodes, or while the seat has none of those.
       *  A `near` affinity on the same id then pulls the spot toward the first one lacking. */
      readonly unlessWithin?: { readonly building: string; readonly radius: number };
      readonly onlyWhen?: SeatCondition;
      /** Holds its line until it stands; without it a grass building with no grass left is passed over. */
      readonly essential?: true;
      /** Stops the count below that tier of the chain, so buildings placed straight at it never meet the
       *  entry. */
      readonly belowTier?: string;
      /** Counts only the joineries of the counted tiers holding that role (`../../joinery-role.ts`). */
      readonly role?: JoineryRole;
      /** Holds the line on the unmet entry, acting on nothing, until its {@link StepHold} is met. */
      readonly holdUntil?: StepHold;
      /** Places the copy without waiting for the crews of those standing (`../steps/holds.ts`). */
      readonly aheadOfCrews?: true;
      /** The buildings that later stand beside this one: the spot is scored by the free ground around it
       *  against their footprints (`../ground/placement.ts`). */
      readonly room?: readonly string[];
      /** The spot is scored by how clear of buildings the ground around it is, where the hunters of a
       *  hunters' house look for game (`../ground/placement.ts`). */
      readonly outskirts?: true;
      /** Searches as a home does, on the far side of the base from the field farms. */
      readonly amongHomes?: true;
      /** Takes an earned workshop's turn while no food turn waits (`../turns.ts`). */
      readonly core?: true;
      /** Keeps the turn of a first new kind, or the earned one, beside a rising site of its own line and when
       *  the seat owns a building of its kind, so it goes up with the bread chain's first buildings. */
      readonly firstRank?: true;
      /** Ranks so only while the seat goes hungry over flour nobody bakes (`../steps/food-first.ts`). */
      readonly firstRankWhileHungry?: true;
      /** Places the entry the moment its building unlocks, over the site pace and ahead of the lanes and the
       *  other lines, unless the seat is attacked (`../turns.ts`). */
      readonly atUnlock?: true;
      /** Raises the entry over the site pace, the rebuild wait and an attack once the seat, near its military
       *  deadline or past it, owns no building of its kind (`../turns.ts`). */
      readonly neverWithout?: true;
      /** Passes over the entry while its building's tier is locked instead of holding its line. */
      readonly lockPasses?: true;
      /** Passes over the entry when its search finds no spot, for a copy on a seat short of ground or a
       *  building the seat can do without. */
      readonly yieldsRoom?: true;
      /** A lone building whose bill takes far more of a good than every other's: it sizes none of the seat's supply lines
       *  (`../../workforce/supply.ts`), so only its rising site draws gatherers and makers. */
      readonly oneOff?: true;
      /** The copy of another building the entry supplies: a seat whose cap leaves it fewer drops the entry with
       *  that copy. */
      readonly serves?: { readonly building: string; readonly count: number };
    }
  /** Upgrade owned buildings up their `upgradeTarget` chain until `count` stand at or above the
   *  named tier, and below `belowTier` when given. */
  | {
      readonly kind: 'upgrade';
      readonly building: string;
      readonly count: number;
      readonly belowTier?: string;
      /** Counts and lifts only the joineries holding that role. */
      readonly role?: JoineryRole;
      // These act as a placement's.
      readonly onlyWhen?: SeatCondition;
      readonly holdUntil?: StepHold;
      readonly lockPasses?: true;
      readonly firstRank?: true;
    }
  /** Wait for `count` (default 1) flag-bound gatherers of the good; the workforce module owns the hire
   *  and keeps at least that many. Posts past the first come out of spare men only, so its line holds
   *  here until the seat has them. A good with no live resource is skipped. */
  | {
      readonly kind: 'collector';
      readonly good: string;
      readonly count?: number;
      /** Holds the line here, hiring nobody, until the game clock reaches it. */
      readonly fromTick?: number;
      /** Holds the line here, hiring nobody, until its {@link StepHold} is met. */
      readonly holdUntil?: StepHold;
      /** Passes the entry over, its posts released, while the seat stores that many units of the good, and
       *  until it falls under half of them again once nobody gathers it. */
      readonly stockedAt?: number;
    }
  /** Keep the seat's defence at its wants: a tower wherever the defence circles leave a building or the front
   *  short. Unlike the counted entries it re-arms whenever a later building lands short, so the tower count
   *  is dynamic. */
  | {
      readonly kind: 'towerCoverage';
      readonly building: string;
      /** By default `OPENING_DEFENCE` (`../towers/tower-defence.ts`). */
      readonly defence?: DefenceWants;
      /** Runs beside the lines once every counted step before it in its line stands met and the game clock
       *  reaches `fromTick`: it holds one site of its building at a time, taken out of the clock's site count,
       *  never stalls the steps behind it, and they never wait on it. */
      readonly lane?: true;
      readonly fromTick?: number;
      /** Holds a line's ring as a placement's. */
      readonly holdUntil?: StepHold;
      /** Raises only `building`'s own tier and lifts no standing tower. */
      readonly lowerTier?: true;
    }
  /** The same rule over the seat's stores: every owned building within `radius` nodes of the base or a
   *  warehouse, so goods never travel far to a store. */
  | {
      readonly kind: 'storeCoverage';
      readonly building: string;
      readonly radius: number;
      readonly lane?: true;
      readonly fromTick?: number;
    }
  /** Keep the homes' family slots ahead of the seat's women (`../steps/housing.ts`): always a lane, its home
   *  sites paced by the seat's food stage. Unlike the coverage lanes its first site is one of the clock's
   *  sites, so it reserves none while it waits, and the further ones stand beyond the clock. `building` is
   *  the home chain's base tier: the lane raises and upgrades homes of its tiers, at most `count` of them,
   *  and a cap under its id cuts that. */
  | {
      readonly kind: 'housing';
      readonly building: string;
      readonly count: number;
    };

export type PlaceEntry = Extract<BuildOrderEntry, { kind: 'place' }>;
export type CoverageEntry = Extract<BuildOrderEntry, { kind: 'towerCoverage' | 'storeCoverage' }>;
export type HousingEntry = Extract<BuildOrderEntry, { kind: 'housing' }>;
/** A step that opens a new building's site. */
export type SiteEntry = PlaceEntry | CoverageEntry | HousingEntry;

/** Whether `entry` is a lane running beside the lines rather than a step of its line. */
export function isLaneEntry(entry: BuildOrderEntry): boolean {
  if (entry.kind === 'housing') return true;
  return (entry.kind === 'towerCoverage' || entry.kind === 'storeCoverage') && entry.lane === true;
}

export type { BuildLineId, StepKey };

export interface BuildLine {
  readonly id: BuildLineId;
  readonly steps: readonly BuildOrderEntry[];
}

/** A seat's build order: its lines, and the priority in which a free construction site goes to their
 *  ready steps, first id first; a line the priority leaves out comes after, in declaration order. */
export interface BuildOrder {
  readonly lines: readonly BuildLine[];
  readonly priority: readonly BuildLineId[];
}

export function stepKey(line: BuildLineId, step: number): StepKey {
  return `${line}:${step}`;
}

const sortedLines = new WeakMap<BuildOrder, readonly BuildLine[]>();

/** `order`'s lines in its priority order. */
export function linesByPriority(order: BuildOrder): readonly BuildLine[] {
  const known = sortedLines.get(order);
  if (known !== undefined) return known;
  const rank = (line: BuildLine): number => {
    const at = order.priority.indexOf(line.id);
    return at < 0 ? order.priority.length : at;
  };
  const sorted = [...order.lines].sort((a, b) => rank(a) - rank(b));
  sortedLines.set(order, sorted);
  return sorted;
}

const flatSteps = new WeakMap<BuildOrder, readonly BuildOrderEntry[]>();

/** Every step of `order`, line after line, for the readers that only ask what the order holds. */
export function orderSteps(order: BuildOrder): readonly BuildOrderEntry[] {
  const known = flatSteps.get(order);
  if (known !== undefined) return known;
  const steps = order.lines.flatMap((line) => line.steps);
  flatSteps.set(order, steps);
  return steps;
}

/** `skip` (not expressible in this content set, nothing left to collect, enough of it stored, or a
 *  discovery the seat can never make) counts as done for sequencing. */
export type EntryStatus = 'skip' | 'satisfied' | 'unmet';

/** Each line's step statuses, in step order, by line id. `heldCollectors` names the unmet collector steps
 *  their `holdUntil` holds this decision, which `lineStatuses` works out for the workforce's
 *  `collectorGoodsWanted`. */
export interface LineStatuses extends ReadonlyMap<BuildLineId, readonly EntryStatus[]> {
  readonly heldCollectors?: ReadonlySet<BuildOrderEntry>;
}

/** Whether `caps` leave the seat fewer copies than the one `entry` `serves`. */
export function servesCappedCopy(entry: BuildOrderEntry, caps: Readonly<Record<string, number>>): boolean {
  if (entry.kind !== 'place' || entry.serves === undefined) return false;
  return (caps[entry.serves.building] ?? entry.serves.count) < entry.serves.count;
}

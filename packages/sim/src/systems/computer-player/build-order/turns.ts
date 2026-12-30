import { BUILDING_KIND, type BuildingType } from '@open-northland/data';
import { Building, playerPlacementTribes, UnderConstruction, Upgrading } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { buildingTypeByContentId, countedTiers } from '../../ai-shared/content-lookup.js';
import type { SystemContext } from '../../context.js';
import { buildingEnabled, houseRaiseEnabled } from '../../progression/index.js';
import { houseNationOf } from '../../readviews/index.js';
import { FOOD_GROWS_FROM_TICKS } from '../game-phase.js';
import { BARRACKS_STANDS_BEFORE_TICKS, beforeDeadlineLead } from '../military/deadline.js';
import type { TechnologyTable } from '../technology/requirements.js';
import { MORE_FOOD_LINE } from './order/default-order.js';
import {
  type BuildLine,
  type BuildOrder,
  type BuildOrderEntry,
  isLaneEntry,
  type LineStatuses,
  type PlaceEntry,
  type StepHold,
} from './order/entries.js';
import { DEFENCE_LINES } from './order/seat-order.js';
import { flourLiesUnbaked, foodChainStep, seatFoodFailing } from './steps/food-first.js';
import type { DecisionMemo } from './steps/memo.js';
import { entryStatus, upgradeCandidate, upgradeFilter } from './steps/status.js';
import { upgradeReach } from './supply/upgrade-reach.js';

/** A line's turn at a free site, the lower first. A `firstRank` step keeps the turn of a first new kind, the
 *  earned one once discovered, beside a rising site of its line and as another of a kind the seat owns (owner
 *  ruling: the first brewery, its herb hut, hive and well rank with the bakery; on magiczny_las the hive,
 *  unlocked with the brewery, waited out the brewery's eight to ten minute site in the rising turn, and the
 *  brewery brews nothing without honey). */
export const TURN = {
  /** A defence line ({@link DEFENCE_LINES}) with no rising site of its own while the seat's defence comes
   *  first: on mroczny_las a seat defending from the first minute otherwise gave every freed site to its
   *  earned workshops and raised no barracks before the scripted wave. */
  defence: 0,
  /** A next placement waiting on the military deadline ({@link deadlineStep}), even beside a rising site of
   *  its own; it takes the earned workshops' extra site too (owner ruling: the barracks stands a bit before
   *  the deadline; on krwawa_rzeka and magiczny_las under a 60-minute peace, with every site of the pace
   *  taken, it waited behind the economy until minute 60-90). */
  due: 1,
  /** On a seat whose food production is missing ({@link seatFoodFailing}), a step ready to raise the first of
   *  a food chain kind, a rising site of its line or not. It comes ahead of the lanes too, and takes the extra
   *  site only as an earned workshop (owner ruling: food before the population, weapons and joiner). So does a
   *  step of the line that raises more food houses ({@link MORE_FOOD_LINE}), which takes the extra site as well:
   *  it waited ten to twenty minutes behind half-built homes, a temple and a mint while the town went hungry. */
  food: 2,
  /** No rising site and a next step raising a workshop the seat lacks whose discovery it earned
   *  ({@link earnedWorkshop}), or a `core` step while no food turn waits: as a new kind the school never won a
   *  freed site from the earned workshops, and ahead of the food it beat the mill and bakery. */
  earned: 3,
  /** No rising site and a next step raising a kind the seat lacks, or a copy placed ahead of the crews (owner
   *  ruling: a tunic seat's second tailor shop lost every freed site to new kinds until game minute 37-83 on
   *  krwawa_rzeka). */
  newKind: 4,
  /** No rising site. */
  more: 5,
  /** A site of its own still rising. */
  rising: 6,
} as const;

/** Whether `entry` goes up at its building's unlock ({@link BuildOrderEntry} `atUnlock`). */
export function atUnlockStep(entry: BuildOrderEntry): entry is PlaceEntry {
  return entry.kind === 'place' && entry.atUnlock === true;
}

/** Whether some `atUnlock` step of `order` raises a kind the seat owns none of and may raise now, the cheap
 *  test before the decision reads the lines' statuses for {@link atUnlockStep} placements. */
export function atUnlockPending(
  world: World,
  ctx: SystemContext,
  player: number,
  order: BuildOrder,
  owned: readonly Entity[],
): boolean {
  const tribe = playerPlacementTribes(world, player)?.[0];
  if (tribe === undefined) return false;
  let ownedTypes: Set<number> | undefined;
  for (let i = 0; i < order.lines.length; i++) {
    const line = order.lines[i] as BuildLine;
    for (let j = 0; j < line.steps.length; j++) {
      const entry = line.steps[j] as BuildOrderEntry;
      if (!atUnlockStep(entry)) continue;
      const type = buildingTypeByContentId(ctx.content, entry.building);
      if (type === undefined || !buildingEnabled(world, ctx, player, tribe, type.typeId)) continue;
      ownedTypes ??= new Set(owned.map((e) => world.get(e, Building).buildingType));
      const tiers = countedTiers(ctx.content, type, entry.belowTier);
      if (![...tiers].some((kind) => ownedTypes?.has(kind) === true)) return true;
    }
  }
  return false;
}

/** Whether `entry` goes up at once when the seat owns none of its kind ({@link BuildOrderEntry}
 *  `neverWithout`). */
export function neverWithoutStep(entry: BuildOrderEntry): entry is PlaceEntry {
  return entry.kind === 'place' && entry.neverWithout === true;
}

/** Whether the seat should own the building of some {@link neverWithoutStep} of `order` by now and has not
 *  even a site of it: its military deadline lies within the time its barracks is to stand before it. */
export function neverWithoutMissing(
  world: World,
  ctx: SystemContext,
  player: number,
  order: BuildOrder,
  owned: readonly Entity[],
): boolean {
  if (beforeDeadlineLead(world, ctx, player, BARRACKS_STANDS_BEFORE_TICKS)) return false;
  return order.lines.some((line) =>
    line.steps.some((entry) => {
      if (!neverWithoutStep(entry)) return false;
      const type = buildingTypeByContentId(ctx.content, entry.building);
      if (type === undefined) return false;
      const tiers = countedTiers(ctx.content, type, entry.belowTier);
      return !owned.some((e) => tiers.has(world.get(e, Building).buildingType));
    }),
  );
}

/** Whether `entry` ranks with the bread chain's first buildings ({@link BuildOrderEntry} `firstRank`). */
export function firstRankStep(entry: BuildOrderEntry): boolean {
  return (entry.kind === 'place' || entry.kind === 'upgrade') && entry.firstRank === true;
}

/** Whether `entry` ranks so while the seat goes hungry over flour nobody bakes. */
function hungryStep(entry: BuildOrderEntry): boolean {
  return entry.kind === 'place' && entry.firstRankWhileHungry === true;
}

/** Whether `entry` is a placement its line holds until the military deadline's lead: once the hold opens
 *  it takes the next free site; while it holds, its line acts on nothing, so the turn costs no site. */
export function deadlineStep(entry: BuildOrderEntry): boolean {
  return entry.kind === 'place' && entry.holdUntil !== undefined && waitsOnDeadline(entry.holdUntil);
}

function waitsOnDeadline(hold: StepHold): boolean {
  if (hold.kind === 'all' || hold.kind === 'any') return hold.holds.some(waitsOnDeadline);
  return hold.kind === 'deadline';
}

/** What {@link turnOrder} ranks the lines by. */
export interface TurnRead {
  readonly world: World;
  readonly ctx: SystemContext;
  readonly player: number;
  readonly owned: readonly Entity[];
  /** The order's lines, in priority order. */
  readonly lines: readonly BuildLine[];
  readonly statuses: LineStatuses;
  readonly memo: DecisionMemo;
  /** The seat's technology table while its progression gates apply. */
  readonly gated: TechnologyTable | null;
  /** Whether the seat's defence comes first. */
  readonly defending: boolean;
  /** Whether the seat's food production is missing ({@link seatFoodFailing}). */
  readonly foodFailing: boolean;
  /** Whether an unmet step is passed over, so it never heads its line. */
  readonly passed: (entry: BuildOrderEntry) => boolean;
  /** Whether an unmet step is ready for a site rather than held or waiting on a discovery. */
  readonly ready: (entry: BuildOrderEntry) => boolean;
}

/** A line's {@link TURN}, and whether it may take the earned workshops' site over the pace. */
export interface LineTurn {
  readonly line: BuildLine;
  readonly turn: number;
  readonly extraSite: boolean;
}

/** The lines, stable in priority order, by {@link TURN}, each with its turn. */
export function turnOrder(read: TurnRead): LineTurn[] {
  const { world, ctx, player, owned, memo } = read;
  const standing = owned.filter((e) => !world.has(e, UnderConstruction) || world.has(e, Upgrading));
  const ownedTypes = new Set(owned.map((e) => world.get(e, Building).buildingType));
  /** Whether the seat owns a building `entry` counts, so the step adds another of a kind it has. */
  const ownsKind = (entry: BuildOrderEntry, type: BuildingType): boolean => {
    // An unmet role step has no building of its tiers holding the role, so it raises a kind the seat lacks.
    if (entry.kind === 'place' && entry.role !== undefined) return false;
    const below = entry.kind === 'place' || entry.kind === 'upgrade' ? entry.belowTier : undefined;
    for (const kind of countedTiers(ctx.content, type, below)) if (ownedTypes.has(kind)) return true;
    return false;
  };
  const heads = read.lines.map((line) => {
    const statuses = read.statuses.get(line.id) ?? [];
    let next: BuildOrderEntry | undefined;
    let rising = false;
    for (let step = 0; step < line.steps.length; step++) {
      const entry = line.steps[step] as BuildOrderEntry;
      if (isLaneEntry(entry)) continue;
      const status = statuses[step];
      if (
        !rising &&
        status === 'satisfied' &&
        entryStatus(world, ctx, player, standing, entry, memo, false) === 'unmet'
      )
        rising = true;
      if (status === 'unmet' && !read.passed(entry)) next ??= entry;
      if (rising && next !== undefined) break;
    }
    const type =
      next === undefined || next.kind === 'collector'
        ? undefined
        : buildingTypeByContentId(ctx.content, next.building);
    // The food turn raises the first of a food chain kind; copies wait their turn like any other.
    const feeds =
      read.foodFailing &&
      next !== undefined &&
      type !== undefined &&
      foodChainStep(ctx, next) &&
      !ownsKind(next, type) &&
      read.ready(next);
    return { line, next, type, rising, feeds };
  });
  const foodWaits = heads.some((head) => head.feeds);
  const growsFood = ctx.tick >= FOOD_GROWS_FROM_TICKS;
  const rank = (head: (typeof heads)[number]): Omit<LineTurn, 'line'> => {
    const { line, next, type, rising, feeds } = head;
    const plain = (turn: number): Omit<LineTurn, 'line'> => ({
      turn,
      extraSite: turn === TURN.due || turn === TURN.earned,
    });
    if (read.defending && !rising && next !== undefined && DEFENCE_LINES.includes(line.id))
      return plain(TURN.defence);
    // A later step met by a rising site, such as a tower upgrade met by a ring tower raised at the upper
    // tier, never puts a deadline step behind the economy.
    if (next !== undefined && deadlineStep(next)) return plain(TURN.due);
    const earned = type !== undefined && earnedWorkshop(read.gated, type);
    if (feeds) return { turn: TURN.food, extraSite: earned };
    if (growsFood && next !== undefined && line.id === MORE_FOOD_LINE)
      return { turn: TURN.food, extraSite: true };
    const ranked =
      next !== undefined &&
      (firstRankStep(next) || (hungryStep(next) && flourLiesUnbaked(world, ctx, player)));
    if (rising && !ranked) return plain(TURN.rising);
    if (next === undefined || next.kind === 'collector' || type === undefined) return plain(TURN.newKind);
    if (!ranked && ownsKind(next, type))
      return plain(next.kind === 'place' && next.aheadOfCrews === true ? TURN.newKind : TURN.more);
    if (earned || (next.kind === 'place' && next.core === true && !foodWaits)) return plain(TURN.earned);
    return plain(TURN.newKind);
  };
  return heads.map((head) => ({ line: head.line, ...rank(head) })).sort((a, b) => a.turn - b.turn);
}

/**
 * Whether `type` is a workshop a discovery opens for the seat (its `gated` technology row asks for a job
 * or a good). Owner ruling: once a trade is discovered its building goes up promptly, the apprentice who
 * earned it waiting to move in; on magiczny_las and diamentowa_dolina the opening's home upgrades and the
 * tower ring took the two opening sites for five to twenty game minutes after the mill, animal farm and
 * smithy were discovered. A locked step still holds its line, so the turn only matters once it opens.
 */
function earnedWorkshop(gated: TechnologyTable | null, type: BuildingType): boolean {
  if (gated === null || type.kind !== BUILDING_KIND.workplace) return false;
  const row = gated.houses.get(type.typeId);
  return row !== undefined && row.jobs.length + row.goods.length > 0;
}

/** Whether `entry` is passed over rather than holding its line while its building's tier is locked. */
export function lockPasses(entry: BuildOrderEntry): boolean {
  return (entry.kind === 'place' || entry.kind === 'upgrade') && entry.lockPasses === true;
}

/** Whether `entry`'s building is one the seat cannot raise yet: a placed tier not enabled for the seat's
 *  placement tribe, or an upgrade whose candidate's next tier is not, so an upgrade still rises as far as
 *  the seat may ({@link upgradeReach}). A seat with no placement tribe holds rather than passes. */
export function stepLocked(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  tribe: number | undefined,
  entry: BuildOrderEntry,
  memo: DecisionMemo,
): boolean {
  if (tribe === undefined || entry.kind === 'collector') return false;
  const type = buildingTypeByContentId(ctx.content, entry.building);
  if (type === undefined) return false;
  if (entry.kind !== 'upgrade') return !buildingEnabled(world, ctx, player, tribe, type.typeId);
  const index = contentIndex(ctx.content);
  const candidate = upgradeCandidate(world, ctx, owned, type, upgradeFilter(world, ctx, player, entry, memo));
  if (candidate === null) return false;
  const building = world.get(candidate, Building);
  const next = index.buildings.get(building.buildingType)?.upgradeTarget;
  return (
    next !== undefined && !houseRaiseEnabled(world, ctx, player, houseNationOf(ctx.content, building), next)
  );
}

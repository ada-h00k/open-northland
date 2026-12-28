import type { BuildingType } from '@open-northland/data';
import { Building } from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import { contentIndex } from '../../../core/content-index.js';
import { buildingTypeByContentId } from '../../ai-shared/content-lookup.js';
import type { SystemContext } from '../../context.js';
import { buildingEnabled } from '../../progression/index.js';
import { houseLookOf } from '../../readviews/index.js';
import type { BuildDecision } from './decision.js';
import { towerUpgradeWaits } from './ground/front.js';
import { placementPassesOver, placementSpot, siteCommand } from './ground/placement.js';
import type { BuildOrderEntry, CoverageEntry, HousingEntry } from './order/entries.js';
import { housingPick } from './steps/housing.js';
import { sourcedTiers } from './supply/bill-sources.js';
import { directTier } from './supply/direct-tier.js';
import { suppliedUpgrade } from './supply/upgrade-supply.js';
import { towerUpgradePays } from './supply/upper-tower.js';
import {
  coverageOf,
  coverageSpotSearch,
  firstUncovered,
  type TowerCoverage,
} from './towers/tower-coverage.js';
import { towerPlan, towerSpot, towerToUpgrade } from './towers/tower-defence.js';

/**
 * What a line makes of an unmet step this decision. A serving placement with no room beside what it
 * serves, a grass building with no grass left for it, or a coverage step with no target it can cover, is
 * passed over: the workshop still runs, slower, and the goods still travel, only farther, while a stalled
 * line would not, and gatherers felling trees free no grass where the map has none. A passed-over step holds
 * neither its line nor the lanes and moves neither the frontier nor the stall record. Every other unmet step
 * acts, carrying the placement its search found when it is one of those kinds.
 */
export type Verdict =
  { readonly kind: 'pass' } | { readonly kind: 'act'; readonly placement: PlayerCommand | null };

export const ACTS: Verdict = { kind: 'act', placement: null };

export const PASSED_OVER: Verdict = { kind: 'pass' };

/** Whether an unmet `entry` is one its line passes over rather than stalls on when its search finds
 *  nothing. */
export function passesOver(ctx: SystemContext, entry: BuildOrderEntry, tribe: number | undefined): boolean {
  if (entry.kind === 'towerCoverage' || entry.kind === 'storeCoverage') return true;
  return entry.kind === 'place' && placementPassesOver(ctx, entry, tribe);
}

/** The {@link Verdict} on an unmet `entry` its line may pass over ({@link passesOver}). */
export function searchVerdict(decision: BuildDecision, entry: BuildOrderEntry): Verdict {
  const { ctx, player, tribe } = decision;
  switch (entry.kind) {
    case 'place': {
      if (!placementPassesOver(ctx, entry, tribe)) return ACTS;
      const type = directTier(decision, entry);
      if (type === undefined) return ACTS;
      const spot = placementSpot(decision, type, entry);
      return spot === null
        ? PASSED_OVER
        : { kind: 'act', placement: siteCommand(ctx, type, spot, tribe, player) };
    }
    case 'towerCoverage':
    case 'storeCoverage': {
      const placed = coverageCommand(decision, entry);
      return placed === null ? PASSED_OVER : { kind: 'act', placement: placed };
    }
    case 'upgrade':
    case 'collector':
    case 'housing':
      return ACTS;
  }
}

/** The housing lane's next site ({@link housingPick}) as a command, or null when it has none. */
export function housingCommand(decision: BuildDecision, entry: HousingEntry): PlayerCommand | null {
  const pick = housingPick(decision, entry);
  if (pick === null) return null;
  if (pick.kind === 'upgrade')
    return { kind: 'upgradeBuilding', building: pick.building, target: pick.target };
  return siteCommand(decision.ctx, pick.type, pick.spot, decision.tribe, decision.player);
}

/**
 * The site a coverage entry raises next, or null when no target has a legal spot: a tower ring's
 * ({@link towerCommand}), or a store ring's first target with one, in target order, a flag beyond the
 * seat's build reach or ground another store already serves passed over, at the tier {@link directTier}
 * picks. Nothing while the entry's own tier is not enabled yet.
 */
export function coverageCommand(decision: BuildDecision, entry: CoverageEntry): PlayerCommand | null {
  const { world, ctx, player, owned, tribe } = decision;
  const base = buildingTypeByContentId(ctx.content, entry.building);
  if (base === undefined) return null; // unreachable after 'skip', kept for the type system
  if (!buildingEnabled(world, ctx, player, tribe, base.typeId)) return null;
  const lowerTier = entry.kind === 'towerCoverage' && entry.lowerTier === true;
  const type = lowerTier ? base : (directTier(decision, entry) ?? base);
  const coverage = coverageOf(world, ctx, player, entry);
  if (coverage.by === 'tower') return towerCommand(decision, coverage, type, lowerTier ? undefined : base);
  const spotFor = coverageSpotSearch(decision, type, coverage);
  const spot = firstUncovered(world, ctx, player, owned, coverage, spotFor);
  return spot === null ? null : siteCommand(ctx, type, spot, tribe, player);
}

/** A short tower ring's next command (`./towers/tower-defence.ts`): the upgrade of a standing `lower` tower
 *  that lifts its defence, while the seat may start one, else a new tower of `type` where the plan's
 *  first short target gains most. A ring that lifts no tower names no `lower`. */
function towerCommand(
  decision: BuildDecision,
  coverage: TowerCoverage,
  type: BuildingType,
  lower: BuildingType | undefined,
): PlayerCommand | null {
  const { world, ctx, player, owned, tribe } = decision;
  const plan = towerPlan(world, ctx, player, owned, coverage);
  if (plan === null || plan.short.length === 0) return null;
  const upper =
    lower?.upgradeTarget === undefined
      ? undefined
      : contentIndex(ctx.content).buildings.get(lower.upgradeTarget);
  if (
    upper !== undefined &&
    buildingEnabled(world, ctx, player, tribe, upper.typeId) &&
    !towerUpgradeWaits(world, ctx, player, upper.id) &&
    lower !== undefined &&
    towerUpgradePays(world, ctx, player, owned, lower, plan.wish)
  ) {
    const candidate = towerToUpgrade(world, ctx, owned, plan, upper);
    const tiers =
      candidate === null
        ? []
        : sourcedTiers(
            world,
            ctx,
            player,
            houseLookOf(ctx.content, world.get(candidate, Building)),
            [upper.typeId],
            decision.made,
          );
    const reach =
      candidate === null ? undefined : suppliedUpgrade(world, ctx, player, owned, candidate, tiers);
    if (candidate !== null && reach !== undefined)
      return { kind: 'upgradeBuilding', building: candidate, target: reach };
  }
  const spot = towerSpot(decision, plan, type);
  return spot === null ? null : siteCommand(ctx, type, spot, tribe, player);
}

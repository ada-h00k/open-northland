import { Building } from '../../../../components/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { buildingTypeByContentId, countedTiers } from '../../../ai-shared/content-lookup.js';
import type { SystemContext } from '../../../context.js';
import { tierWithoutRoom } from '../../../footprint/index.js';
import { houseRaiseEnabled } from '../../../progression/index.js';
import { houseNationOf } from '../../../readviews/index.js';
import type { EntryStatus } from '../order/entries.js';
import { type BuildOrderEntry, isLaneEntry } from '../order/entries.js';

/** The tiers the upgrade step at `entryIndex` of its line's `steps` may raise `candidate` to, ascending from
 *  its next tier, as far as the unmet upgrade steps right after it on the same chain want, so one site jumps
 *  the whole run. The list stops below the first tier the seat has not enabled or its ground has no room for,
 *  the checks `upgradeBuilding` itself makes. Lanes and skipped steps do not break a run. */
export function upgradeReach(
  world: World,
  ctx: SystemContext,
  player: number,
  steps: readonly BuildOrderEntry[],
  statuses: readonly EntryStatus[],
  entryIndex: number,
  candidate: Entity,
): readonly number[] {
  const top = wantedTop(ctx, steps, statuses, entryIndex);
  if (top === undefined) return [];
  const index = contentIndex(ctx.content);
  const building = world.get(candidate, Building);
  const tiers: number[] = [];
  const roomless = tierWithoutRoom(world, ctx, candidate);
  for (let tier = index.buildings.get(building.buildingType)?.upgradeTarget; tier !== undefined; ) {
    if (
      tier === roomless ||
      tiers.includes(tier) ||
      !houseRaiseEnabled(world, ctx, player, houseNationOf(ctx.content, building), tier)
    )
      break;
    tiers.push(tier);
    if (tier === top) break;
    tier = index.buildings.get(tier)?.upgradeTarget;
  }
  return tiers;
}

/** The highest tier the run of upgrade steps starting at `entryIndex` wants. */
function wantedTop(
  ctx: SystemContext,
  steps: readonly BuildOrderEntry[],
  statuses: readonly EntryStatus[],
  entryIndex: number,
): number | undefined {
  const first = steps[entryIndex];
  if (first?.kind !== 'upgrade') return undefined;
  const firstType = buildingTypeByContentId(ctx.content, first.building);
  if (firstType === undefined) return undefined;
  const counting = [countedTiers(ctx.content, firstType, first.belowTier)];
  let top = firstType.typeId;
  for (let i = entryIndex + 1; i < steps.length; i++) {
    const entry = steps[i];
    const status = statuses[i];
    if (entry === undefined || status === 'skip' || isLaneEntry(entry)) continue;
    if (entry.kind !== 'upgrade' || status !== 'unmet') break;
    const type = buildingTypeByContentId(ctx.content, entry.building);
    if (type === undefined || !counting.every((tiers) => tiers.has(type.typeId))) break;
    counting.push(countedTiers(ctx.content, type, entry.belowTier));
    top = type.typeId;
  }
  return top;
}

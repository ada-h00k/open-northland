import { CurrentAtomic, ErectSignpostOrder, PlayerOrder, TrainingOrder } from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { postingRank } from '../../ai-shared/workforce/experience.js';
import type { SpareForce } from '../../ai-shared/workforce/pool.js';
import type { SystemContext } from '../../context.js';
import { isUnwed } from '../../family/eligibility.js';
import { scoutJobType } from '../../readviews/index.js';
import type { BuildOrder } from '../build-order/order/entries.js';
import {
  boostErrandWaiting,
  lookoutsWanted,
  nextLivestockCatch,
  nextScoutChest,
  nextSignpostTarget,
  nextStaleZoneTarget,
  scoutHeldForBuilders,
  scoutingOpen,
} from './index.js';

/** The scout hire and retire: one scout exists while any of his duties has work (`./index.ts`), and beside
 *  him the lookouts a large seat posts ({@link lookoutsWanted}), a man a decision; an
 *  idle one turns back into a builder, as does every free one while the seat holds its scout
 *  ({@link scoutHeldForBuilders}), and one mid-action is left alone because `setJob` cancels the running
 *  atomic. Only an unwed man is hired, not one walking to his wedding either (authored: a scout is away on a mission and his wife would
 *  wait forever). The hire ignores the seat's `guideBuild` toggle, which gates only the module that
 *  orders him, so a seat with GuideBuild off still pays for a scout. */
export function allocateScout(
  world: World,
  ctx: SystemContext,
  player: number,
  order: BuildOrder,
  scouts: readonly Entity[],
  force: SpareForce,
  builderJob: number | null,
): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  const scoutJob = scoutJobType(ctx.content);
  const unwed = (e: Entity): boolean => isUnwed(world, e);
  // Asked only when the answer decides a hire or an idle scout's keep: a busy scout keeps his job either
  // way, and a satisfied lattice has to scan every ring to answer null. The duties probe cheapest first,
  // whatever their rank, so the herd scan and the stale zones short-circuit the lattice.
  let scoutWork: boolean | undefined;
  const hasScoutWork = (): boolean => {
    scoutWork ??=
      nextLivestockCatch(world, ctx, player) !== null ||
      boostErrandWaiting(world, ctx, player) !== null ||
      nextScoutChest(world, ctx, player) !== null ||
      (scoutingOpen(world, ctx, player) && nextStaleZoneTarget(world, ctx, player, order) !== null) ||
      nextSignpostTarget(world, ctx, player, order) !== null;
    return scoutWork;
  };
  // A seat of few start men holds its scout as a builder for the first game minutes (owner ruling).
  const held = scoutHeldForBuilders(world, ctx, player);
  const lookouts = scoutingOpen(world, ctx, player) ? lookoutsWanted(world, ctx, player, scouts) : 0;
  const short = scouts.length === 0 || scouts.length < 1 + lookouts;
  if (scoutJob !== null && !held && short && force.any(unwed) && (lookouts > 0 || hasScoutWork())) {
    const spare = force.take(unwed, postingRank(world, ctx, scoutJob));
    if (spare !== null) commands.push({ kind: 'setJob', entity: spare, jobType: scoutJob });
  }
  for (const [i, scout] of scouts.entries()) {
    if (!scoutFree(world, scout) || builderJob === null) continue;
    if (i > 0 && i <= lookouts) continue;
    if (i === 0 && scoutJob !== null && !held && (lookouts > 0 || hasScoutWork())) continue; // the working scout - keep
    commands.push({ kind: 'setJob', entity: scout, jobType: builderJob });
  }
  return commands;
}

/** Whether a scout may change trade: not mid-action, which `setJob` would cancel, on no order and at no course. */
export function scoutFree(world: World, scout: Entity): boolean {
  return !(
    world.has(scout, CurrentAtomic) ||
    world.has(scout, ErectSignpostOrder) ||
    world.has(scout, PlayerOrder) ||
    world.has(scout, TrainingOrder)
  );
}

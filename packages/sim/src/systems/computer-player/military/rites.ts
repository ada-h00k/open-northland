import {
  deathRecords,
  Engagement,
  isPlayerDead,
  ownerOf,
  type Rite,
  seatGraceOf,
  seatPeaceEndTick,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { graceForBothRites, mayCallRite } from '../../lifecycle/temple/index.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { isFighter } from '../../readviews/index.js';
import { minutesToTicks } from '../game-phase.js';

// When a computer seat calls down the rites its grace pays for (`lifecycle/temple/rites.ts`).

/** The men a seat has locked with an enemy from which it calls Divine Care (authored), once they fight
 *  {@link CARE_ENEMIES_ENGAGED} enemy fighters at once or {@link CARE_MEN_FALLEN} of its soldiers fell within
 *  {@link CARE_FALLEN_WITHIN_TICKS}: a clash of two bands or a dear assault on towers, not a scout run down at
 *  the gate. */
export const CARE_MEN_ENGAGED = 8;
export const CARE_ENEMIES_ENGAGED = 6;
export const CARE_MEN_FALLEN = 3;
export const CARE_FALLEN_WITHIN_TICKS = 30 * TICKS_PER_SECOND;
/** One in this many of its soldiers must be locked too (authored): the price follows the whole settlement, and
 *  the care of a man who does not fight is lost. */
export const CARE_ARMY_PART = 4;
/** How far off the end of its peace, and how long past the last soldier it lost, a seat spends the grace Divine
 *  Care would cost on a golden age (authored). */
export const QUIET_TICKS = minutesToTicks(10);

/**
 * The rites `player` calls this decision. Divine Care as a battle joins, since a man's care answers only the
 * blow that would kill him within its two minutes. A golden age while no battle is near ({@link seatQuiet}),
 * and otherwise only once the grace covers both, or the pool is full.
 */
export function riteOrders(world: World, ctx: SystemContext, player: number): readonly PlayerCommand[] {
  const grace = seatGraceOf(world, player);
  if (grace === undefined) return [];
  const call = (rite: Rite): PlayerCommand => ({ kind: 'callRite', player, rite });
  if (mayCallRite(world, ctx, player, 'divineCare') && battleJoined(world, ctx, player))
    return [call('divineCare')];
  if (!mayCallRite(world, ctx, player, 'goldenAge')) return [];
  const both = graceForBothRites(world, ctx, player);
  const covered = both !== undefined && grace.amount >= both;
  return covered || seatQuiet(world, ctx, player) ? [call('goldenAge')] : [];
}

/** Whether `player`'s peace holds for {@link QUIET_TICKS} more, or he lost no soldier for as long, his peace
 *  over that long ago too: the first armies march as it ends. */
function seatQuiet(world: World, ctx: SystemContext, player: number): boolean {
  const peaceEnd = seatPeaceEndTick(world, player);
  if (ctx.tick + QUIET_TICKS < peaceEnd) return true;
  return ctx.tick >= peaceEnd + QUIET_TICKS && fallenSince(world, player, ctx.tick - QUIET_TICKS) === 0;
}

/** Whether enough of `player`'s fighters are locked with an enemy, and the fight is a dear one. */
function battleJoined(world: World, ctx: SystemContext, player: number): boolean {
  const enemies = new Set<Entity>();
  let men = 0;
  const army = ownedFightersOf(world, ctx.content, player);
  for (const e of army) {
    const target = world.tryGet(e, Engagement)?.target;
    if (target === undefined || !world.isAlive(target)) continue;
    const owner = ownerOf(world, target);
    if (owner === undefined || isPlayerDead(world, owner)) continue;
    men++;
    if (isFighter(world, ctx.content, target)) enemies.add(target);
  }
  if (men < CARE_MEN_ENGAGED || men * CARE_ARMY_PART < army.length) return false;
  return (
    enemies.size >= CARE_ENEMIES_ENGAGED ||
    fallenSince(world, player, ctx.tick - CARE_FALLEN_WITHIN_TICKS) >= CARE_MEN_FALLEN
  );
}

/** `player`'s soldiers dead from `tick` on. */
function fallenSince(world: World, player: number, tick: number): number {
  return deathRecords(world, player).filter((death) => death.kind === 'soldier' && death.tick >= tick).length;
}

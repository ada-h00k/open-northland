import {
  deathRecords,
  Engagement,
  isPlayerDead,
  ownerOf,
  type Rite,
  seatGraceOf,
  seatPeaceEndTick,
  TempleRites,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { doesPriestTask, graceForBothRites, mayCallRite } from '../../lifecycle/temple/index.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { isFighter, isPriestJob, personJobOf } from '../../readviews/index.js';
import { assignedWorkers } from '../../stores/assigned-workers.js';
import { minutesToTicks } from '../game-phase.js';

// When a computer seat calls down the rites its grace pays for (`lifecycle/temple/rites.ts`), and who gathers it.

/** The men a seat has locked with an enemy from which it calls Divine Care (authored), once they fight
 *  {@link CARE_ENEMIES_ENGAGED} enemy fighters at once and {@link CARE_MEN_FALLEN} of its soldiers fell within
 *  {@link CARE_FALLEN_WITHIN_TICKS}. Fifty men who ran a raid down lost nobody while the care lasted and met the
 *  army behind it without (observed); in a battle in earnest the first men fall within seconds. */
export const CARE_MEN_ENGAGED = 8;
export const CARE_ENEMIES_ENGAGED = 6;
export const CARE_MEN_FALLEN = 3;
export const CARE_FALLEN_WITHIN_TICKS = 30 * TICKS_PER_SECOND;
/** One in this many of its soldiers must be locked too (authored): the price follows the whole settlement, and
 *  the care of a man who does not fight is lost. */
export const CARE_ARMY_PART = 4;
/** How far off the end of its peace a seat still spends the grace Divine Care would cost on a golden age
 *  (authored): about what its priests take to gather an age's price again, at the coin a minute they were seen to
 *  burn. */
export const AGE_REGAIN_TICKS = minutesToTicks(20);

/**
 * The rites `player` calls this decision. Divine Care as a battle joins, since a man's care answers only the
 * blow that would kill him while it lasts. Owner ruling: the grace is kept for it, so a golden age comes only deep in
 * the peace ({@link AGE_REGAIN_TICKS}), and otherwise once the grace covers both, or the pool is full. An age called
 * between two battles, however quiet the minutes before, left the next one without the care (observed).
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
  const deepInPeace = ctx.tick + AGE_REGAIN_TICKS < seatPeaceEndTick(world, player);
  return covered || deepInPeace ? [call('goldenAge')] : [];
}

/**
 * The orders that share the work of each temple with rites among `owned`: with two priests or more the first gathers
 * grace alone, and one left by himself does both. A priest blesses before he burns, and round a large army somebody
 * always wants his blessing: up to a score of coins lay in the temple while none was burnt (observed).
 */
export function priestTaskOrders(
  world: World,
  ctx: SystemContext,
  owned: readonly Entity[],
): readonly PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  for (const temple of owned) {
    if (!world.has(temple, TempleRites)) continue;
    const priests = assignedWorkers(world, temple).filter((e) =>
      isPriestJob(ctx.content, personJobOf(world, ctx.content, e)),
    );
    const gatherer = priests.length > 1 ? priests[0] : undefined;
    for (const entity of priests) {
      if (doesPriestTask(world, entity, temple, 'bless') === (entity !== gatherer)) continue;
      commands.push(
        entity === gatherer
          ? { kind: 'setPriestTask', entity, task: 'grace', order: 'only' }
          : { kind: 'setPriestTask', entity, task: 'bless', order: 'on' },
      );
    }
  }
  return commands;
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
    enemies.size >= CARE_ENEMIES_ENGAGED &&
    fallenSince(world, player, ctx.tick - CARE_FALLEN_WITHIN_TICKS) >= CARE_MEN_FALLEN
  );
}

/** `player`'s soldiers dead from `tick` on. */
function fallenSince(world: World, player: number, tick: number): number {
  return deathRecords(world, player).filter((death) => death.kind === 'soldier' && death.tick >= tick).length;
}

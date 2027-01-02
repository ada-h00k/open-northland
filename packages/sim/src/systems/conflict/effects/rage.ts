import { Age, Health, Rage } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { isFighterArmed } from '../../equipment/fighter-arms.js';
import { carriedGoodWith, spendSip } from '../../equipment/index.js';
import { armedAtRange } from '../weapons.js';

/** A blow in the last seconds of a rage drinks the next sip and extends it; an earlier one saves the
 *  sip. Our rule. */
export const RAGE_RENEWAL_SECONDS = 3;

const PERCENT = 100;

/**
 * A blow of `e` took hitpoints or one took `e`'s: a fighter (soldier, hero or fighting monster) who carries
 * a rage draught and is not armed at range drinks a sip. Outside a rage the sip starts one; in its last
 * {@link RAGE_RENEWAL_SECONDS} it extends the rage by its length; a spent body drinks none.
 */
export function stirRage(world: World, ctx: SystemContext, e: Entity): void {
  const running = world.tryGet(e, Rage);
  if (running !== undefined) {
    if (running.phase === 'spent') return;
    if (running.until - ctx.tick > RAGE_RENEWAL_SECONDS * TICKS_PER_SECOND) return;
  }
  const draught = carriedGoodWith(world, ctx.content, e, 'rage');
  if (draught === null || world.has(e, Age) || !isFighterArmed(world, ctx, e, 'melee')) return;
  const health = world.tryGet(e, Health);
  if (health === undefined || health.hitpoints <= 0) return;
  spendSip(world, ctx, e, draught);
  const rage = draught.value;
  world.add(e, Rage, {
    phase: 'raging',
    until: Math.max(running?.until ?? ctx.tick, ctx.tick) + rage.seconds * TICKS_PER_SECOND,
    goodType: draught.goodType,
    attackPacePct: rage.attackPacePct,
    walkPacePct: rage.walkPacePct,
    damageTakenPct: rage.damageTakenPct,
  });
}

/** End each rage phase on its tick, and a rage at once for a man re-armed with a weapon that shoots: it
 *  leaves its body spent, and the spent body recovers. Work scales with the bodies a draught is at work
 *  in. */
export function rageSystem(world: World, ctx: SystemContext): void {
  for (const e of world.query(Rage)) {
    const rage = world.get(e, Rage);
    if (rage.until > ctx.tick && (rage.phase === 'spent' || !armedAtRange(world, ctx, e))) continue;
    const spent = contentIndex(ctx.content).goods.get(rage.goodType)?.equip?.rage;
    if (rage.phase === 'spent' || spent === undefined || spent.spentSeconds === 0) {
      world.remove(e, Rage);
      continue;
    }
    world.add(e, Rage, {
      phase: 'spent',
      until: ctx.tick + spent.spentSeconds * TICKS_PER_SECOND,
      goodType: rage.goodType,
      attackPacePct: spent.spentAttackPacePct,
      walkPacePct: spent.spentWalkPacePct,
      damageTakenPct: PERCENT,
    });
  }
}

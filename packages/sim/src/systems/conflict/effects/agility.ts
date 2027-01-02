import { Agility } from '../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { carriedGoodWith, spendSip } from '../../equipment/index.js';
import { armedAtRange } from '../weapons.js';

const PERCENT = 100;

/**
 * An arrow is about to take hitpoints of `e`, be it his last: with no agility at work, one who carries an
 * agility draught drinks a sip and gains its effect, this arrow's dodge included, and its haste. A running
 * one saves the sip, and archers and crossbowmen never drink. Our rule.
 */
export function quickenByArrow(world: World, ctx: SystemContext, e: Entity): void {
  if (world.has(e, Agility)) return;
  const draught = carriedGoodWith(world, ctx.content, e, 'agility');
  if (draught === null || armedAtRange(world, ctx, e)) return;
  spendSip(world, ctx, e, draught);
  const agility = draught.value;
  world.add(e, Agility, {
    until: ctx.tick + agility.seconds * TICKS_PER_SECOND,
    dodgeChancePct: agility.dodgeChancePct,
    hasteUntil: ctx.tick + agility.hasteSeconds * TICKS_PER_SECOND,
    walkPacePct: agility.walkPacePct,
  });
}

/** Whether `victim` dodges the arrow about to strike him, whatever side it comes from. The roll is drawn
 *  only for an agile body, so a fight without one keeps its rng stream. */
export function rolledDodge(world: World, ctx: SystemContext, victim: Entity): boolean {
  const agility = world.tryGet(victim, Agility);
  return agility !== undefined && ctx.rng.int(PERCENT) < agility.dodgeChancePct;
}

/** End each haste and each agility on its tick, and both for a man re-armed with a weapon that shoots. Work
 *  scales with the agile bodies. */
export function agilitySystem(world: World, ctx: SystemContext): void {
  for (const e of world.query(Agility)) {
    const { until, hasteUntil } = world.get(e, Agility);
    if (until <= ctx.tick || armedAtRange(world, ctx, e)) world.remove(e, Agility);
    else if (hasteUntil !== undefined && hasteUntil <= ctx.tick) world.mut(e, Agility).hasteUntil = undefined;
  }
}

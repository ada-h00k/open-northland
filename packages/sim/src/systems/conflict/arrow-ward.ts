import type { EquipArrowWard, WeaponArrowBlock } from '@open-northland/data';
import { ArrowWard, Equipment } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { ONE } from '../../core/fixed.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { spendSip } from '../equipment/index.js';

const PERCENT = 100;

interface WardDraught {
  readonly slot: number;
  readonly ward: EquipArrowWard;
}

/** The first live ward draught in `e`'s misc row, or null. */
function wardDraughtOf(world: World, ctx: SystemContext, e: Entity): WardDraught | null {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined) return null;
  const goods = contentIndex(ctx.content).goods;
  for (let slot = 0; slot < misc.length; slot++) {
    const held = misc[slot];
    if (held == null || held.degreeOfUse >= ONE) continue;
    const ward = goods.get(held.goodType)?.equip?.arrowWard;
    if (ward !== undefined) return { slot, ward };
  }
  return null;
}

/** An arrow took hitpoints of `e`, who lives: with no ward at work, one who carries a ward draught drinks
 *  a sip and is warded for its length. A running ward saves the sip. */
export function raiseArrowWard(world: World, ctx: SystemContext, e: Entity): void {
  if (world.has(e, ArrowWard)) return;
  const draught = wardDraughtOf(world, ctx, e);
  if (draught === null) return;
  spendSip(world, ctx, e, draught.slot);
  const { ward } = draught;
  world.add(e, ArrowWard, {
    until: ctx.tick + ward.seconds * TICKS_PER_SECOND,
    chancePct: ward.chancePct,
    soundType: ward.soundType,
  });
}

/** The ward at work on `victim` when it turns an arrow, whatever side the arrow comes from. The roll is
 *  drawn only for a warded body, so a fight without a ward keeps its rng stream. */
export function rolledWardBlock(
  world: World,
  ctx: SystemContext,
  victim: Entity,
): WeaponArrowBlock | undefined {
  const ward = world.tryGet(victim, ArrowWard);
  if (ward === undefined) return undefined;
  return ctx.rng.int(PERCENT) < ward.chancePct ? ward : undefined;
}

/** Lift each ward on the tick it ends. Work scales with the warded bodies. */
export function arrowWardSystem(world: World, ctx: SystemContext): void {
  for (const e of world.query(ArrowWard)) {
    if (world.get(e, ArrowWard).until <= ctx.tick) world.remove(e, ArrowWard);
  }
}

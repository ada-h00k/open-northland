import type { EquipPoison } from '@open-northland/data';
import {
  Health,
  isPoisonable,
  Person,
  POISON_STEP_PER_MILLE,
  POISON_STRENGTH_STEPS,
  Poison,
  recordHumanKill,
} from '../../components/index.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { woundBearer } from '../equipment/index.js';
import { spawnCarcasses } from '../settlers/atomics/effects/combat/hit/carcass.js';
import { isUnharmable } from './invulnerable.js';

const PERCENT = 100;
const PER_MILLE = 1000;

/** Leave `hitpoints` of poison in `victim`, to be taken over `seconds`, on the account of `by` and his side. */
export function poison(
  world: World,
  victim: Entity,
  hitpoints: number,
  seconds: number,
  by: Entity | null,
  player: number | null,
): void {
  if (hitpoints <= 0 || !isPoisonable(world, victim)) return;
  const pending = (world.tryGet(victim, Poison)?.pending ?? 0) + hitpoints;
  const perSecond = Math.ceil(pending / seconds);
  const step = Math.max(1, Math.floor((world.get(victim, Health).max * POISON_STEP_PER_MILLE) / PER_MILLE));
  world.add(victim, Poison, {
    pending,
    perSecond,
    strength: Math.min(POISON_STRENGTH_STEPS, Math.ceil(perSecond / step)),
    by,
    player,
  });
}

/** The poison a blow that took `dealt` hitpoints leaves under `dose`: at least one for a wounding blow. */
export function poisonOfBlow(dealt: number, dose: EquipPoison): number {
  return dealt <= 0 ? 0 : Math.max(1, Math.floor((dealt * dose.damagePct) / PERCENT));
}

/**
 * Take a second's poison off every poisoned body on the beat and drop the poison that is used up. Armor
 * does not count against it; a healing draught answers it as it answers a wound. A death is the
 * poisoner's kill. Work scales with the poisoned bodies.
 */
export function poisonSystem(world: World, ctx: SystemContext): void {
  if (ctx.tick % TICKS_PER_SECOND !== 0) return;
  for (const e of world.canonicalQuery(Poison)) {
    const held = world.get(e, Poison);
    const hitpoints = world.tryGet(e, Health)?.hitpoints ?? 0;
    if (hitpoints <= 0) continue;
    const taken = Math.min(held.perSecond, held.pending);
    if (!isUnharmable(world, ctx.content, e)) {
      woundBearer(world, ctx, e, taken);
      if (world.get(e, Health).hitpoints <= 0) {
        if (held.by !== null && world.isAlive(held.by)) spawnCarcasses(world, ctx, held.by, e);
        if (world.has(e, Person)) recordHumanKill(world, held.player ?? undefined);
        continue;
      }
    }
    if (taken >= held.pending) world.remove(e, Poison);
    else world.mut(e, Poison).pending = held.pending - taken;
  }
}

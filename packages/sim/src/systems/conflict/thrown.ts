import type { ContentSet, EquipThrown } from '@open-northland/data';
import { Building, Equipment, Palisade, ThrowCooldown, Vehicle } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { ONE } from '../../core/fixed.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { applyEquipWear, wearStepOf } from '../equipment/index.js';
import { heldJobOf, isFighter, isSoldierJob, WEAPON_MAIN_TYPE } from '../readviews/index.js';
import { type WeaponBand, withinBand } from './weapon-band.js';
import { armedWith } from './weapons.js';

/**
 * Map points inside a thrown good's reach a walking thrower lets his target come before he pulls up, so a
 * target walking away is still in reach when he has stopped. Our approximation.
 */
const PULL_UP_MARGIN = 2;

/** Whether a walking thrower `dist` map points off his target stops now to throw `thrown`. */
export function pullsUpToThrow(thrown: EquipThrown, dist: number): boolean {
  return dist <= Math.max(thrown.minRange, thrown.maxRange - PULL_UP_MARGIN);
}

/** A carried good its bearer can throw now. */
export interface ReadyThrow {
  readonly goodType: number;
  readonly thrown: EquipThrown;
}

/**
 * What fighter `e` throws at `target`, `dist` map points off: the first live thrown good of his misc row,
 * when the target is a body inside its band and outside the band of the weapon he holds, and his wait
 * since the last throw is over. Our rule: the throw opens a fight, it never replaces a blow in reach.
 */
export function readyThrow(
  world: World,
  ctx: SystemContext,
  e: Entity,
  target: Entity,
  dist: number,
  held: WeaponBand,
): ReadyThrow | null {
  const wait = world.tryGet(e, ThrowCooldown);
  if (wait !== undefined && ctx.tick < wait.readyAt) return null;
  const carried = carriedThrow(world, ctx, e);
  if (carried === null) return null;
  if (!withinBand(carried.thrown, dist) || withinBand(held, dist)) return null;
  if (world.has(target, Building) || world.has(target, Palisade) || world.has(target, Vehicle)) return null;
  return isFighter(world, ctx.content, e) ? carried : null;
}

function carriedThrow(world: World, ctx: SystemContext, e: Entity): ReadyThrow | null {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined) return null;
  const goods = contentIndex(ctx.content).goods;
  // Indexed: every chasing fighter asks each tick, and a for-of hands out an iterator result per slot.
  for (let i = 0; i < misc.length; i++) {
    const slot = misc[i];
    if (slot == null || slot.degreeOfUse >= ONE) continue;
    const thrown = goods.get(slot.goodType)?.equip?.thrown;
    if (thrown !== undefined) return { goodType: slot.goodType, thrown };
  }
  return null;
}

/**
 * Take one use of thrown good `goodType` off `e` as the missile leaves his hand and start his wait for
 * the next throw. Answers false, spending nothing, when he no longer carries a live one.
 */
export function spendThrow(world: World, ctx: SystemContext, e: Entity, goodType: number): boolean {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined) return false;
  const slot = misc.findIndex((held) => held != null && held.goodType === goodType && held.degreeOfUse < ONE);
  if (slot < 0) return false;
  const thrown = contentIndex(ctx.content).goods.get(goodType)?.equip?.thrown;
  if (thrown === undefined) return false;
  applyEquipWear(world, e, 'misc', slot, wearStepOf(ctx, goodType));
  const readyAt = ctx.tick + thrown.cooldownSeconds * TICKS_PER_SECOND;
  const wait = world.tryMut(e, ThrowCooldown);
  if (wait === undefined) world.add(e, ThrowCooldown, { readyAt });
  else wait.readyAt = readyAt;
  return true;
}

/** The weapon classes whose soldier the assistant hands a thrown good. Owner's ruling: a bowman already
 *  fights from further than a throw reaches. */
const THROWER_WEAPON_CLASSES: ReadonlySet<number> = new Set([WEAPON_MAIN_TYPE.SPEAR, WEAPON_MAIN_TYPE.SWORD]);

/** Whether the assistant hands settler `e` a thrown good: a soldier who fights with a spear or a sword. */
export function takesGrantedThrow(world: World, ctx: Pick<SystemContext, 'content'>, e: Entity): boolean {
  if (!isSoldierJob(ctx.content, heldJobOf(world, ctx.content, e))) return false;
  const weaponClass = armedWith(world, ctx, e)?.weapon.mainType;
  return weaponClass !== undefined && THROWER_WEAPON_CLASSES.has(weaponClass);
}

/** The weapon goods whose soldier the assistant hands a thrown good ({@link takesGrantedThrow}). */
export function throwerWeaponGoods(content: ContentSet): ReadonlySet<number> {
  const goods = new Set<number>();
  for (const w of content.weapons) {
    if (w.mainType !== undefined && w.goodType !== undefined && THROWER_WEAPON_CLASSES.has(w.mainType)) {
      goods.add(w.goodType);
    }
  }
  return goods;
}

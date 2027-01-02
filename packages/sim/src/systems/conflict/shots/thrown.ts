import type { ContentSet, EquipThrown } from '@open-northland/data';
import {
  Building,
  Equipment,
  Palisade,
  PathFollow,
  PathRoute,
  ThrowCooldown,
  Vehicle,
} from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import { ONE } from '../../../core/fixed.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { applyEquipWear, wearStepOf } from '../../equipment/index.js';
import {
  heldJobOf,
  heldWeaponGood,
  isFighter,
  isSoldierJob,
  WEAPON_MAIN_TYPE,
} from '../../readviews/index.js';
import { hexNodeDistance } from '../../spatial/metric.js';
import { entityNode } from '../../spatial/nodes.js';
import { type WeaponBand, withinBand } from '../weapon-band.js';
import { armedWith } from '../weapons.js';

/**
 * Map points inside a thrown good's reach a walking thrower lets a target walking off come before he pulls
 * up, so it is still in reach when he has stopped. Our approximation.
 */
const PULL_UP_MARGIN = 2;

/**
 * Whether a walking thrower on node `here`, `dist` map points off `target`, stops now to throw `thrown`. He
 * stops at full reach for a target that stands or comes on: it closes in further during the wind-up, and
 * the missile would leave his hand with hardly any way to fly.
 */
export function pullsUpToThrow(
  world: World,
  terrain: TerrainGraph,
  here: NodeId,
  target: Entity,
  thrown: EquipThrown,
  dist: number,
): boolean {
  if (dist <= Math.max(thrown.minRange, thrown.maxRange - PULL_UP_MARGIN)) return true;
  return dist <= thrown.maxRange && !walksOff(world, terrain, here, target);
}

/** Whether the step `target` is on brings it no nearer to node `here`. */
function walksOff(world: World, terrain: TerrainGraph, here: NodeId, target: Entity): boolean {
  const follow = world.tryGet(target, PathFollow);
  if (follow === undefined) return false;
  const stops = world.tryGet(target, PathRoute)?.nodes;
  const to = stops?.[follow.index];
  if (to === undefined) return false;
  const from = stops?.[follow.index - 1] ?? entityNode(world, terrain, target);
  return hexNodeDistance(terrain, here, to) >= hexNodeDistance(terrain, here, from);
}

/** A carried good its bearer can throw now. */
interface ReadyThrow {
  readonly goodType: number;
  readonly thrown: EquipThrown;
}

/**
 * What fighter `e` throws at `target`, `dist` map points off: the first live thrown good of his misc row
 * whose own wait is over and whose band holds the target, when the target is a body outside the band of the
 * weapon he holds. Our rule: the throw opens a fight, it never replaces a blow in reach.
 */
export function readyThrow(
  world: World,
  ctx: SystemContext,
  e: Entity,
  target: Entity,
  dist: number,
  held: WeaponBand,
): ReadyThrow | null {
  if (withinBand(held, dist)) return null;
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined) return null;
  const waits = world.tryGet(e, ThrowCooldown)?.waits;
  const goods = contentIndex(ctx.content).goods;
  let carried: ReadyThrow | null = null;
  // Indexed: every chasing fighter asks each tick, and a for-of hands out an iterator result per slot.
  for (let i = 0; i < misc.length && carried === null; i++) {
    const slot = misc[i];
    if (slot == null || slot.degreeOfUse >= ONE) continue;
    const thrown = goods.get(slot.goodType)?.equip?.thrown;
    if (thrown === undefined || !withinBand(thrown, dist)) continue;
    if (waits !== undefined && ctx.tick < readyAtOf(waits, slot.goodType)) continue;
    carried = { goodType: slot.goodType, thrown };
  }
  if (carried === null) return null;
  if (world.has(target, Building) || world.has(target, Palisade) || world.has(target, Vehicle)) return null;
  return isFighter(world, ctx.content, e) ? carried : null;
}

function readyAtOf(waits: readonly { goodType: number; readyAt: number }[], goodType: number): number {
  for (let i = 0; i < waits.length; i++) {
    const wait = waits[i] as { goodType: number; readyAt: number };
    if (wait.goodType === goodType) return wait.readyAt;
  }
  return 0;
}

/**
 * Take one use of thrown good `goodType` off `e` as the missile leaves his hand and start his wait for
 * that good's next throw. Answers false, spending nothing, when he no longer carries a live one.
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
  const cooldown = world.tryMut(e, ThrowCooldown);
  if (cooldown === undefined) {
    world.add(e, ThrowCooldown, { waits: [{ goodType, readyAt }] });
    return true;
  }
  const wait = cooldown.waits.find((w) => w.goodType === goodType);
  if (wait === undefined) cooldown.waits.push({ goodType, readyAt });
  else wait.readyAt = readyAt;
  return true;
}

/**
 * The weapon classes whose soldier the assistant hands a thrown good before the player changes its weapon
 * line. A bowman already fights from further than a throw reaches.
 */
const THROWER_WEAPON_CLASSES: ReadonlySet<number> = new Set([WEAPON_MAIN_TYPE.SPEAR, WEAPON_MAIN_TYPE.SWORD]);

/** Whether the assistant may hand settler `e` a thrown good, leaving it to the good's weapon line whether the
 *  weapon he holds is served: any soldier with a weapon in hand, and of those armed by their kind alone, whom
 *  no line lists, the {@link takesGrantedThrow} ones. */
export function mayTakeThrow(world: World, ctx: Pick<SystemContext, 'content'>, e: Entity): boolean {
  if (heldWeaponGood(world, ctx.content, e) === undefined) return takesGrantedThrow(world, ctx, e);
  return isSoldierJob(ctx.content, heldJobOf(world, ctx.content, e));
}

/** Whether the assistant hands settler `e` a thrown good by the default weapon line: a soldier who fights with
 *  a spear or a sword. */
export function takesGrantedThrow(world: World, ctx: Pick<SystemContext, 'content'>, e: Entity): boolean {
  if (!isSoldierJob(ctx.content, heldJobOf(world, ctx.content, e))) return false;
  const weaponClass = armedWith(world, ctx, e)?.weapon.mainType;
  return weaponClass !== undefined && THROWER_WEAPON_CLASSES.has(weaponClass);
}

/** The weapon goods whose soldier a thrown good's default line serves ({@link takesGrantedThrow}). */
export function throwerWeaponGoods(content: ContentSet): ReadonlySet<number> {
  const goods = new Set<number>();
  for (const w of content.weapons) {
    if (w.mainType !== undefined && w.goodType !== undefined && THROWER_WEAPON_CLASSES.has(w.mainType)) {
      goods.add(w.goodType);
    }
  }
  return goods;
}

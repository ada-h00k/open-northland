import {
  type EquipCategory,
  type EquipClass,
  MISSION_BEHAVIOUR,
  postingJobOf,
  weaponClassOf,
} from '@open-northland/data';
import {
  Equipment,
  ensureEquipment,
  hasMissionBehaviour,
  Settler,
  writeEquipSlot,
} from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import { ZERO } from '../../../core/fixed.js';
import type { Entity, World } from '../../../ecs/world.js';
import { towerPostFor } from '../../conflict/tower-post.js';
import type { ContentContext, SystemContext } from '../../context.js';
import { formingPlaceIn, formWithHeldPart } from '../../equipment/index.js';
import {
  heroMayCarry,
  isHero,
  isSoldier,
  mayChangeEquipSlot,
  playedClass,
  tradeMayCarry,
  trySettlerIdentity,
} from '../../readviews/index.js';
import { wieldWeaponGoodInPlace } from '../../settlers/atomics/effects/goods/weapon-class.js';
import { chanceHolds } from '../goals/counters.js';
import type { MissionPass } from '../pass.js';
import type { MissionResultOp } from '../script.js';
import { isLiving, missionHumansInOwnBody } from '../targets.js';

/** The slot a weapon swap writes, which a hero's class keeps fixed. */
const WEAPON_SLOT: EquipCategory = 'weapon';

/** The first misc place of a person who wears nothing yet. */
const FIRST_MISC_PLACE = 0;

/**
 * Our line, not the original's: give every living member of group `humanId` a fresh `good` in the slot
 * its equip class names, by the rules a person takes goods by. The good in a slot goes, as a gear step
 * replaces it; a carried good forms a good with a held part in its place, else takes the first free place,
 * and is lost on a person with neither. A weapon is taken up as at a store, so a soldier's class follows
 * it, but he keeps his stance and post. A member who may not hold the good, a woman, a child or a hero
 * outside his bag, is left as he is, and so is one the map marks with the hero glow, who keeps what he was
 * placed with. A good no slot takes acts on nobody. With `sharePct` each member who could take the good draws once, in member order,
 * whether he gets it; without it nobody draws.
 */
export function equipScriptedHumans(
  pass: MissionPass,
  index: number,
  op: Extract<MissionResultOp, { opcode: 'EquipHumans' }>,
): void {
  const { world, ctx } = pass;
  const { good, sharePct } = op;
  const equip = contentIndex(ctx.content).goods.get(good)?.equip;
  if (equip === undefined) {
    pass.reportFailed(index, op.opcode);
    return;
  }
  const category = equip.category;
  for (const e of missionHumansInOwnBody(world, op.humanId)) {
    if (!isLiving(world, e) || !mayTake(world, ctx, e, good, equip)) continue;
    const place = category === 'misc' ? miscPlaceFor(world, ctx, e, good) : 0;
    if (place < 0) continue;
    if (sharePct !== undefined && !chanceHolds(ctx.rng, sharePct)) continue;
    ensureEquipment(world, e);
    if (category === 'weapon') wieldWeaponGoodInPlace(world, ctx, e, good);
    else if (category !== 'misc' || !formWithHeldPart(world, ctx, e, good))
      writeEquipSlot(world, e, category, place, { goodType: good, degreeOfUse: ZERO });
  }
}

/** The misc place `e` takes a unit of `good` in: the first free one, else that of a held part it forms a
 *  good with; -1 when he has neither. */
function miscPlaceFor(world: World, ctx: SystemContext, e: Entity, good: number): number {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined) return FIRST_MISC_PLACE;
  const free = misc.indexOf(null);
  return free >= 0 ? free : formingPlaceIn(ctx.content, misc, good, isSoldier(world, ctx.content, e));
}

/**
 * Our line: every living member of group `humanId` whose weapon is `weapon` takes up a fresh `newWeapon`
 * ({@link replaceWeapon}), but for one with the hero glow. A good that is no weapon reports the line failed.
 */
export function replaceScriptedWeapon(
  pass: MissionPass,
  index: number,
  op: Extract<MissionResultOp, { opcode: 'ReplaceHumansWeapon' }>,
): void {
  const { world, ctx } = pass;
  const goods = contentIndex(ctx.content).goods;
  const isWeapon = (good: number) => goods.get(good)?.equip?.category === 'weapon';
  if (!isWeapon(op.weapon) || !isWeapon(op.newWeapon)) {
    pass.reportFailed(index, op.opcode);
    return;
  }
  for (const e of missionHumansInOwnBody(world, op.humanId))
    if (isLiving(world, e) && !glows(world, e) && mayChangeEquipSlot(world, e, WEAPON_SLOT))
      replaceWeapon(world, ctx, e, op.weapon, op.newWeapon);
}

/**
 * Swap `e`'s weapon `from` for a fresh `to`, taken up as at a store, so his class and combat weapon
 * follow it, while he keeps his stance and its anchor; the old weapon is gone. A man posted to a tower
 * keeps his weapon where the new one's class would take him off it.
 */
function replaceWeapon(world: World, ctx: SystemContext, e: Entity, from: number, to: number): void {
  if (world.tryGet(e, Equipment)?.weapon?.goodType !== from) return;
  if (towerPostFor(world, ctx, e) !== null && !takesSamePosts(world, ctx, e, to)) return;
  wieldWeaponGoodInPlace(world, ctx, e, to);
}

/** Whether `e` holding the weapon `good` would be a class that takes the posts his own class does. */
function takesSamePosts(world: World, ctx: ContentContext, e: Entity, good: number): boolean {
  const { jobType } = world.get(e, Settler);
  const held = playedClass(world, ctx.content, e);
  const next = jobType === null ? undefined : weaponClassOf(ctx.content, jobType, good);
  if (held === undefined || next === undefined) return false;
  return postingJobOf(ctx.content, held) === postingJobOf(ctx.content, next);
}

/** A person the map marks with the hero glow, as a map's chosen champion. */
function glows(world: World, e: Entity): boolean {
  return hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.GLOWS);
}

/** Whether `e` may take `good`, of class `equip`: a grown man who is no hero what his trade may carry, a
 *  hero what he may carry. */
function mayTake(world: World, ctx: ContentContext, e: Entity, good: number, equip: EquipClass): boolean {
  const settler = trySettlerIdentity(world, ctx.content, e);
  if (settler === undefined || glows(world, e)) return false;
  if (!mayChangeEquipSlot(world, e, equip.category)) return false;
  return isHero(world, e)
    ? heroMayCarry(ctx.content, good)
    : tradeMayCarry(ctx.content, settler.jobType, equip);
}

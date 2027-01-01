import {
  Building,
  isWildlife,
  Palisade,
  Position,
  Vehicle,
  WalkFacing,
} from '../../../../../../components/index.js';
import type { Fixed } from '../../../../../../core/fixed.js';
import type { Entity, World } from '../../../../../../ecs/world.js';
import {
  HEX_HEADING_COUNT,
  hexHeadingBetween,
  nodeHxOfPosition,
  nodeHyOfPosition,
} from '../../../../../../nav/halfcell.js';
import { targetMaterial } from '../../../../../conflict/weapons.js';
import type { SystemContext } from '../../../../../context.js';
import {
  type Conductor,
  type DealtBlow,
  damageDealtBy,
  damageTakenBy,
  scaledTakenDamage,
} from '../../../../../equipment/index.js';
import { hexHeadingOfWalk, INITIAL_WALK_DIRECTION } from '../../../../../movement/turning.js';
import { METAL_ARMOR_MATERIALS } from '../../../../../readviews/index.js';
import { guardedTakenPct } from './guard.js';

const PERCENT = 100;
/** Original behavior: a blow from the back sides lands x1.25, from behind x1.5, in percent. */
export const BACK_SIDE_HIT_PCT = 125;
export const BEHIND_HIT_PCT = 150;

/**
 * A blow's damage multiplier in percent by how far the victim faces away from where the blow comes from,
 * indexed by the wrapped difference of the two map-point headings: front, front side, back side, behind.
 * Intentional deviation from the original: it takes the unwrapped difference, so one back side and one
 * front side count as behind there, depending on the headings' numbering; here the bins are symmetric.
 */
export const HIT_DIRECTION_PCT: readonly number[] = [PERCENT, PERCENT, BACK_SIDE_HIT_PCT, BEHIND_HIT_PCT];

/**
 * The hitpoints one landed blow takes from `target`, from `base`: the weapon's column for the target.
 * Original behavior, by what is struck:
 * - a person: the hit direction multiplier, then the striker's raises, then, our rule, what guards him
 *   ({@link guardedTakenPct}), then the person's own defence amulet and, our rule, his fight experience. Our
 *   rule: his armor counts through the weapon's column alone;
 * - a building or a wall: nothing for a zero base, then the striker's raises;
 * - an animal or a vehicle: the striker's raises.
 * The striker's raises are his amulets and, our rule, the `fightUnits` of a melee blow, summed
 * ({@link damageDealtBy}), and the `ambushPct` of his first blow from hiding unless his critical hit came up;
 * original behavior, a wall and a vehicle take no experience. Only a person or an animal takes his
 * electricity. A `siege` blow, a war vehicle's stone, carries no raise and no shield guards against it. A
 * result of zero does nothing: no damage and no fight experience.
 */
export function landedDamage(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  target: Entity,
  base: number,
  from: { readonly x: Fixed; readonly y: Fixed } | undefined,
  siege: boolean,
  fightUnits = 0,
  ambushPct?: number,
): DealtBlow {
  const none: DealtBlow = { damage: 0, critical: false };
  const dealtBy = (raw: number, units = fightUnits, conductor?: Conductor): DealtBlow => {
    if (siege) return { damage: raw, critical: false };
    const dealt = damageDealtBy(world, ctx, attacker, raw, units, conductor);
    if (ambushPct === undefined || dealt.critical) return dealt;
    const raised = (damage: number): number => Math.floor((damage * ambushPct) / PERCENT);
    const { charge } = dealt;
    return {
      ...dealt,
      damage: raised(dealt.damage),
      ...(charge === undefined ? {} : { charge: { ...charge, boltDamage: raised(charge.boltDamage) } }),
    };
  };
  if (world.has(target, Palisade)) return base === 0 ? none : dealtBy(base, 0);
  if (world.has(target, Building)) return base === 0 ? none : dealtBy(base);
  if (world.has(target, Vehicle)) return dealtBy(base, 0);
  if (isWildlife(world, target)) return dealtBy(base, fightUnits, 'body');
  const bin = hitDirectionBinOf(world, target, from);
  const directed = directedDamage(base, HIT_DIRECTION_PCT[bin] ?? PERCENT);
  const conductor = METAL_ARMOR_MATERIALS.has(targetMaterial(world, ctx, target)) ? 'metal' : 'body';
  const dealt = dealtBy(directed, fightUnits, conductor);
  const atShield = !siege && bin !== HIT_DIRECTION_BIN.BEHIND;
  const takenOf = (raw: number): number => takenByPerson(world, ctx, target, raw, atShield);
  const { charge } = dealt;
  return {
    ...dealt,
    damage: takenOf(dealt.damage),
    ...(charge === undefined ? {} : { charge: { ...charge, boltDamage: takenOf(charge.boltDamage) } }),
  };
}

/** What person `target` takes of `damage` through what guards him and his own amulet, rage and experience. */
function takenByPerson(
  world: World,
  ctx: SystemContext,
  target: Entity,
  damage: number,
  atShield: boolean,
): number {
  return damageTakenBy(
    world,
    ctx,
    target,
    scaledTakenDamage(damage, guardedTakenPct(world, ctx, target, atShield)),
  );
}

/** What living body `target` takes of `damage` from a fiery blow's fire: its amount is set, so neither the
 *  side it comes from nor the striker's raises count, but what guards him from the blow guards him from it. */
export function fireTakenBy(
  world: World,
  ctx: SystemContext,
  target: Entity,
  damage: number,
  from: { readonly x: Fixed; readonly y: Fixed } | undefined,
): number {
  if (isWildlife(world, target)) return damage;
  const atShield = hitDirectionBinOf(world, target, from) !== HIT_DIRECTION_BIN.BEHIND;
  return takenByPerson(world, ctx, target, damage, atShield);
}

/** The {@link HIT_DIRECTION_PCT} bins by name. */
export const HIT_DIRECTION_BIN = { FRONT: 0, FRONT_SIDE: 1, BACK_SIDE: 2, BEHIND: 3 } as const;

/**
 * The {@link HIT_DIRECTION_BIN} a blow from `from` comes at `victim` from, the front when either place is
 * unknown. Original behavior: a person that has never turned faces {@link INITIAL_WALK_DIRECTION}.
 */
export function hitDirectionBinOf(
  world: World,
  victim: Entity,
  from: { readonly x: Fixed; readonly y: Fixed } | undefined,
): number {
  const at = world.tryGet(victim, Position);
  if (at === undefined || from === undefined) return HIT_DIRECTION_BIN.FRONT;
  const facing = world.tryGet(victim, WalkFacing)?.direction ?? INITIAL_WALK_DIRECTION;
  const toward = hexHeadingBetween(
    nodeHxOfPosition(at.x, at.y),
    nodeHyOfPosition(at.x, at.y),
    nodeHxOfPosition(from.x, from.y),
    nodeHyOfPosition(from.x, from.y),
  );
  return hitDirectionBin(Math.abs(toward - hexHeadingOfWalk(facing)));
}

/** The {@link HIT_DIRECTION_PCT} bin of a blow whose heading lies `apart` hex headings from the victim's. */
export function hitDirectionBin(apart: number): number {
  return Math.min(apart, HEX_HEADING_COUNT - apart);
}

/** A blow of `base` from a side worth `directionPct`. */
export function directedDamage(base: number, directionPct: number): number {
  return Math.trunc((base * directionPct) / PERCENT);
}

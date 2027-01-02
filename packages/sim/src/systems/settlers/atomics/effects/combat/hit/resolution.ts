import type { BlazeSize, EquipFire, EquipPoison, WeaponArrowBlock } from '@open-northland/data';
import {
  Age,
  AnimalForm,
  frostFromDamage,
  Health,
  isFrozen,
  isLivingBody,
  ownerOf,
  Person,
  Position,
  Resting,
  recordPlayerAttack,
  type SettlerIdentity,
  SettlerProgress,
  Vehicle,
} from '../../../../../../components/index.js';
import type { AtomicEffect } from '../../../../../../core/atomic-effect.js';
import { eventAt } from '../../../../../../core/events.js';
import type { Fixed } from '../../../../../../core/fixed.js';
import { TICKS_PER_SECOND } from '../../../../../../core/loop.js';
import type { Entity, World } from '../../../../../../ecs/world.js';
import { type Blaze, fireVs, ignitionChances, setAblaze } from '../../../../../conflict/ablaze.js';
import { quickenByArrow, rolledDodge } from '../../../../../conflict/agility.js';
import { takeAmbush } from '../../../../../conflict/ambush.js';
import { deckShipOf } from '../../../../../conflict/deck-archers.js';
import { stirHiding } from '../../../../../conflict/hiding.js';
import { raiseHitAlarm } from '../../../../../conflict/hit-alarm.js';
import { isUnharmable } from '../../../../../conflict/invulnerable.js';
import { creditKill } from '../../../../../conflict/kill.js';
import { noteOffence } from '../../../../../conflict/offenders.js';
import { poison, poisonOfBlow } from '../../../../../conflict/poison.js';
import { stirRage } from '../../../../../conflict/rage.js';
import { announceLightning } from '../../../../../conflict/shock.js';
import { combatTargetNode } from '../../../../../conflict/target-node.js';
import { isStructureTarget } from '../../../../../conflict/targeting.js';
import { standsAtPost } from '../../../../../conflict/tower-post.js';
import { attackClipTiming, targetMaterial } from '../../../../../conflict/weapons.js';
import type { SystemContext } from '../../../../../context.js';
import { markStructureDamaged } from '../../../../../economy/repair.js';
import {
  boltStrikes,
  type DealtBlow,
  fireOnHitOf,
  frostOnHitPctOf,
  spendPoisonUse,
  woundBearer,
} from '../../../../../equipment/index.js';
import { atWar, ownersAtPeace } from '../../../../../match/peace.js';
import { ruledBlowDamage } from '../../../../../match/strength-rules.js';
import {
  type BlowShare,
  fightBodyOf,
  fightUnitsWith,
  grantBlowTakenExperience,
  grantFightExperience,
  WHOLE_CLIP,
} from '../../../../../progression/index.js';
import { trySettlerIdentity } from '../../../../../readviews/index.js';
import { hexNodeDistance } from '../../../../../spatial/metric.js';
import { entityNode } from '../../../../../spatial/nodes.js';
import { atomicClipSounds, type SoundingAtomic } from '../../../sound-cue.js';
import { rolledArrowBlock } from './arrow-block.js';
import { fireTakenBy, landedDamage } from './damage.js';
import { launchProjectile } from './projectile-launch.js';
import {
  CRITICAL_STUN_TICKS,
  collectHitReaction,
  criticalStuns,
  type PendingHitReaction,
} from './reaction.js';
import { provokeHostility, reactToBlowOnAnimal, turnOnAttacker } from './reactions.js';

/**
 * Resolve an `attack` swing at its ATTACK-event frame, the mid-animation hit; `share` says which of the
 * clip's attack events it is. A ranged swing launches a projectile that resolves on contact; a melee swing
 * whiffs if the target stepped more than {@link MELEE_FOLLOW_NODES} beyond `effect.maxRange` since the swing
 * started, else lands the blow.
 * Authored: a swing begun before its two sides made peace whiffs too, or {@link provokeHostility} would
 * undo the peace.
 */
export function resolveAttackHit(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  atomic: SoundingAtomic,
  effect: Extract<AtomicEffect, { kind: 'attack' }>,
  pendingReactions: PendingHitReaction[],
  share: BlowShare,
): void {
  if (effect.projectile !== undefined) {
    launchProjectile(world, ctx, attacker, effect, share);
    return;
  }
  // Before the reach check, so a whiff is heard too; a clip that sounds its own swing is left to do so.
  const swingFrom = world.tryGet(attacker, Position);
  if (swingFrom !== undefined && !atomicClipSounds(world, ctx, attacker, atomic)) {
    ctx.events.emit({ kind: 'combatSwing', attacker, at: eventAt(swingFrom.x, swingFrom.y) });
  }
  // Without a node graph or a `maxRange` the blow always lands on a live target.
  if (
    ctx.terrain !== undefined &&
    effect.maxRange !== undefined &&
    meleeTargetOutOfReach(world, ctx, attacker, effect)
  ) {
    return;
  }
  if (!atWar(world, ownerOf(world, attacker), ownerOf(world, effect.target))) return;
  const { ambushPct: begun, ...swing } = effect;
  const ambushPct = takeAmbush(world, attacker, begun);
  const blow = { ...swing, blowShare: share, ...(ambushPct !== undefined ? { ambushPct } : {}) };
  resolveCombatHit(world, ctx, attacker, effect.target, blow, pendingReactions, 'melee');
}

/** The blow a melee swing or a landing projectile delivers: the weapon's column for the victim, the
 *  striker's weapon class for the fight-experience bucket, and the impact sound the weapon lists for the
 *  victim's material. `from` is where the blow comes from, which a person's hit direction reads: a shot's
 *  release point, or the striker's own position when absent. `vehicleShot` marks a vehicle's stone, which
 *  the commander's amulets do not raise. `blowTicks` is a shot's attack cadence (`Projectile.blowTicks`); a
 *  melee blow reads its striker's attack clip instead. `blowShare` is the blow's share of that clip, the
 *  whole clip when absent. `side` is a shot's side (`Projectile.player`), whose damage rule scales the
 *  blow; a melee blow reads its striker's owner. */
export interface LandingBlow {
  readonly damage: number;
  readonly side?: number | null;
  readonly vehicleShot?: boolean;
  /** A carried good thrown, which nothing that blocks arrows stops. The owner's ruling. */
  readonly thrownShot?: boolean;
  readonly blowTicks?: number;
  readonly blowShare?: BlowShare;
  readonly weaponMainType?: number | null;
  readonly hitSoundType?: number | null;
  readonly from?: { readonly x: Fixed; readonly y: Fixed };
  /** The blow comes from no side, so it lands as one from the front wherever its attacker stands. */
  readonly undirected?: true;
  readonly frostOnHitPct?: number;
  /** The fire a shot strikes with; a melee blow reads its striker's amulet as it lands. */
  readonly fireOnHit?: EquipFire;
  /** Percent of its damage the blow deals as its striker's first from hiding, which stuns nobody. */
  readonly ambushPct?: number;
  /** The poison a shot carries; a melee blow reads its striker's vial as it lands. */
  readonly poison?: EquipPoison;
  /** Ticks the blow stuns a person or an animal it leaves alive (a thrown good's stun). */
  readonly stunTicks?: number;
}

/** How many map points past its weapon's reach a swing under way still lands, so a step or two back
 *  does not dodge it. Our rule. */
export const MELEE_FOLLOW_NODES = 2;

/**
 * Whether a melee swing's target has stepped beyond the weapon's reach and {@link MELEE_FOLLOW_NODES} since
 * the swing started. Uses the same map-point metric the CombatSystem's engage check uses, so a target that
 * stayed put never spuriously whiffs. A target with no live `Position` counts as out of reach, and so does
 * one who went indoors or took his post on a tower meanwhile.
 */
function meleeTargetOutOfReach(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  effect: Extract<AtomicEffect, { kind: 'attack' }>,
): boolean {
  const terrain = ctx.terrain;
  if (terrain === undefined || effect.maxRange === undefined) return false; // caller-gated; keep types honest
  // Guarding the attacker too keeps `entityNode`'s `world.get` from throwing on one that lost its Position.
  if (world.tryGet(attacker, Position) === undefined) return true;
  if (world.tryGet(effect.target, Position) === undefined) return true;
  if (world.has(effect.target, Resting) || standsAtPost(world, effect.target) !== null) return true;
  // Measuring to the target's combat node, the nearest wall cell for a building, matches the whiff band to
  // the reach the swing engaged within.
  const attackerNode = entityNode(world, terrain, attacker);
  const dist = hexNodeDistance(
    terrain,
    attackerNode,
    combatTargetNode(world, ctx, terrain, attackerNode, effect.target),
  );
  return dist > effect.maxRange + MELEE_FOLLOW_NODES;
}

export interface HitDamage {
  readonly damage: number;
  readonly targetMaxHealth: number;
  /** The striker's critical hit came up for this blow, or it was his first from hiding. */
  readonly critical?: true;
  /** The blow carried electricity. */
  readonly charged?: true;
  readonly targetIdentity?: SettlerIdentity;
  readonly frozen?: true;
}

/** An arrow the victim's shield or his nation's soldier trait blocked: it landed as a blow of no damage. */
export interface BlockedArrow {
  readonly blocked: WeaponArrowBlock;
}

/** An arrow the victim's agility kept off: it never touched him. */
export interface DodgedArrow {
  readonly dodged: true;
}

const PERCENT = 100;

/** What landed the blow: a melee swing, a shot at its own mark, or a siege burst on a side not at war with
 *  the shooter. */
type BlowSource = 'melee' | 'projectile' | 'collateral';

const NO_DAMAGE: DealtBlow = { damage: 0, critical: false };

/**
 * Land one combat blow, shared by a melee swing at its ATTACK frame and a ranged projectile on contact so
 * the two cannot drift. {@link landedDamage} turns `blow.damage` into the hitpoints taken, on contact;
 * returns its wound, the {@link BlockedArrow} or {@link DodgedArrow} of an arrow that did not wound, or null when
 * computed damage is non-positive. An arrow, every shot but a vehicle's stone and a thrown good, may be
 * blocked by the victim's shield or his nation's soldier trait ({@link rolledArrowBlock}), landing as a blow
 * that does no damage, or else dodged by an agile one ({@link rolledDodge}), who takes no more notice of it
 * than of a stray. An arrow about to wound him has him drink the agility draught he carries
 * ({@link quickenByArrow}) and may already be dodged by it.
 * Original behavior: only a living human striker's amulets count, so a defence-mode building's shot
 * carries none. Reaching 0 hitpoints is dead; `cleanupSystem` reaps the corpse at the end of the tick. A dead
 * attacker is tolerated, since a dead archer's arrow still lands. A `collateral` blow, a siege burst on a side
 * not at war with the shooter, wounds as any other but provokes no stance change and records no attack.
 */
export function resolveCombatHit(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  target: Entity,
  blow: LandingBlow,
  pendingReactions: PendingHitReaction[],
  source: BlowSource,
): HitDamage | BlockedArrow | DodgedArrow | null {
  // Children are immune until growth removes Age, including collateral projectile hits.
  // Original behavior reported by the owner; not independently verified in the running original.
  if (world.has(target, Age)) return null;
  // A lobby peace spares its members every blow from each other, and so provokes no stance change either.
  // A shot outliving its shooter has no owner here; the flight keys the peace on its recorded side.
  if (ownersAtPeace(world, attacker, target)) return null;
  // A target felled earlier this tick still holds its Health until cleanup reaps it: a blow there lands on a
  // corpse, which earns nothing and provokes no one, the same as a shot that is never loosed at one.
  const pool = world.tryGet(target, Health);
  if (pool === undefined || pool.hitpoints <= 0) return null;
  const from = blow.undirected === true ? undefined : (blow.from ?? world.tryGet(attacker, Position));
  const weaponMainType = blow.weaponMainType ?? undefined;
  // A melee blow draws on its striker's fight experience as it lands; a shot draws on none.
  const experience = source === 'melee' ? world.tryGet(attacker, SettlerProgress)?.experience : undefined;
  const fightUnits = experience === undefined ? 0 : fightUnitsWith(experience, weaponMainType);
  const arrow = source !== 'melee' && blow.vehicleShot !== true && blow.thrownShot !== true;
  const blocked = arrow ? rolledArrowBlock(world, ctx, target, from) : undefined;
  const landed =
    blocked !== undefined
      ? NO_DAMAGE
      : landedDamage(
          world,
          ctx,
          attacker,
          target,
          blow.damage,
          from,
          blow.vehicleShot === true,
          fightUnits,
          blow.ambushPct,
        );
  // The side that struck, which a shot recorded as it was loosed, so it stands when the shooter is gone. Its
  // damage rule scales what the blow takes after armor, amulets and the critical roll.
  const side = blow.side === undefined ? ownerOf(world, attacker) : (blow.side ?? undefined);
  const { charge } = landed;
  let struck = ruledBlowDamage(world, side, landed.damage);
  const bolt =
    charge !== undefined && struck > 0 && boltStrikes(ctx, charge.bolt, struck, pool.max)
      ? charge.bolt
      : undefined;
  if (bolt !== undefined && charge !== undefined) struck = ruledBlowDamage(world, side, charge.boltDamage);
  const fire = struck > 0 ? fireOfBlow(world, ctx, attacker, target, blow, source, from, side) : null;
  const damage = struck + (fire?.hit ?? 0);
  // A blow counts as damaging by its damage value, before a script's shield. Original behavior: a blow that
  // does no damage is silent, earns nothing and is no attack on the victim's side.
  const dealtDamage = damage > 0;
  const dealt = isUnharmable(world, ctx.content, target) ? 0 : Math.max(0, damage);
  // Ahead of all the arrow does to him, so the one that starts a draught may be the first it keeps off.
  if (arrow && blocked === undefined) {
    if (dealt > 0) quickenByArrow(world, ctx, target);
    if (rolledDodge(world, ctx, target)) return { dodged: true };
  }
  const identity = trySettlerIdentity(world, ctx.content, target);
  const wound: HitDamage = {
    damage: Math.min(pool.hitpoints, dealt),
    targetMaxHealth: pool.max,
    ...(landed.critical || blow.ambushPct !== undefined ? { critical: true as const } : {}),
    ...(charge !== undefined && dealtDamage ? { charged: true as const } : {}),
    ...(identity === undefined ? {} : { targetIdentity: { ...identity } }),
    ...(isFrozen(world, target) ? { frozen: true as const } : {}),
  };
  // Ranged hits do not emit this, because `projectileSystem` announces its own `projectileHit`.
  if (source === 'melee' && dealtDamage) announceMeleeHit(world, ctx, attacker, target, blow, wound);
  if (bolt !== undefined) announceLightning(world, ctx, target);
  // A script-shielded target still hears the blow and still turns on its attacker; only its pool is
  // spared here, as starvation spares it in the needs pass.
  let saved = false;
  if (dealt > 0) {
    saved = woundBearer(world, ctx, target, dealt, 'combat');
    markStructureDamaged(world, ctx, target);
  }
  stirHiding(world, ctx, target);
  // Original behavior: a struck beast turns angry and a struck person reacts whatever the damage. The
  // struck side answers a deck bowman's shot at his ship, the only body of him on the map.
  const striker = deckShipOf(world, ctx, attacker) ?? attacker;
  reactToBlowOnAnimal(world, ctx, striker, target);
  const attack = dealtDamage && source !== 'collateral';
  if (attack) provokeHostility(world, ctx, side, target);
  turnOnAttacker(world, ctx, striker, target);
  raiseHitAlarm(world, ctx, striker, target);
  const struckSide = ownerOf(world, target);
  if (attack && struckSide !== undefined) noteOffence(world, ctx, attacker, struckSide);
  // A damaging blow on a human marks its owner as attacked by the striking side, shield or no shield: the
  // original marks it on the computed damage, before the pool is touched.
  if (attack && (world.has(target, Person) || world.has(target, AnimalForm))) {
    recordPlayerAttack(world, struckSide, side);
  }
  const survives = world.get(target, Health).hitpoints > 0;
  if (dealt > 0) {
    if (source === 'melee') stirRage(world, ctx, attacker);
    if (survives) stirRage(world, ctx, target);
    teachByBlow(world, ctx, attacker, target, blow, source, survives);
  }
  if (survives) {
    // Ahead of the blow's other marks, none of which needs the clip the bolt caught him in. A script-shielded
    // body is not held.
    if (bolt !== undefined && dealt > 0)
      pendingReactions.push({ kind: 'shock', victim: target, ticks: bolt.holdSeconds * TICKS_PER_SECOND });
    const left = { dealt: dealt > 0 ? struck : 0, wound, saved, fire, stuns: landed.critical };
    markSurvivor(world, ctx, attacker, target, blow, source, left, pendingReactions);
  } else creditKill(world, ctx, attacker, side, target);
  if (blocked !== undefined) return { blocked };
  return dealtDamage ? wound : null;
}

function announceMeleeHit(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  target: Entity,
  blow: LandingBlow,
  wound: HitDamage,
): void {
  const at = world.tryGet(target, Position);
  if (at === undefined) return;
  const attackerPlayer = ownerOf(world, attacker);
  ctx.events.emit({
    kind: 'combatHit',
    ...wound,
    attacker,
    ...(attackerPlayer !== undefined ? { attackerPlayer } : {}),
    target,
    at: eventAt(at.x, at.y),
    ...(blow.weaponMainType != null ? { weaponMainType: blow.weaponMainType } : {}),
    ...(blow.hitSoundType != null ? { soundType: blow.hitSoundType } : {}),
    ...(isStructureTarget(world, target) ? { structure: true } : {}),
  });
}

/**
 * The fight experience of a blow that took hitpoints, earned by blow time: a script-shielded target trains
 * neither its striker nor itself, or an army could train to full on an indestructible house. A shot grants
 * its striker's once for all it strikes (`projectileSystem`).
 */
function teachByBlow(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  target: Entity,
  blow: LandingBlow,
  source: BlowSource,
  survives: boolean,
): void {
  const blowTicks = source === 'melee' ? meleeClipTicks(world, ctx, attacker) : (blow.blowTicks ?? 0);
  const share = blow.blowShare ?? WHOLE_CLIP;
  if (source === 'melee') {
    const struck = isStructureTarget(world, target) ? 'structure' : fightBodyOf(world, target);
    const weaponMainType = blow.weaponMainType ?? undefined;
    grantFightExperience(world, ctx, attacker, weaponMainType, 'melee', blowTicks, struck, share);
  }
  if (survives && (world.has(target, Person) || world.has(target, AnimalForm))) {
    grantBlowTakenExperience(world, ctx, target, attacker, blowTicks, share);
  }
}

/** What a wounding blow leaves behind on a target it did not kill. */
interface SurvivedBlow {
  /** What the blow took without its fire, which raises neither its frost nor its poison. */
  readonly dealt: number;
  readonly wound: HitDamage;
  readonly saved: boolean;
  readonly fire: BlowFire | null;
  /** The striker's critical hit came up. */
  readonly stuns: boolean;
}

/** What a blow leaves on a target it did not kill: frost, poison and, by chance, a fire where it took
 *  hitpoints, a stun and the flinch. The reactions are applied after the caller's loop. */
function markSurvivor(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  target: Entity,
  blow: LandingBlow,
  source: BlowSource,
  { dealt, wound, saved, fire, stuns }: SurvivedBlow,
  pendingReactions: PendingHitReaction[],
): void {
  const maxHealth = wound.targetMaxHealth;
  if (dealt > 0) {
    const frostPoints = frostFromDamage(dealt, maxHealth, frostPctOf(world, ctx, attacker, blow, source));
    if (frostPoints > 0) pendingReactions.push({ kind: 'chill', victim: target, points: frostPoints });
    // A blow Divine Care took leaves no poison and no fire, which would kill him after all.
    if (!saved) {
      poisonStruck(world, ctx, attacker, target, blow, source, dealt);
      if (fire !== null) {
        const size = drawnBlaze(ctx, ignitionChances(fire.fire, wound.damage, maxHealth));
        const side = sideOfBlow(world, attacker, blow, source);
        if (size !== null) setAblaze(world, target, blazeOf(fire, size), attacker, side);
      }
    }
  }
  // A good that stuns does so every time, a critical hit of the amulet by chance, a vehicle never is (owner
  // ruling).
  if (wound.targetIdentity !== undefined && !world.has(target, Vehicle)) {
    if (blow.stunTicks !== undefined)
      pendingReactions.push({ kind: 'stun', victim: target, ticks: blow.stunTicks });
    if (stuns && criticalStuns(ctx, wound.damage, maxHealth))
      pendingReactions.push({ kind: 'stun', victim: target, ticks: CRITICAL_STUN_TICKS });
  }
  collectHitReaction(world, ctx, target, pendingReactions);
}

/** The frost percent of a blow: its melee striker's, or what a shot carries, a vehicle's stone none. */
function frostPctOf(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  blow: LandingBlow,
  source: BlowSource,
): number {
  if (source === 'melee') return frostOnHitPctOf(world, ctx.content, attacker);
  return blow.vehicleShot === true ? 0 : (blow.frostOnHitPct ?? 0);
}

/**
 * Leave poison in a survivor a blow took `dealt` hitpoints from. A melee striker spends a use of his vial
 * here; an arrow carries the poison its shooter spent at release. A vehicle's stone and a siege burst
 * carry none.
 */
function poisonStruck(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  target: Entity,
  blow: LandingBlow,
  source: BlowSource,
  dealt: number,
): void {
  if (source === 'collateral' || blow.vehicleShot === true) return;
  const dose = source === 'projectile' ? blow.poison : spendPoisonUse(world, ctx, attacker, target);
  if (dose === undefined) return;
  const side = sideOfBlow(world, attacker, blow, source);
  poison(world, target, poisonOfBlow(dealt, dose), dose, attacker, side);
}

/** The side a lingering wound of the blow is on the account of: a shot's recorded one, a striker's owner. */
function sideOfBlow(world: World, attacker: Entity, blow: LandingBlow, source: BlowSource): number | null {
  return (source === 'projectile' ? blow.side : ownerOf(world, attacker)) ?? null;
}

/** The fire of one blow, in hitpoints its victim takes: at once, and from each size of fire it may light. */
interface BlowFire extends ReturnType<typeof fireVs> {
  readonly fire: EquipFire;
}

/** The size of fire a blow lights, in one draw, or null for none. */
function drawnBlaze(ctx: SystemContext, chances: ReturnType<typeof ignitionChances>): BlazeSize | null {
  const roll = ctx.rng.int(PERCENT);
  if (roll < chances.big) return 'big';
  return roll < chances.big + chances.small ? 'small' : null;
}

const blazeOf = (fire: BlowFire, size: BlazeSize): Blaze => ({
  size,
  hitpoints: fire[size],
  seconds: fire.fire[size].seconds,
});

/**
 * The fire a wounding blow strikes a living body with: its melee striker's, or what a shot carries. A
 * vehicle's stone and a siege burst carry none. The victim's armor, guard and amulets and the damage rule of
 * the blow's `side` count against it as against the blow.
 */
function fireOfBlow(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  target: Entity,
  blow: LandingBlow,
  source: BlowSource,
  from: { readonly x: Fixed; readonly y: Fixed } | undefined,
  side: number | undefined,
): BlowFire | null {
  if (source === 'collateral' || blow.vehicleShot === true) return null;
  const fire = source === 'projectile' ? blow.fireOnHit : fireOnHitOf(world, ctx.content, attacker);
  if (fire === undefined || !isLivingBody(world, target)) return null;
  const taken = (amount: number): number =>
    ruledBlowDamage(world, side, fireTakenBy(world, ctx, target, amount, from));
  const { hit, small, big } = fireVs(fire, targetMaterial(world, ctx, target));
  return { fire, hit: taken(hit), small: taken(small), big: taken(big) };
}

/** The length in ticks of a melee striker's attack clip, man or beast; 0 for a striker with no identity. */
function meleeClipTicks(world: World, ctx: SystemContext, attacker: Entity): number {
  const identity = trySettlerIdentity(world, ctx.content, attacker);
  return identity === undefined ? 0 : attackClipTiming(ctx.content, identity).length;
}

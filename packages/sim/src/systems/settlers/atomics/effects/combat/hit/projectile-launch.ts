import { type EquipFire, type EquipPoison, hexDistanceBetween } from '@open-northland/data';
import {
  Building,
  BurningShots,
  FULL_PACE_PCT,
  Health,
  Owner,
  Palisade,
  Position,
  Projectile,
  SettlerProgress,
  tirednessOf,
  Unloaded,
} from '../../../../../../components/index.js';
import type { AtomicEffect } from '../../../../../../core/atomic-effect.js';
import { eventAt } from '../../../../../../core/events.js';
import type { Fixed } from '../../../../../../core/fixed.js';
import type { Entity, World } from '../../../../../../ecs/world.js';
import { nodeHxOfPosition, nodeHyOfPosition, positionOfNode } from '../../../../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../../../../nav/terrain/index.js';
import { ownFire } from '../../../../../conflict/effects/ablaze.js';
import { takeAmbush } from '../../../../../conflict/effects/ambush.js';
import { blownSpread } from '../../../../../conflict/effects/storm-hold.js';
import { POSTED_SWING_SHARE_PCT, standsAtPost } from '../../../../../conflict/posts/tower-post.js';
import type { FallenMark } from '../../../../../conflict/shots/fallen-mark.js';
import {
  isLiveMark,
  leadPoint,
  mapPointDistance,
  marksmanSpread,
  scatteredNode,
  shotFlightTicks,
  shotLandDelay,
  tiredAimMalus,
} from '../../../../../conflict/shots/shot-aim.js';
import { spendThrow } from '../../../../../conflict/shots/thrown.js';
import { buildingBodyNodes } from '../../../../../conflict/target-node.js';
import { attackClipTiming, type MissileShot } from '../../../../../conflict/weapons.js';
import type { SystemContext } from '../../../../../context.js';
import {
  fireOnHitOf,
  frostOnHitPctOf,
  spendBurningShotUse,
  spendPoisonUse,
} from '../../../../../equipment/index.js';
import { type BlowShare, personalFightPoints } from '../../../../../progression/index.js';
import { isHero, trySettlerIdentity } from '../../../../../readviews/index.js';
import { entityNode } from '../../../../../spatial/nodes.js';
import { exploreAround, SHOT_SIGHT_NODES } from '../../../../../vision/index.js';

/** One shot as its shooter looses it: who fires, the weapon it carries, and where it comes down. */
export interface LooseShot {
  readonly source: Entity;
  /** The person who shoots from a building on alarm (`Projectile.defender`). */
  readonly defender?: Entity;
  /** Null for a shot at the place its target fell. */
  readonly target: Entity | null;
  readonly player: number | null;
  readonly weapon: MissileShot;
  readonly weaponMainType: number | null;
  /** The attack cadence in ticks the shot stands for (`Projectile.blowTicks`). */
  readonly blowTicks: number;
  /** The shot's share of that cadence (`Projectile.blowShare`); absent, the whole of it. */
  readonly blowShare?: BlowShare;
  /** The building the shot leaves from, a defence-mode one or a posted archer's, read only by the render. */
  readonly cover: Entity | null;
  readonly aim: { readonly x: Fixed; readonly y: Fixed };
  /** Where the shot leaves from when its source stands nowhere on the map: the ship a deck bowman rides. */
  readonly from?: { readonly x: Fixed; readonly y: Fixed };
  readonly frostOnHitPct?: number;
  /** The fire the shooter's amulet or jar of Greek fire gives this shot. */
  readonly fireOnHit?: EquipFire;
  /** As `Projectile.ambushPct`. */
  readonly ambushPct?: number;
  /** The dose the shooter spent on this shot. */
  readonly poison?: EquipPoison;
  readonly burning?: boolean;
  /** Alight from the shooter's fire amulet alone (`Projectile.amuletLit`). */
  readonly amuletLit?: boolean;
}

/**
 * Loose a settler's ranged swing at its attack-event frame. The shot is aimed where the target will be:
 * ahead of a walking one, at a random node of a building's or a wall's body. Its damage resolves on contact
 * against whatever it strikes. Original behavior, but for the arrow whose target died during the draw, which
 * flies to where it fell (`rememberFallenMarks`).
 */
export function launchProjectile(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  effect: Extract<AtomicEffect, { kind: 'attack' }>,
  share: BlowShare,
): void {
  const weapon = effect.projectile;
  if (weapon === undefined) return; // not a ranged swing; the caller already gates this
  // Checked before the aim draws, so a withheld shot takes nothing from the stream.
  const mark = shotMark(world, effect);
  if (!world.has(attacker, Position) || mark === undefined) return;
  // One missile a throw, whatever the number of blows the clip it borrows lands.
  if (effect.thrown !== undefined) {
    if (share.event > 0 || !spendThrow(world, ctx, attacker, effect.thrown.goodType)) return;
  }
  const mainType = effect.weaponMainType ?? null;
  const ambushPct = takeAmbush(world, attacker, effect.ambushPct);
  looseSettlerShot(world, ctx, attacker, attacker, mark, weapon, mainType, 0, share, ambushPct);
  if (weapon.reloads === true) world.add(attacker, Unloaded, {});
}

/** What a ranged swing's shot is aimed at: its live target, or for an arrow or a bolt the place the target
 *  fell. One drained earlier this tick is not reaped yet and lies where it stands. */
function shotMark(
  world: World,
  effect: Extract<AtomicEffect, { kind: 'attack' }>,
): Entity | FallenMark | undefined {
  if (isLiveMark(world, effect.target)) return effect.target;
  if (effect.thrown !== undefined) return undefined;
  if (effect.fallenAt !== undefined) return effect.fallenAt;
  return world.has(effect.target, Health) ? world.tryGet(effect.target, Position) : undefined;
}

/**
 * Loose settler `shooter`'s shot at `mark` from `body`: the shooter himself, or the ship a deck bowman
 * rides. A shot at a fallen target spends no poison and no Greek fire. `extraSpread` nodes widen its scatter;
 * `share` is the shot's share of the shooter's attack clip.
 */
export function looseSettlerShot(
  world: World,
  ctx: SystemContext,
  shooter: Entity,
  body: Entity,
  mark: Entity | FallenMark,
  weapon: MissileShot,
  weaponMainType: number | null,
  extraSpread: number,
  share?: BlowShare,
  ambushPct?: number,
): void {
  const release = world.tryGet(body, Position);
  if (release === undefined) return;
  const experience = world.tryGet(shooter, SettlerProgress)?.experience ?? new Map<number, number>();
  const settler = trySettlerIdentity(world, ctx.content, shooter);
  const frostOnHitPct = frostOnHitPctOf(world, ctx.content, shooter);
  const amuletFire = fireOnHitOf(world, ctx.content, shooter);
  // An arrow or a javelin is poisoned as it leaves the hand, so a miss wastes the use.
  const target = typeof mark === 'object' ? null : mark;
  const poison = target === null ? undefined : spendPoisonUse(world, ctx, shooter, target);
  // A thrown good never flies alight, so it leaves the bearer's Greek fire unspent. Our rule.
  const thrown = weapon.thrown === true;
  const jarFire = thrown || target === null ? undefined : spendBurningShotUse(world, ctx, shooter);
  const fuelled = jarFire !== undefined || (!thrown && world.has(shooter, BurningShots));
  const amuletLit = !fuelled && !thrown && amuletFire !== undefined;
  // The amulet's fire lights far more often, so it stands in for the jar's.
  const fireOnHit = amuletFire ?? jarFire;
  const post = standsAtPost(world, shooter);
  const clipTicks = settler === undefined ? 0 : attackClipTiming(ctx.content, settler).length;
  looseProjectile(world, ctx, {
    source: shooter,
    target,
    player: world.tryGet(shooter, Owner)?.player ?? null,
    weapon,
    weaponMainType,
    blowTicks: post === null ? clipTicks : Math.floor((clipTicks * POSTED_SWING_SHARE_PCT) / FULL_PACE_PCT),
    ...(share !== undefined && share.events > 1 ? { blowShare: share } : {}),
    cover: post,
    aim: settlerAim(world, ctx, shooter, body, mark, weapon, experience, extraSpread),
    ...(body !== shooter ? { from: release } : {}),
    ...(frostOnHitPct > 0 ? { frostOnHitPct } : {}),
    ...(fireOnHit !== undefined ? { fireOnHit } : {}),
    ...(ambushPct !== undefined ? { ambushPct } : {}),
    ...(poison !== undefined ? { poison } : {}),
    burning: fuelled || amuletLit,
    amuletLit,
  });
}

/**
 * Where a settler's shot at `shotAt` comes down: the point it aims at, scattered by his practice, his
 * tiredness and how well his weapon aims, or by the sandstorm it flies through. Original behavior but for the
 * tiredness, the weapon and the storm; a hero shoots true outside one. A thrown good keeps to the man himself
 * in flight (`projectileSystem`).
 */
function settlerAim(
  world: World,
  ctx: SystemContext,
  shooter: Entity,
  body: Entity,
  shotAt: Entity | FallenMark,
  weapon: MissileShot,
  experience: ReadonlyMap<number, number>,
  extraSpread: number,
): { x: Fixed; y: Fixed } {
  const terrain = ctx.terrain;
  if (terrain === undefined || weapon.thrown === true) {
    return typeof shotAt === 'object' ? shotAt : world.get(shotAt, Position);
  }
  let aim: { x: Fixed; y: Fixed };
  let mark: NodeId;
  if (typeof shotAt === 'object') {
    aim = { x: shotAt.x, y: shotAt.y };
    mark = terrain.nodeAtClamped(nodeHxOfPosition(aim.x, aim.y), nodeHyOfPosition(aim.x, aim.y));
  } else if (world.has(shotAt, Building) || world.has(shotAt, Palisade)) {
    const walls = buildingBodyNodes(world, ctx, terrain, shotAt);
    mark = walls[ctx.rng.int(walls.length)] ?? entityNode(world, terrain, shotAt);
    aim = positionOfNode(terrain.xOf(mark), terrain.yOf(mark));
  } else {
    aim = leadPoint(world, ctx, world.get(body, Position), shotAt, weapon.speed);
    mark = terrain.nodeAtClamped(nodeHxOfPosition(aim.x, aim.y), nodeHyOfPosition(aim.x, aim.y));
  }
  const from = entityNode(world, terrain, body);
  const distance = hexDistanceBetween(
    terrain.xOf(from),
    terrain.yOf(from),
    terrain.xOf(mark),
    terrain.yOf(mark),
  );
  const own = isHero(world, shooter)
    ? 0
    : marksmanSpread(
        ctx,
        distance,
        personalFightPoints(experience) + (weapon.aimBonusPct ?? 0),
        tiredAimMalus(tirednessOf(world, shooter)),
      ) + extraSpread;
  const blown = blownSpread(world, ctx, nodeAt(terrain, from), nodeAt(terrain, mark), distance);
  const spread = Math.max(own, blown);
  if (spread === 0) return aim;
  const landing = scatteredNode(ctx, terrain, mark, spread);
  return positionOfNode(terrain.xOf(landing), terrain.yOf(landing));
}

const nodeAt = (terrain: TerrainGraph, node: NodeId) => ({ hx: terrain.xOf(node), hy: terrain.yOf(node) });

/** Put `shot` in flight from its source's position toward its aim. */
export function looseProjectile(world: World, ctx: SystemContext, shot: LooseShot): void {
  const from = shot.from ?? world.tryGet(shot.source, Position);
  if (from === undefined) return;
  const p = world.create();
  world.add(p, Projectile, {
    source: shot.source,
    ...(shot.defender !== undefined ? { defender: shot.defender } : {}),
    target: shot.target,
    player: shot.player,
    hitSelf: shot.weapon.hitSelf,
    area: shot.weapon.area,
    // The shot owns its copies, as the swing owns its own.
    damage: { ...shot.weapon.damage },
    hitSounds: { ...shot.weapon.hitSounds },
    weaponMainType: shot.weaponMainType,
    blowTicks: shot.blowTicks,
    ...(shot.blowShare !== undefined ? { blowShare: shot.blowShare } : {}),
    ...(shot.frostOnHitPct !== undefined ? { frostOnHitPct: shot.frostOnHitPct } : {}),
    ...(shot.fireOnHit !== undefined ? { fireOnHit: ownFire(shot.fireOnHit) } : {}),
    ...(shot.ambushPct !== undefined ? { ambushPct: shot.ambushPct } : {}),
    ...(shot.poison !== undefined ? { poison: { ...shot.poison } } : {}),
    ...(shot.burning === true ? { burning: true as const } : {}),
    ...(shot.amuletLit === true ? { amuletLit: true as const } : {}),
    missSounds: { ...shot.weapon.missSounds },
    munitionType: shot.weapon.munitionType,
    ...(shot.weapon.thrown === true ? { thrown: true } : {}),
    ...(shot.weapon.stunTicks !== undefined ? { stunTicks: shot.weapon.stunTicks } : {}),
    // Frozen at release: the flight's start and the landing blow's direction.
    originX: from.x,
    originY: from.y,
    // The release-time chord the drawn flight follows; a runner bends a thrown good's alone.
    aimX: shot.aim.x,
    aimY: shot.aim.y,
    cover: shot.cover,
    launchTick: ctx.tick,
    // Original behavior: the flight time runs from the shooter to where the shot comes down.
    landTick: ctx.tick + shotLandDelay(shotFlightTicks(mapPointDistance(from, shot.aim), shot.weapon.speed)),
    impact: null,
  });
  // Original behavior: a shooter sees where its shot is aimed.
  exploreAround(world, ctx.fog, shot.player, shot.aim, SHOT_SIGHT_NODES);
  ctx.events.emit({
    kind: 'projectileLaunched',
    projectile: p,
    shooter: shot.source,
    ...(shot.target !== null ? { target: shot.target } : {}),
    munitionType: shot.weapon.munitionType,
    ...(shot.burning === true ? { burning: true as const } : {}),
    at: eventAt(from.x, from.y),
  });
}

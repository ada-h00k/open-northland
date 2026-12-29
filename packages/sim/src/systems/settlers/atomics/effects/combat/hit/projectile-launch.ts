import { type EquipPoison, hexDistanceBetween } from '@open-northland/data';
import {
  Building,
  BurningShots,
  FULL_PACE_PCT,
  Health,
  Owner,
  Palisade,
  Position,
  Projectile,
  Settler,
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
import {
  leadPoint,
  mapPointDistance,
  marksmanSpread,
  scatteredNode,
  shotFlightTicks,
  shotLandDelay,
  tiredAimMalus,
} from '../../../../../conflict/shot-aim.js';
import { blownSpread } from '../../../../../conflict/storm-hold.js';
import { buildingBodyNodes } from '../../../../../conflict/target-node.js';
import { spendThrow } from '../../../../../conflict/thrown.js';
import { POSTED_SWING_SHARE_PCT, standsAtPost } from '../../../../../conflict/tower-post.js';
import { attackClipTiming, type MissileShot } from '../../../../../conflict/weapons.js';
import type { SystemContext } from '../../../../../context.js';
import { frostOnHitPctOf, spendBurningShotUse, spendPoisonUse } from '../../../../../equipment/index.js';
import { type BlowShare, personalFightPoints } from '../../../../../progression/index.js';
import { isHero, trySettlerIdentity } from '../../../../../readviews/index.js';
import { entityNode } from '../../../../../spatial/nodes.js';
import { exploreAround, SHOT_SIGHT_NODES } from '../../../../../vision/index.js';

/** One shot as its shooter looses it: who fires, the weapon it carries, and where it comes down. */
export interface LooseShot {
  readonly source: Entity;
  /** The person who shoots from a building on alarm (`Projectile.defender`). */
  readonly defender?: Entity;
  readonly target: Entity;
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
  /** The dose the shooter spent on this shot. */
  readonly poison?: EquipPoison;
  readonly burning?: boolean;
}

/**
 * Loose a settler's ranged swing at its attack-event frame. The shot is aimed where the target will be:
 * ahead of a walking one, at a random node of a building's or a wall's body. Its damage resolves on contact
 * against whatever it strikes. Original behavior.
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
  if (!world.has(attacker, Position) || !world.has(effect.target, Position)) return;
  // A target drained to 0 earlier this tick is dead but not yet reaped: no shot, and no launch cue, at a
  // corpse. Checked before the aim draws, so a withheld shot takes nothing from the stream.
  if ((world.tryGet(effect.target, Health)?.hitpoints ?? 0) <= 0) return;
  // One missile a throw, whatever the number of blows the clip it borrows lands.
  if (effect.thrown !== undefined) {
    if (share.event > 0 || !spendThrow(world, ctx, attacker, effect.thrown.goodType)) return;
  }
  const mainType = effect.weaponMainType ?? null;
  looseSettlerShot(world, ctx, attacker, attacker, effect.target, weapon, mainType, 0, share);
  if (weapon.reloads === true) world.add(attacker, Unloaded, {});
}

/**
 * Loose settler `shooter`'s shot at `target` from `body`: the shooter himself, or the ship a deck bowman
 * rides. `extraSpread` nodes widen its scatter; `share` is the shot's share of the shooter's attack clip.
 */
export function looseSettlerShot(
  world: World,
  ctx: SystemContext,
  shooter: Entity,
  body: Entity,
  target: Entity,
  weapon: MissileShot,
  weaponMainType: number | null,
  extraSpread: number,
  share?: BlowShare,
): void {
  const release = world.tryGet(body, Position);
  if (release === undefined) return;
  const experience = world.tryGet(shooter, SettlerProgress)?.experience ?? new Map<number, number>();
  const settler = trySettlerIdentity(world, ctx.content, shooter);
  const frostOnHitPct = frostOnHitPctOf(world, ctx.content, shooter);
  // An arrow or a javelin is poisoned as it leaves the hand, so a miss wastes the use.
  const poison = spendPoisonUse(world, ctx, shooter, target);
  // A thrown good never flies alight, so it leaves the bearer's Greek fire unspent. The owner's ruling.
  const thrown = weapon.thrown === true;
  const lit = !thrown && spendBurningShotUse(world, ctx, shooter);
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
    aim: settlerAim(world, ctx, shooter, body, target, weapon, experience, extraSpread),
    ...(body !== shooter ? { from: release } : {}),
    ...(frostOnHitPct > 0 ? { frostOnHitPct } : {}),
    ...(poison !== undefined ? { poison } : {}),
    burning: lit || (!thrown && world.has(shooter, BurningShots)),
  });
}

/**
 * Where a settler's shot at `target` comes down: the point it aims at, scattered by how practised a bowman
 * it is over the range, how tired, and how well his weapon aims, or by the sandstorm it flies through.
 * Original behavior but for the tiredness, the weapon and the storm; a hero shoots true outside one.
 */
function settlerAim(
  world: World,
  ctx: SystemContext,
  shooter: Entity,
  body: Entity,
  target: Entity,
  weapon: MissileShot,
  experience: ReadonlyMap<number, number>,
  extraSpread: number,
): { x: Fixed; y: Fixed } {
  const terrain = ctx.terrain;
  if (terrain === undefined) return world.get(target, Position);
  let aim: { x: Fixed; y: Fixed };
  let mark = entityNode(world, terrain, target);
  if (world.has(target, Building) || world.has(target, Palisade)) {
    const walls = buildingBodyNodes(world, ctx, terrain, target);
    mark = walls[ctx.rng.int(walls.length)] ?? mark;
    aim = positionOfNode(terrain.xOf(mark), terrain.yOf(mark));
  } else {
    aim = leadPoint(world, ctx, world.get(body, Position), target, weapon.speed);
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
  const tribe = world.tryGet(shooter, Settler)?.tribe;
  const blown = blownSpread(world, ctx, tribe, nodeAt(terrain, from), nodeAt(terrain, mark), distance);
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
    ...(shot.poison !== undefined ? { poison: { ...shot.poison } } : {}),
    ...(shot.burning === true ? { burning: true as const } : {}),
    missSounds: { ...shot.weapon.missSounds },
    munitionType: shot.weapon.munitionType,
    ...(shot.weapon.thrown === true ? { thrown: true } : {}),
    ...(shot.weapon.stunTicks !== undefined ? { stunTicks: shot.weapon.stunTicks } : {}),
    ...(shot.weapon.rootTicks !== undefined ? { rootTicks: shot.weapon.rootTicks } : {}),
    // Frozen at release: the flight's start and the landing blow's direction.
    originX: from.x,
    originY: from.y,
    // The release-time chord the drawn flight follows; a runner cannot bend an arrow in flight.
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
    target: shot.target,
    munitionType: shot.weapon.munitionType,
    ...(shot.burning === true ? { burning: true as const } : {}),
    at: eventAt(from.x, from.y),
  });
}

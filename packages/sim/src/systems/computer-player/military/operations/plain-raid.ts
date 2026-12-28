import {
  AttackOrder,
  diplomacyStance,
  type OperationEndReason,
  type RaidOperation,
} from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import { TICKS_PER_SECOND } from '../../../../core/loop.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, nodeManhattan } from '../../../../nav/halfcell.js';
import { moduleBeatDue } from '../../../ai-shared/cadence.js';
import { isRangedFighter } from '../../../ai-shared/military/census.js';
import { stanceOrder } from '../../../ai-shared/military/stance.js';
import { WAVE_MIN_SOLDIERS } from '../muster.js';
import { bandCentre, gatheredAt, homeOf, isAlive, readyAtHome } from './band.js';
import { enter, type OperationEnv } from './lifecycle.js';
import {
  alarmedHouseNear,
  believedShooters,
  exposedWorkers,
  flankRoute,
  pickPlainTarget,
  underFire,
} from './plain-raid-target.js';
import {
  bandPoints,
  homeStance,
  RAID_BAND_MEN,
  RAID_FORM_TIMEOUT_TICKS,
  RAID_GATHER_RADIUS_NODES,
  RAID_KILLS_ENOUGH,
  RAID_LOOK_EVERY_DECISIONS,
  RAID_MIN_MEN,
  RAID_STANCE,
  raidsFromTick,
  walkBand,
} from './raid-band.js';
import { fighterPointsNear, nodeOfEntity, visibleEnemyFighters } from './raid-target.js';

// The raid of the levels below hard: a small band, archers first, swings out to the flank of the enemy base
// clear of its bows, each man strikes another of the people it finds at work there, and it comes home by the
// way it went once it has struck enough of them or sees the enemy answer. Every figure below is authored.

const SECONDS_PER_MINUTE = 60;

/** The free men it always leaves at the barracks door: the smallest wave. */
const PLAIN_RAID_HOME_FLOOR_MEN = WAVE_MIN_SOLDIERS;
/** The most it walks one leg, strikes, or walks home. */
const PLAIN_RAID_LEG_TIMEOUT_TICKS = 2 * SECONDS_PER_MINUTE * TICKS_PER_SECOND;
const PLAIN_RAID_STRIKE_TIMEOUT_TICKS = 3 * SECONDS_PER_MINUTE * TICKS_PER_SECOND;
const PLAIN_RAID_WITHDRAW_TIMEOUT_TICKS = 3 * SECONDS_PER_MINUTE * TICKS_PER_SECOND;
/** How far around its target, or itself, it looks for people to strike. */
const PLAIN_RAID_STRIKE_RADIUS_NODES = 32;
/** How far off it sees the enemy's answer coming and turns back from more than it can beat. */
const PLAIN_RAID_ANSWER_RADIUS_NODES = 40;
/** How long it waits at its target for someone to strike before it goes home. */
const PLAIN_RAID_IDLE_TICKS = 30 * TICKS_PER_SECOND;
/** The share of its men, in percent, it may lose before it turns back. */
const PLAIN_RAID_LOSS_PCT = 50;

const PERCENT = 100;

function gathered(world: World, members: readonly Entity[], at: HalfCellNode): boolean {
  return gatheredAt(world, members, at, RAID_GATHER_RADIUS_NODES);
}

function targetNode(op: RaidOperation): HalfCellNode {
  return { hx: op.target.hx, hy: op.target.hy };
}

/** Where the band's current leg ends: the next flank waypoint, else the target. */
function legEnd(op: RaidOperation): HalfCellNode {
  return op.waypoints[op.leg] ?? targetNode(op);
}

/** Turn the band home for `reason`, back the way it came: through the waypoints it has passed, the last
 *  first. */
function withdraw(env: OperationEnv, op: RaidOperation, reason: OperationEndReason): PlayerCommand[] {
  enter(op, 'withdrawing', env.ctx.tick, reason);
  op.leg = Math.min(op.leg, op.waypoints.length);
  return walkBand(env, op.members, wayBack(env, op), true);
}

/** Where the band's walk home leads next: the last waypoint it has yet to walk back through, else home. */
function wayBack(env: OperationEnv, op: RaidOperation): HalfCellNode {
  return op.waypoints[op.leg - 1] ?? homeOf(env);
}

/** Why the band should turn back now, or null. Costs the enemies' fighters, militia and buildings. */
function abortReason(env: OperationEnv, op: RaidOperation): OperationEndReason | null {
  const { world, ctx, seat } = env;
  const owner = op.target.owner;
  if (env.orders.raidsRecalled) return 'postureChanged';
  if (owner === null || diplomacyStance(world, seat, owner) !== 'enemy') return 'targetLost';
  if ((op.startMen - op.members.length) * PERCENT >= op.startMen * PLAIN_RAID_LOSS_PCT) return 'losses';
  if (op.killed >= RAID_KILLS_ENOUGH) return 'enoughStruck';
  const centre = bandCentre(world, op.members);
  if (centre === null) return null;
  const shooters = believedShooters(world, ctx, seat);
  if ([...op.waypoints.slice(op.leg), targetNode(op)].some((at) => underFire(shooters, at)))
    return 'towerInReach';
  if (alarmedHouseNear(world, ctx, seat, centre)) return 'defenceMode';
  const fighters = visibleEnemyFighters(world, ctx, seat);
  const answer = fighterPointsNear(fighters, centre, PLAIN_RAID_ANSWER_RADIUS_NODES);
  return answer > bandPoints(env, op.members) ? 'outmatched' : null;
}

/** The enemy's people at work the band may strike now, out of every believed shooter's reach within
 *  {@link PLAIN_RAID_STRIKE_RADIUS_NODES} of itself or, once it acts past its last waypoint, of its target,
 *  the nearest to it first. */
function preyOf(env: OperationEnv, op: RaidOperation): Entity[] {
  const { world, ctx, seat } = env;
  const owner = op.target.owner;
  if (owner === null) return [];
  const at = targetNode(op);
  const centre = bandCentre(world, op.members) ?? at;
  const reached = op.state === 'acting' && op.leg >= op.waypoints.length;
  return exposedWorkers(world, ctx, seat, owner, believedShooters(world, ctx, seat))
    .flatMap(({ entity, at: node }) => {
      const distance = nodeManhattan(node, centre);
      const near =
        distance <= PLAIN_RAID_STRIKE_RADIUS_NODES ||
        (reached && nodeManhattan(node, at) <= PLAIN_RAID_STRIKE_RADIUS_NODES);
      return near ? [{ entity, distance }] : [];
    })
    .sort((a, b) => a.distance - b.distance || a.entity - b.entity)
    .map(({ entity }) => entity);
}

/**
 * The strike: every man not already on a live one is sent at one of `prey`, round the band in id order. With
 * none in sight a band that met its prey on the way takes up its way again; one past its last waypoint walks
 * onto the target, and home once it has waited {@link PLAIN_RAID_IDLE_TICKS} there.
 */
function strike(env: OperationEnv, op: RaidOperation, prey: readonly Entity[]): PlayerCommand[] {
  const { world, ctx } = env;
  if (prey.length === 0) {
    if (op.leg < op.waypoints.length) {
      enter(op, 'moving', ctx.tick);
      return walkBand(env, op.members, legEnd(op), true);
    }
    const at = targetNode(op);
    if (gathered(world, op.members, at) && ctx.tick - op.since >= PLAIN_RAID_IDLE_TICKS)
      return withdraw(env, op, 'nothingToStrike');
    return walkBand(env, op.members, at, false);
  }
  const hunted = new Set(prey);
  const commands: PlayerCommand[] = [];
  let next = 0;
  for (const e of op.members) {
    const current = world.tryGet(e, AttackOrder)?.target;
    if (current !== undefined && hunted.has(current)) continue;
    const quarry = prey[next++ % prey.length];
    if (quarry === undefined) continue;
    commands.push({ kind: 'attackUnit', entity: e, target: quarry, assault: true });
    if (!op.struck.includes(quarry)) op.struck = [...op.struck, quarry].sort((a, b) => a - b);
  }
  return commands;
}

export function stepPlainRaid(env: OperationEnv, op: RaidOperation): readonly PlayerCommand[] {
  const { world, ctx } = env;
  const tick = ctx.tick;
  op.killed = op.struck.filter((e) => !isAlive(world, e)).length;
  if (op.members.length === 0) {
    enter(op, 'failed', tick, 'wiped');
    return [];
  }
  const home = homeOf(env);
  switch (op.state) {
    case 'forming': {
      if (!env.orders.raidsAllowed) return withdraw(env, op, 'postureChanged');
      if (!gathered(world, op.members, home) && tick - op.since < RAID_FORM_TIMEOUT_TICKS)
        return walkBand(env, op.members, home, false);
      enter(op, 'moving', tick);
      return walkBand(env, op.members, legEnd(op), true);
    }
    case 'moving': {
      const reason = abortReason(env, op);
      if (reason !== null) return withdraw(env, op, reason);
      const prey = preyOf(env, op);
      // A worker struck at before does not stop the band again: one slipping in and out of a house would hold
      // it there without end.
      if (prey.some((e) => !op.struck.includes(e))) {
        enter(op, 'acting', tick);
        return strike(env, op, prey);
      }
      const end = legEnd(op);
      if (!gathered(world, op.members, end) && tick - op.since < PLAIN_RAID_LEG_TIMEOUT_TICKS)
        return walkBand(env, op.members, end, false);
      if (op.leg < op.waypoints.length) {
        op.leg++;
        enter(op, 'moving', tick);
        return walkBand(env, op.members, legEnd(op), true);
      }
      enter(op, 'acting', tick);
      return strike(env, op, prey);
    }
    case 'acting': {
      const reason = abortReason(env, op);
      if (reason !== null) return withdraw(env, op, reason);
      if (tick - op.since >= PLAIN_RAID_STRIKE_TIMEOUT_TICKS) return withdraw(env, op, 'timedOut');
      return strike(env, op, preyOf(env, op));
    }
    case 'withdrawing': {
      if (op.leg > 0) {
        const back = wayBack(env, op);
        if (!gathered(world, op.members, back) && tick - op.since < PLAIN_RAID_LEG_TIMEOUT_TICKS)
          return walkBand(env, op.members, back, false);
        op.leg--;
        enter(op, 'withdrawing', tick);
        return walkBand(env, op.members, wayBack(env, op), true);
      }
      if (gathered(world, op.members, home) || tick - op.since >= PLAIN_RAID_WITHDRAW_TIMEOUT_TICKS) {
        enter(op, 'done', tick);
        return homeStance(world, op.members);
      }
      return walkBand(env, op.members, home, false);
    }
    case 'done':
    case 'failed':
      return [];
  }
}

/**
 * A new plain raid when the seat's orders allow raids and its peace is over: from the free men on the door's
 * land and on no errand, leaving {@link PLAIN_RAID_HOME_FLOOR_MEN} of them, up to {@link RAID_BAND_MEN}, archers
 * first, then the nearest the door, then by id; at the best target ({@link pickPlainTarget}), by a way clear of
 * believed bows ({@link flankRoute}), looked for on every {@link RAID_LOOK_EVERY_DECISIONS}th decision.
 */
export function openPlainRaid(env: OperationEnv, free: readonly Entity[], id: number) {
  const { world, ctx, terrain, seat, home, orders } = env;
  if (!orders.raidsAllowed || ctx.tick < raidsFromTick(world, seat)) return null;
  const ready = readyAtHome(env, free);
  const size = Math.min(RAID_BAND_MEN, ready.length - PLAIN_RAID_HOME_FLOOR_MEN);
  if (size < RAID_MIN_MEN || !moduleBeatDue(ctx.tick, seat, RAID_LOOK_EVERY_DECISIONS)) return null;
  const shooters = believedShooters(world, ctx, seat);
  const target = pickPlainTarget(world, ctx, terrain, seat, home, shooters);
  if (target === null) return null;
  const waypoints = flankRoute(world, terrain, home, target, shooters);
  if (waypoints === null) return null;
  const ranked = ready
    .map((e) => ({
      e,
      ranged: isRangedFighter(world, ctx, e) ? 0 : 1,
      distance: nodeManhattan(nodeOfEntity(world, e) ?? homeOf(env), homeOf(env)),
    }))
    .sort((a, b) => a.ranged - b.ranged || a.distance - b.distance || a.e - b.e);
  const members = ranked
    .slice(0, size)
    .map(({ e }) => e)
    .sort((a, b) => a - b);
  const op: RaidOperation = {
    id,
    kind: 'raid',
    state: 'forming',
    since: ctx.tick,
    members,
    target,
    reason: null,
    waypoints,
    leg: 0,
    startMen: members.length,
    struck: [],
    killed: 0,
  };
  return {
    op,
    commands: [
      ...members.flatMap((e) => stanceOrder(world, e, RAID_STANCE)),
      ...walkBand(env, members, homeOf(env), false),
    ],
  };
}

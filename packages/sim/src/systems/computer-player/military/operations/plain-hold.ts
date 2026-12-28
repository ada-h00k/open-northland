import {
  type HoldOperation,
  type OperationEndReason,
  seatPeaceEndTick,
} from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import { TICKS_PER_SECOND } from '../../../../core/loop.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { moduleBeatDue } from '../../../ai-shared/cadence.js';
import { holdAreaOf } from '../../../ai-shared/hold-ground.js';
import { stanceOrder } from '../../../ai-shared/military/stance.js';
import { isTravelling } from '../../../movement/nav-state.js';
import { MILITARY_MODE } from '../../../readviews/index.js';
import { computerProfileOf, type Share } from '../../difficulty.js';
import { militaryDeadlineTick } from '../deadline.js';
import { gatheredAt, homeOf, readyAtHome, walkTo } from './band.js';
import { friendHoldsArea, insideArea, postOf, sightedAreaDefence } from './hold-area.js';
import {
  areaOf,
  bandPoints,
  draft,
  HOLD_GATHER_RADIUS_NODES,
  HOLD_HOME_FLOOR_MEN,
  HOLD_LOOK_EVERY_DECISIONS,
  HOLD_MARCH_TIMEOUT_TICKS,
  reaches,
  reinforceBand,
  sharedMen,
  strongestFirst,
} from './hold-band.js';
import { enter, type OperationEnv } from './lifecycle.js';
import { nodeOfEntity } from './raid-target.js';

// The hold of the levels below hard: a band walks straight into the area once the seat's military deadline has
// passed, draws single men from the army while the enemy it sees there grows, and comes home when it is
// outmatched or worn down. It raises nothing there and never waits for its chance. Every figure is authored.

const SECONDS_PER_MINUTE = 60;

/** The fewest men it sets out with or keeps before it turns back. */
const PLAIN_HOLD_MIN_MEN = 4;
/** It sets out, and reinforces, until its points reach this share of the defence believed at the area. */
const PLAIN_HOLD_EDGE: Share = { num: 5, den: 4 };
/** It turns back once the believed defence reaches this share of its points. */
const PLAIN_HOLD_OUTMATCHED: Share = { num: 3, den: 2 };
/** The share of all the men it sent, in percent, it may lose before it turns back. */
const PLAIN_HOLD_LOSS_PCT = 60;
/** How long after one ends before the next one forms. */
export const PLAIN_HOLD_RETRY_TICKS = 5 * SECONDS_PER_MINUTE * TICKS_PER_SECOND;
/** The most the band waits at the door to gather. */
const PLAIN_HOLD_FORM_TIMEOUT_TICKS = 30 * TICKS_PER_SECOND;

const PERCENT = 100;

/** The free men on the door's land, on no errand, past the home floor, strongest first. */
function spareMen(env: OperationEnv, free: readonly Entity[]): Entity[] {
  const ready = readyAtHome(env, free);
  return strongestFirst(env, ready).slice(0, Math.max(0, ready.length - HOLD_HOME_FLOOR_MEN));
}

function attackStances(world: World, men: readonly Entity[]): PlayerCommand[] {
  return men.flatMap((e) => stanceOrder(world, e, MILITARY_MODE.ATTACK));
}

/** Turn the band home for `reason`. */
function withdraw(env: OperationEnv, op: HoldOperation, reason: OperationEndReason): PlayerCommand[] {
  enter(op, 'withdrawing', env.ctx.tick, reason);
  return walkTo(env.world, op.members, homeOf(env), 'moveUnit', true, HOLD_GATHER_RADIUS_NODES);
}

/** The band's men outside the area who are not already walking go back to its post. */
function keepInside(env: OperationEnv, op: HoldOperation, everyone: boolean): PlayerCommand[] {
  const { world } = env;
  const area = areaOf(op);
  const commands: PlayerCommand[] = [];
  for (const e of op.members) {
    const at = nodeOfEntity(world, e);
    if (!everyone && (isTravelling(world, e) || (at !== null && insideArea(area, at)))) continue;
    commands.push({ kind: 'attackMoveUnit', entity: e, x: op.post.hx, y: op.post.hy });
  }
  return commands;
}

/** Reinforce from `free`, then judge whether the band turns back, and why. */
function reinforceOrAbort(
  env: OperationEnv,
  op: HoldOperation,
  free: Entity[],
): { readonly reason: OperationEndReason | null; readonly commands: PlayerCommand[] } {
  if (env.orders.hold === null) return { reason: 'postureChanged', commands: [] };
  const area = holdAreaOf(env.world, env.ctx, env.seat);
  if (area === null || area.point.hx !== op.target.hx || area.point.hy !== op.target.hy)
    return { reason: 'targetLost', commands: [] };
  const defence = sightedAreaDefence(env.world, env.ctx, env.seat, area);
  let points = bandPoints(env, op.members);
  const commands: PlayerCommand[] = [];
  if (!reaches(points, defence, PLAIN_HOLD_EDGE)) {
    const added = draft(env, spareMen(env, free), points, defence, 0, PLAIN_HOLD_EDGE);
    if (added.length > 0) {
      reinforceBand(op, free, added);
      points += bandPoints(env, added);
      commands.push(...attackStances(env.world, added));
    }
  }
  if (
    (op.sentMen - op.members.length) * PERCENT >= op.sentMen * PLAIN_HOLD_LOSS_PCT ||
    op.members.length < PLAIN_HOLD_MIN_MEN
  )
    return { reason: 'losses', commands };
  if (defence > 0 && reaches(defence, points, PLAIN_HOLD_OUTMATCHED))
    return { reason: 'outmatched', commands };
  return { reason: null, commands };
}

export function stepPlainHold(
  env: OperationEnv,
  op: HoldOperation,
  free: Entity[],
): readonly PlayerCommand[] {
  const { world, ctx } = env;
  const tick = ctx.tick;
  if (op.members.length === 0) {
    enter(op, 'failed', tick, 'wiped');
    return [];
  }
  const home = homeOf(env);
  switch (op.state) {
    case 'forming': {
      if (env.orders.hold === null) return withdraw(env, op, 'postureChanged');
      if (
        !gatheredAt(world, op.members, home, HOLD_GATHER_RADIUS_NODES) &&
        tick - op.since < PLAIN_HOLD_FORM_TIMEOUT_TICKS
      )
        return walkTo(world, op.members, home, 'attackMoveUnit', false, HOLD_GATHER_RADIUS_NODES);
      enter(op, 'moving', tick);
      return keepInside(env, op, true);
    }
    case 'moving':
    case 'acting': {
      const judged = reinforceOrAbort(env, op, free);
      if (judged.reason !== null) return [...judged.commands, ...withdraw(env, op, judged.reason)];
      if (op.state === 'moving' && (arrived(world, op) || tick - op.since >= HOLD_MARCH_TIMEOUT_TICKS))
        enter(op, 'acting', tick);
      return [...judged.commands, ...keepInside(env, op, false)];
    }
    case 'withdrawing': {
      if (
        gatheredAt(world, op.members, home, HOLD_GATHER_RADIUS_NODES) ||
        tick - op.since >= HOLD_MARCH_TIMEOUT_TICKS
      ) {
        enter(op, 'done', tick);
        return [];
      }
      return walkTo(world, op.members, home, 'moveUnit', false, HOLD_GATHER_RADIUS_NODES);
    }
    case 'done':
    case 'failed':
      return [];
  }
}

/** Whether half the band or more stands inside the area. */
function arrived(world: World, op: HoldOperation): boolean {
  const area = areaOf(op);
  let inside = 0;
  for (const e of op.members) {
    const at = nodeOfEntity(world, e);
    if (at !== null && insideArea(area, at)) inside++;
  }
  return 2 * inside >= op.members.length;
}

/**
 * A new plain hold when the seat's posture allows one and no raid on its settlement is going on, its military
 * deadline, any lobby peace and the level's first wave are past, the map rewards it for holding an area it can
 * walk to, and no friend holds that area already: from the spare men ({@link spareMen}), the plan's share and
 * more until the band reaches {@link PLAIN_HOLD_EDGE} of the defence believed there.
 */
export function openPlainHold(env: OperationEnv, free: readonly Entity[], id: number) {
  const { world, ctx, terrain, seat, home, orders } = env;
  const tuning = orders.hold;
  if (
    tuning === null ||
    orders.posture === 'defend' ||
    !moduleBeatDue(ctx.tick, seat, HOLD_LOOK_EVERY_DECISIONS)
  )
    return null;
  const from = Math.max(
    militaryDeadlineTick(world, ctx, seat),
    seatPeaceEndTick(world, seat),
    computerProfileOf(world, seat).army.firstWaveFromTick,
  );
  if (ctx.tick < from) return null;
  const area = holdAreaOf(world, ctx, seat);
  if (area === null) return null;
  const spare = spareMen(env, free);
  if (spare.length < PLAIN_HOLD_MIN_MEN) return null;
  const post = postOf(terrain, area, terrain.componentOf(home));
  if (post === null || friendHoldsArea(world, ctx, seat, area)) return null;
  const defence = sightedAreaDefence(world, ctx, seat, area);
  const wanted = sharedMen(spare.length, tuning);
  const members = draft(env, spare, 0, defence, wanted, PLAIN_HOLD_EDGE).sort((a, b) => a - b);
  if (members.length < PLAIN_HOLD_MIN_MEN || !reaches(bandPoints(env, members), defence, PLAIN_HOLD_EDGE))
    return null;
  const op: HoldOperation = {
    id,
    kind: 'hold',
    state: 'forming',
    since: ctx.tick,
    members,
    target: { hx: area.point.hx, hy: area.point.hy, entity: null, owner: null },
    reason: null,
    range: area.range,
    post,
    sentMen: members.length,
  };
  return {
    op,
    commands: [
      ...attackStances(world, members),
      ...walkTo(world, members, homeOf(env), 'attackMoveUnit', false, HOLD_GATHER_RADIUS_NODES),
    ],
  };
}

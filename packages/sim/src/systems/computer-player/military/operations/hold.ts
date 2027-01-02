import {
  Engagement,
  type HoldOperation,
  type OperationEndReason,
  operationMembersOf,
  PlayerOrder,
  Stance,
  seatPeaceEndTick,
} from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import { TICKS_PER_SECOND } from '../../../../core/loop.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import type { NodeId } from '../../../../nav/terrain/index.js';
import { moduleBeatDue } from '../../../ai-shared/cadence.js';
import { holdAreaOf } from '../../../ai-shared/hold-ground.js';
import type { IntentArea } from '../../../ai-shared/map-intent/index.js';
import { joinsBand, onErrand } from '../../../ai-shared/military/errand.js';
import { isLiveFighter } from '../../../ai-shared/military/points.js';
import { seatPlaysForGround } from '../../../ai-shared/military/settlement-defence.js';
import { stanceOrder } from '../../../ai-shared/military/stance.js';
import { anchorNodeOf } from '../../../ai-shared/node-geometry.js';
import { towerPostFor } from '../../../conflict/tower-post.js';
import { ownedFightersOf } from '../../../movement/collision/owned-fighters.js';
import { isTravelling } from '../../../movement/nav-state.js';
import { MILITARY_MODE } from '../../../readviews/index.js';
import { entityNode } from '../../../spatial/nodes.js';
import { playerSeesNode } from '../../../vision/gates.js';
import { computerProfileOf, type Share, shareOf, shareTimes } from '../../difficulty.js';
import { minutesToTicks } from '../../game-phase.js';
import { seatNationLean } from '../../strategy/nation-lean.js';
import { militaryDeadlineTick } from '../deadline.js';
import { nodeOf } from '../march/geometry.js';
import { asGroupOrder, orderable, ringOrders } from '../march/orders.js';
import {
  enemyHouseNodes,
  enemyTownNodes,
  GATHER_TOWN_CLEARANCE_HEX,
  gatheringPoint,
} from '../march/route.js';
import { rallyAt } from '../muster.js';
import { bandPoints, gatheredAt, homeOf, walkTo } from './band.js';
import {
  believedAreaDefence,
  friendPointsIn,
  HOLD_WATCH_MARGIN_POINTS,
  insideArea,
  postOf,
  strongestSideSeen,
  unseenGuardian,
} from './hold-area.js';
import {
  areaOf,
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
import { fortCrew, fortMen, fortPoints, fortTower } from './hold-fort.js';
import { holdRaceOf } from './hold-race.js';
import { enter, type OperationEnv, type OperationHandler } from './lifecycle.js';
import { endPassiveStance } from './raid-band.js';
import { visibleEnemyFighters } from './raid-target.js';

// The hold: on a map won by standing in an area a band sets out for it once the seat's military deadline has passed,
// camps short of it until it is strong enough for the men who guard it, goes in together, keeps its men inside,
// fortifies the ground, is topped up from home in bodies of men, and comes home when clearly outmatched, to go
// again once it is strong enough.
// Owner rulings: such a map is about taking the middle and keeping it, not about razing a rival; nobody may
// stand there for free; a rival close to winning is worth the whole army. Every figure below is authored.

/** The fewest men a hold sets out with, and the fewest while it knows nothing of the men who guard the area,
 *  or of the rival who was paid for it: such a band is a few dozen men, and one this strong can break off
 *  from it. */
const HOLD_BODY_MEN = 8;
const HOLD_BLIND_MEN = 15;
/** The fewest men it sets out with when they outweigh what they face this many times over: a handful of
 *  holders worn down in the last fight are worth striking before they are relieved. */
const HOLD_SURE_MEN = 4;
const SURE_EDGE: Share = { num: 2, den: 1 };
/** The fewest men sent after a hold, unless fewer tip the scales: a body, never a trickle that dies man by
 *  man. */
const REINFORCE_MEN = 6;
/** How long after a hold ends before the next one may form: the men are home by then, and how strong the
 *  next one must be is weighed against the enemy as remembered. */
const HOLD_RETRY_TICKS = minutesToTicks(1);
/** How long before its peace ends the seat may set out: about the walk to the gathering point, so the band
 *  goes in as the peace ends. */
const HOLD_LEAD_TICKS = minutesToTicks(3);
/** How long a band that goes in has to reach the area from its camp before it counts as driven out. */
const HOLD_GO_IN_TICKS = 90 * TICKS_PER_SECOND;
/** How near its camp, in map points, a band counts the enemies it faces while it waits: past a soldier's sight
 *  by the band's own spread. */
const CAMP_WATCH_POINTS = 24;
/** The share of the band, in percent, that stands at the gathering point before it goes in. */
const HOLD_QUORUM_PCT = 75;
/** How near the gathering point, in map points, a man counts as there. */
const HOLD_STAGED_POINTS = 14;
/** Farther than this from the middle of the area, in map points, a band is still on its way: about where it
 *  camps. There a man this near his own door or an enemy house walks past any fight: past a house bow's
 *  reach by a decision's walk. Towns on such a map touch, and men sent out on an attack-move stopped at a
 *  neighbour's houses and died under his bows. */
const HOLD_MARCH_POINTS = GATHER_TOWN_CLEARANCE_HEX + HOLD_STAGED_POINTS;
const HOLD_TOWN_POINTS = 40;
/** The fewest men who stay inside whatever they need: below it a meal or a fetch of gear waits, since an
 *  area left empty for a moment starts the count anew. */
const HOLD_CORE_MEN = 4;
/** The men inside before the band raises a tower. */
const HOLD_FORT_MEN = 6;
/** Every how many of the seat's decisions it looks for a tower's spot: the look tries the area's ground. */
const FORT_LOOK_EVERY_DECISIONS = 6;

const PERCENT = 100;

/** How hard the seat goes for the area by how near a rival may be to winning. */
interface HoldStage {
  /** The share of the defence believed at the area a band sets out with, and is reinforced to. */
  readonly edge: Share;
  /** A band turns back once the believed defence reaches this share of its points; null for never. */
  readonly outmatched: Share | null;
  /** The men left at the barracks door. */
  readonly homeFloor: number;
  /** Whether every spare man goes, whatever part of them the seat's plan would send. */
  readonly everyone: boolean;
  /** The least part of its army, in percent, that goes in as one, and that follows a band as one. */
  readonly body: { readonly goesInPct: number; readonly followsPct: number } | null;
}

/** A stage and the share, in percent, of the rewards a win takes paid to rivals it starts from. */
interface StageFrom extends HoldStage {
  readonly fromPct: number;
}

/** The edge of a band that weighs nothing: any band has it. */
const ANY_ODDS: Share = { num: 0, den: 1 };

/** Owner ruling: the closer a rival is to winning the harder the seat goes for him, and a near win is the
 *  one thing worth the whole army, home floor included. Early a band goes in only where it clearly wins:
 *  with seven rivals striking at even odds nobody held the area for the five minutes a reward takes. The last
 *  stage that applies counts, and past them all {@link LAST_CALL}: there waiting for better odds loses the
 *  match, so the army goes in whatever stands there. */
const HOLD_STAGES: readonly [StageFrom, ...StageFrom[]] = [
  {
    fromPct: 0,
    edge: { num: 3, den: 2 },
    outmatched: { num: 3, den: 2 },
    homeFloor: HOLD_HOME_FLOOR_MEN,
    everyone: false,
    body: null,
  },
  {
    fromPct: 40,
    edge: { num: 5, den: 4 },
    outmatched: { num: 7, den: 4 },
    homeFloor: HOLD_HOME_FLOOR_MEN,
    everyone: false,
    body: null,
  },
  {
    fromPct: 60,
    edge: { num: 1, den: 1 },
    outmatched: { num: 5, den: 2 },
    homeFloor: HOLD_HOME_FLOOR_MEN,
    everyone: true,
    body: null,
  },
];

/** The stage of a rival who may win within {@link LAST_CALL_TICKS}, whatever share of the rewards that is. The
 *  seat strikes with at least half of its army at once: bands of a dozen out of armies of 40 to 130 went in one
 *  after another and never moved a strong holder (observed). */
const LAST_CALL: HoldStage = {
  edge: ANY_ODDS,
  outmatched: null,
  homeFloor: 0,
  everyone: true,
  body: { goesInPct: 50, followsPct: 20 },
};
/** {@link LAST_CALL} once the next reward may be his last: whoever is at hand goes. */
const LAST_REWARD: HoldStage = { ...LAST_CALL, body: { goesInPct: 0, followsPct: 0 } };
/** Time for two such attacks: the men gather, walk and fight, and the next body after them. */
const LAST_CALL_TICKS = minutesToTicks(20);

/** Whether a rival has been paid for the area already: whoever the map set to guard it no longer keeps
 *  people out. */
function rivalsPaid({ world, ctx, seat }: OperationEnv): boolean {
  return (holdRaceOf(world, ctx, seat)?.rivals ?? 0) > 0;
}

function stageOf(env: OperationEnv): HoldStage {
  const race = holdRaceOf(env.world, env.ctx, env.seat);
  const rivals = race?.rivals ?? 0;
  let stage: HoldStage = HOLD_STAGES[0];
  for (const next of HOLD_STAGES)
    if (race !== null && rivals * PERCENT >= race.reward.checks * next.fromPct) stage = next;
  if (race !== null && rivals > 0) {
    const left = race.reward.checks - rivals;
    if (left * race.reward.everyTicks <= LAST_CALL_TICKS) stage = left <= 1 ? LAST_REWARD : LAST_CALL;
  }
  const { strikeEdge, sits } = seatNationLean(env.world, env.ctx, env.seat).hold;
  return {
    ...stage,
    edge: rivals > 0 ? shareTimes(stage.edge, strikeEdge) : stage.edge,
    outmatched: stage.outmatched === null ? null : shareTimes(stage.outmatched, sits),
  };
}

/** Whether a rival may win within {@link LAST_CALL_TICKS} the area the seat plays for, so every man with a weapon
 *  counts, dressed or not. */
export function lastCall(env: OperationEnv): boolean {
  return env.orders.hold !== null && stageOf(env).body !== null;
}

/** `pct` percent of the seat's living fighters off its towers, and no fewer than `least`. */
function bodyOf({ world, ctx, seat }: OperationEnv, pct: number, least: number): number {
  const field = ownedFightersOf(world, ctx.content, seat).filter(
    (e) => isLiveFighter(world, e) && towerPostFor(world, ctx, e) === null,
  );
  return Math.max(least, Math.floor((field.length * pct) / PERCENT));
}

/** The free men on the door's land who may join a band ({@link joinsBand}), strongest first, then by id, less
 *  what the stage's floor, or the part of the army its level keeps at home, still wants once the seat's other
 *  soldiers at home are counted: the archers on the town's towers, the men out for gear and those answering a raid guard
 *  it as well. No level keeps a part back at a stage that sends `everyone`, and one that strikes as one `body`
 *  calls the men out for gear along. */
function spareMen(
  env: OperationEnv,
  free: readonly Entity[],
  { homeFloor, everyone, body }: Pick<HoldStage, 'homeFloor' | 'everyone' | 'body'>,
): Entity[] {
  const { world, ctx, terrain, seat } = env;
  const land = terrain.componentOf(env.home);
  const ready = free.filter(
    (e) => joinsBand(world, e, body !== null) && terrain.componentOf(entityNode(world, terrain, e)) === land,
  );
  const army = ownedFightersOf(world, ctx.content, seat).filter((e) => isLiveFighter(world, e)).length;
  const staying = army - operationMembersOf(world, seat).size - fortMen(env).length - ready.length;
  const { strikeShare } = computerProfileOf(world, seat).army;
  const kept = everyone ? homeFloor : Math.max(homeFloor, army - shareOf(army, strikeShare));
  return strongestFirst(env, ready).slice(0, Math.max(0, ready.length - Math.max(0, kept - staying)));
}

/** Turn the band home for `reason`. */
function withdraw(env: OperationEnv, op: HoldOperation, reason: OperationEndReason): PlayerCommand[] {
  enter(op, 'withdrawing', env.ctx.tick, reason);
  return [
    ...op.members.flatMap((e) => stanceOrder(env.world, e, MILITARY_MODE.IGNORE)),
    ...walkTo(env.world, op.members, homeOf(env), 'moveUnit', true, HOLD_GATHER_RADIUS_NODES),
  ];
}

/** What a decision finds about a band: why it must turn back, if it must, and whether it is strong enough for the
 *  area with its towers' men and the friends standing there. */
interface BandJudgement {
  readonly reason: OperationEndReason | null;
  readonly strongEnough: boolean;
  /** The points it believes defend the area. */
  readonly defence: number;
}

/**
 * Reinforce, then judge. The men sent after the band go as a body, {@link REINFORCE_MEN} or as few as tip the
 * scales: as many as the band wants to outweigh the defence believed at the area by its stage's edge, and all
 * the spare men once it does, so nobody idles at home on a map won out there. It turns back when its
 * posture no longer holds, the area is no longer its objective, or the enemy it faces reaches its stage's
 * `outmatched` of it: the defence of the area for a band in it, the enemies about it for one that waits short
 * of it.
 */
function reinforceAndJudge(env: OperationEnv, op: HoldOperation, free: Entity[]): BandJudgement {
  const ends = (reason: OperationEndReason): BandJudgement => ({
    reason,
    strongEnough: false,
    defence: 0,
  });
  if (env.orders.hold === null) return ends('postureChanged');
  const area = holdAreaOf(env.world, env.ctx, env.seat);
  if (area === null || area.point.hx !== op.target.hx || area.point.hy !== op.target.hy)
    return ends('targetLost');
  const stage = stageOf(env);
  const { edge, outmatched, body } = stage;
  const defence = believedAreaDefence(env.world, env.ctx, env.seat, area, rivalsPaid(env));
  let points =
    bandPoints(env, op.members) + fortPoints(env) + friendPointsIn(env.world, env.ctx, env.seat, area);
  const spare = spareMen(env, free, stage);
  const wanting = !reaches(points, defence, edge);
  const tips = wanting && reaches(points + bandPoints(env, spare), defence, edge);
  const least = body === null ? REINFORCE_MEN : bodyOf(env, body.followsPct, REINFORCE_MEN);
  if (spare.length > 0 && (tips || spare.length >= least)) {
    const added = wanting ? draft(env, spare, points, defence, REINFORCE_MEN, edge) : spare;
    reinforceBand(op, free, added);
    points += bandPoints(env, added);
  }
  const faced = op.state === 'acting' ? defence : enemiesAbout(env, op.post);
  const beaten = outmatched !== null && faced > 0 && reaches(faced, points, outmatched);
  return {
    reason: beaten ? 'outmatched' : null,
    strongEnough:
      reaches(points, defence, edge) &&
      (body === null || op.members.length >= bodyOf(env, body.goesInPct, HOLD_BODY_MEN)),
    defence,
  };
}

/** The points of the strongest side the seat sees within {@link CAMP_WATCH_POINTS} of a band waiting at
 *  `post`. */
function enemiesAbout({ world, ctx, seat }: OperationEnv, post: HalfCellNode): number {
  return strongestSideSeen(world, ctx, seat, { point: post, range: CAMP_WATCH_POINTS });
}

function step(env: OperationEnv, op: HoldOperation, free: Entity[]): readonly PlayerCommand[] {
  const { world, ctx, terrain } = env;
  const tick = ctx.tick;
  if (op.members.length === 0) {
    enter(op, 'failed', tick, 'wiped');
    return [];
  }
  const home = homeOf(env);
  switch (op.state) {
    case 'forming': {
      if (env.orders.hold === null) return withdraw(env, op, 'postureChanged');
      const camping = camp(env, op);
      if (camping !== null) return camping;
      enter(op, 'acting', tick);
      return goIn(env, op, op.members);
    }
    case 'moving': {
      const judged = reinforceAndJudge(env, op, free);
      if (judged.reason !== null) return withdraw(env, op, judged.reason);
      // Too few left to take anything, while the band keeps the next one from forming.
      if (op.members.length < HOLD_SURE_MEN) return withdraw(env, op, 'losses');
      const peace = tick < seatPeaceEndTick(world, env.seat);
      const waited = tick - op.since >= HOLD_MARCH_TIMEOUT_TICKS;
      if (!peace && (waited || staged(world, op)) && (judged.strongEnough || (waited && lastCall(env)))) {
        const post = postOf(terrain, areaOf(op), terrain.componentOf(env.home));
        if (post === null) return withdraw(env, op, 'targetLost');
        op.post = post;
        enter(op, 'acting', tick);
        return goIn(env, op, op.members);
      }
      const stage = terrain.nodeAtClamped(op.post.hx, op.post.hy);
      return march(env, op, stage);
    }
    case 'acting': {
      const judged = reinforceAndJudge(env, op, free);
      if (judged.reason !== null) return withdraw(env, op, judged.reason);
      const camping = judged.defence > 0 && drivenOut(env, op) ? camp(env, op) : null;
      return camping ?? standGround(env, op);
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

/** Send the band to wait short of the area, or null when the seat's home lies that near it. */
function camp(env: OperationEnv, op: HoldOperation): PlayerCommand[] | null {
  const { world, ctx, terrain, seat, home } = env;
  const post = postOf(terrain, areaOf(op), terrain.componentOf(home));
  if (post === null) return null;
  // The guard of the area counts as a town to keep clear of, so a band may wait there for more men.
  const clear = [...enemyTownNodes(world, ctx, seat, post), { hx: op.target.hx, hy: op.target.hy }];
  const goal = terrain.nodeAtClamped(post.hx, post.hy);
  const stage = gatheringPoint(world, ctx, terrain, home, goal, clear, null);
  if (stage === null) return null;
  op.post = stage;
  enter(op, 'moving', ctx.tick);
  return march(env, op, terrain.nodeAtClamped(stage.hx, stage.hy));
}

/** One decision's walk of the whole band to the camp at `stage`. */
function march(env: OperationEnv, op: HoldOperation, stage: NodeId): PlayerCommand[] {
  const { town, open } = byTown(env, op, op.members);
  return [...asGroupOrder(ringOrders(env.world, env.terrain, open, stage)), ...pastTheTown(env, town, stage)];
}

/** `men` parted into those on their way through a town, their own or an enemy's ({@link HOLD_TOWN_POINTS}),
 *  and the rest. Costs the men times the enemy houses believed to stand. */
function byTown(env: OperationEnv, op: HoldOperation, men: readonly Entity[]) {
  const { world, ctx, seat } = env;
  const home = homeOf(env);
  const town: Entity[] = [];
  const open: Entity[] = [];
  let houses: readonly HalfCellNode[] | undefined;
  for (const e of men) {
    const at = anchorNodeOf(world, e);
    let near = at !== null && hexDistance(at, op.target) > HOLD_MARCH_POINTS;
    if (near && at !== null && hexDistance(at, home) > HOLD_TOWN_POINTS) {
      houses ??= enemyHouseNodes(world, ctx, seat);
      near = houses.some((house) => hexDistance(house, at) <= HOLD_TOWN_POINTS);
    }
    (near ? town : open).push(e);
  }
  return { town, open };
}

/** Walk `men` toward `to` past any fight: a plain walk in the IGNORE stance, left alone once given. */
function pastTheTown({ world, terrain }: OperationEnv, men: readonly Entity[], to: NodeId): PlayerCommand[] {
  const { x, y } = terrain.coordsOf(to);
  return men.flatMap((e): PlayerCommand[] =>
    orderable(world, e)
      ? [...stanceOrder(world, e, MILITARY_MODE.IGNORE), { kind: 'moveUnit', entity: e, x, y }]
      : [],
  );
}

/** Whether next to nobody of the band that went in is left there: the men on their way gather again before
 *  they go in, rather than walk into the enemy one by one. */
function drivenOut(env: OperationEnv, op: HoldOperation): boolean {
  if (env.ctx.tick - op.since < HOLD_GO_IN_TICKS) return false;
  const near = op.range + HOLD_WATCH_MARGIN_POINTS;
  let there = 0;
  for (const e of op.members) {
    const at = anchorNodeOf(env.world, e);
    if (at !== null && hexDistance(at, op.target) <= near) there++;
  }
  return there < HOLD_CORE_MEN && 2 * there < op.members.length;
}

/** Whether {@link HOLD_QUORUM_PCT} of the band stands at its gathering point. */
function staged(world: World, op: HoldOperation): boolean {
  let there = 0;
  for (const e of op.members) {
    const at = anchorNodeOf(world, e);
    if (at !== null && hexDistance(at, op.post) <= HOLD_STAGED_POINTS) there++;
  }
  return there * PERCENT >= op.members.length * HOLD_QUORUM_PCT;
}

/** One group attack-move of `men` onto free standing places in the area, the nearest to its post first; a man
 *  the area has no free place for walks to the post itself, as one still passing a town does. */
function goIn(env: OperationEnv, op: HoldOperation, men: readonly Entity[]): PlayerCommand[] {
  const { world, ctx, terrain } = env;
  const area = areaOf(op);
  const post = terrain.nodeAtClamped(op.post.hx, op.post.hy);
  const { town, open } = byTown(env, op, men);
  const outside = open.filter((e) => !headsInside(env, area, e));
  if (outside.length === 0) return pastTheTown(env, town, post);
  const places = rallyAt(world, ctx, terrain, post, op.members).free.filter((n) =>
    insideArea(area, nodeOf(terrain, n)),
  );
  const orders = outside.map((entity, i): PlayerCommand => {
    const { x, y } = terrain.coordsOf(places[i] ?? post);
    return { kind: 'attackMoveUnit', entity, x, y };
  });
  return [
    ...outside.flatMap((e) => stanceOrder(world, e, MILITARY_MODE.ATTACK)),
    ...asGroupOrder(orders),
    ...pastTheTown(env, town, post),
  ];
}

/**
 * One decision of a band that keeps its area: a man inside guards the place he stands on, so he fights what
 * comes and walks back to it, and one outside walks in. A man fighting, on his way in, or gone for a meal or
 * gear is left to it while {@link HOLD_CORE_MEN} others stand inside. While it sees no enemy near, the band
 * raises a tower and mans its towers there.
 */
function standGround(env: OperationEnv, op: HoldOperation): PlayerCommand[] {
  const { world, ctx, seat } = env;
  const area = areaOf(op);
  const staying: Entity[] = [];
  const errands: Entity[] = [];
  const outside: Entity[] = [];
  const guards: PlayerCommand[] = [];
  for (const e of op.members) {
    const at = anchorNodeOf(world, e);
    if (at === null) continue;
    const inside = insideArea(area, at);
    const fights = world.has(e, Engagement);
    if (!fights && onErrand(world, e)) {
      errands.push(e);
      continue;
    }
    if (inside) {
      staying.push(e);
      if (!fights && !isTravelling(world, e)) guards.push(...stanceOrder(world, e, MILITARY_MODE.DEFEND));
    } else if (!fights) outside.push(e);
  }
  if (staying.length < HOLD_CORE_MEN) outside.push(...errands);
  const commands = [...guards, ...goIn(env, op, outside)];
  if (staying.length < HOLD_FORT_MEN || seesEnemyAt(env, area)) return commands;
  if (moduleBeatDue(ctx.tick, seat, FORT_LOOK_EVERY_DECISIONS)) {
    const tower = fortTower(env, area, op.post);
    if (tower !== null) commands.push(tower);
  }
  // The core stays on the ground: a tower's men may stand outside the area the script measures.
  const crew = fortCrew(env, staying.slice(HOLD_CORE_MEN));
  if (crew.claimed.size === 0) return commands;
  op.members = op.members.filter((e) => !crew.claimed.has(e));
  const posted = (c: PlayerCommand): boolean => 'entity' in c && crew.claimed.has(c.entity as Entity);
  return [...commands.filter((c) => !posted(c)), ...crew.commands];
}

/** Whether `e` walks to a place in `area` already, on the hold's order or back to the place he guards. */
function headsInside({ world, terrain }: OperationEnv, area: IntentArea, e: Entity): boolean {
  const attackMove = world.tryGet(e, PlayerOrder)?.attackMove;
  if (attackMove !== undefined) return insideArea(area, nodeOf(terrain, attackMove.goal));
  const stance = world.tryGet(e, Stance);
  return isTravelling(world, e) && stance?.mode === MILITARY_MODE.DEFEND;
}

/** Whether the seat sees the middle of `area` now, so nobody it believes there is nobody there. */
function seesArea({ ctx, seat }: OperationEnv, area: IntentArea): boolean {
  return playerSeesNode(ctx.fog, seat, area.point.hx, area.point.hy);
}

/** Whether the seat sees an enemy fighter within {@link HOLD_WATCH_MARGIN_POINTS} of `area`. */
function seesEnemyAt({ world, ctx, seat }: OperationEnv, area: IntentArea): boolean {
  const reach = area.range + HOLD_WATCH_MARGIN_POINTS;
  return visibleEnemyFighters(world, ctx, seat).some((f) => hexDistance(f.at, area.point) <= reach);
}

/**
 * A new hold when the seat's posture allows one, its military deadline and any lobby peace are past by its
 * level's `groundDelayTicks`, or within {@link HOLD_LEAD_TICKS} of that,
 * and the map rewards it for holding an area it can walk to: from the spare
 * men ({@link spareMen}), the plan's share and more until the band reaches its stage's edge over the defence
 * believed there, looked for on every {@link HOLD_LOOK_EVERY_DECISIONS}th decision. A band short of the edge
 * goes too where its nation camps early, to wait before the area until the men who follow make it up. None
 * with fewer than {@link HOLD_BODY_MEN}, {@link HOLD_SURE_MEN} that far outweigh the defence, or up to
 * {@link HOLD_BLIND_MEN} against an unknown guard, as its level minds him, nor at the {@link LAST_CALL} with
 * less than its body of the army. A friend who holds the area is joined there: his reward wins for both, and so
 * does the seat's own.
 */
function open(env: OperationEnv, free: readonly Entity[], id: number) {
  const { world, ctx, terrain, seat, home, orders } = env;
  const tuning = orders.hold;
  if (tuning === null || !moduleBeatDue(ctx.tick, seat, HOLD_LOOK_EVERY_DECISIONS)) return null;
  const ready = Math.max(militaryDeadlineTick(world, ctx, seat), seatPeaceEndTick(world, seat));
  const { army, watch } = computerProfileOf(world, seat);
  if (ctx.tick < ready + army.groundDelayTicks - HOLD_LEAD_TICKS) return null;
  const area = holdAreaOf(world, ctx, seat);
  if (area === null) return null;
  const stage = stageOf(env);
  const { edge, everyone, body } = stage;
  const spare = spareMen(env, free, stage);
  if (spare.length < HOLD_SURE_MEN) return null;
  const paid = rivalsPaid(env);
  const defence = believedAreaDefence(world, ctx, seat, area, paid);
  const blind = defence === 0 && !seesArea(env, area) && (paid || unseenGuardian(world, ctx, seat, area));
  const sure = reaches(bandPoints(env, spare), defence, SURE_EDGE);
  // Against a guard it knows nothing of, a level that makes light of men it did not see goes with fewer.
  const blindMen = HOLD_BODY_MEN + shareOf(HOLD_BLIND_MEN - HOLD_BODY_MEN, watch.unseenShare);
  const least =
    body !== null
      ? bodyOf(env, body.goesInPct, HOLD_BODY_MEN)
      : blind
        ? blindMen
        : sure
          ? HOLD_SURE_MEN
          : HOLD_BODY_MEN;
  if (spare.length < least) return null;
  const post = postOf(terrain, area, terrain.componentOf(home));
  if (post === null) return null;
  const wanted = everyone ? spare.length : Math.max(least, sharedMen(spare.length, tuning));
  const friends = friendPointsIn(world, ctx, seat, area);
  const members = draft(env, spare, friends, defence, wanted, edge).sort((a, b) => a - b);
  const strong = reaches(bandPoints(env, members) + friends, defence, edge);
  const camps = seatPlaysForGround(world, seat) && seatNationLean(world, ctx, seat).hold.campsEarly;
  if (!strong && !camps) return null;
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
  };
  return { op, commands: [] };
}

export const holdHandler: OperationHandler<HoldOperation> = {
  phase: 'beforeCampaign',
  cooldownTicks: () => HOLD_RETRY_TICKS,
  // A band walks past a town in the raid's passive stance.
  release: endPassiveStance,
  step,
  open,
};

import {
  AttackOrder,
  aiControlEntity,
  Building,
  ComputerOperations,
  ComputerStrategy,
  DefenceMode,
  diplomacyStance,
  Engagement,
  type OperationEndReason,
  Owner,
  type RaidOperation,
  Stance,
  WaveMarch,
} from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import { TICKS_PER_SECOND } from '../../../../core/loop.js';
import { Rng } from '../../../../core/rng.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance, nodeManhattan } from '../../../../nav/halfcell.js';
import { moduleBeatDue } from '../../../ai-shared/cadence.js';
import { threatWatchNodes } from '../../../ai-shared/military/defence/threat.js';
import { wallDistanceWithin } from '../../../ai-shared/military/defence/walls.js';
import { stanceOrder } from '../../../ai-shared/military/stance.js';
import { anchorNodeOf } from '../../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../../context.js';
import { isTravelling } from '../../../movement/nav-state.js';
import { houseNationOf, shelterCapacityOf } from '../../../readviews/index.js';
import { playerSeesNode } from '../../../vision/gates.js';
import { seatBarracksOf } from '../../base.js';
import { computerProfileOf } from '../../difficulty.js';
import { believedBuildings } from '../../knowledge/intel/index.js';
import type { RaidCadence } from '../../strategy/military.js';
import { seatNationLean } from '../../strategy/nation-lean.js';
import { GATHER_TOWN_CLEARANCE_HEX } from '../march/route.js';
import { lightlyRaided } from '../raid-hold.js';
import { gatheredAt, homeOf, isAlive, readyAtHome } from './band.js';
import { enter, NEVER_READY, type OperationEnv, type OperationHandler } from './lifecycle.js';
import { openPlainRaid, stepPlainRaid } from './plain-raid.js';
import {
  bandPoints,
  chooseRaiders,
  fitToRaid,
  homeStance,
  hurtOnRaid,
  leadNode,
  RAID_BAND_MEN,
  RAID_FORM_TIMEOUT_TICKS,
  RAID_GATHER_RADIUS_NODES,
  RAID_HOME_STANCE,
  RAID_KILLS_ENOUGH,
  RAID_LOOK_EVERY_DECISIONS,
  RAID_MIN_MEN,
  RAID_STANCE,
  raidsFromTick,
  walkBand,
} from './raid-band.js';
import { underFire } from './raid-houses.js';
import { covered, type FlankSide, raidRoute } from './raid-route.js';
import {
  fairGround,
  nodeOfEntity,
  type Prey,
  pickRaidTarget,
  preyNear,
  type RaidBand,
  type RaidHunt,
  type RaidSight,
  raidCovers,
  raidSight,
} from './raid-target.js';

// The hard seat's raid (owner ruling), the lower levels' being `plain-raid.ts`: it puts an enemy town under
// pressure, and a kill is a bonus. A small band of quick men swings out to the side of the base clear of its
// bows, shows itself where the alarm stops the most people or falls on one worker or lone soldier together, and
// runs before the answer reaches it, towards the seat's own men. A band that is still whole comes back at the
// town from elsewhere. Every figure below is authored.

const SECONDS_PER_MINUTE = 60;

/** The fewest that stay out once the hurt went home. */
const RAID_STAY_MEN = 2;
/** The part of the free men at home a raid may take: the main attack is not to wait for its men. */
const RAID_ARMY_SHARE = { num: 1, den: 3 } as const;
/** How near its spot a band that shows itself to a town stands: a step nearer the houses shoot it, a step
 *  farther they take nobody in. */
const RAID_SHOW_RADIUS_NODES = 2;
/** How many of the seat's decisions it shows itself at one spot, a minute: a town that has not come out by
 *  then may not have rung at all, which the band stands too far off to see. */
const RAID_SHOW_DECISIONS = 12;
/** How near a waypoint counts as there, read ahead of the band's stop so it walks on without one, and the
 *  share of the band that has to be. */
const RAID_PASS_RADIUS_NODES = 16;
const RAID_PASS_SHARE = { num: 2, den: 3 } as const;
/** The most a raid walks one leg out, stays out on the enemy's ground (time for two or three visits to a town
 *  that comes out at it each time), or walks home. */
const RAID_LEG_TIMEOUT_TICKS = 45 * TICKS_PER_SECOND;
const RAID_OUT_TIMEOUT_TICKS = 6 * SECONDS_PER_MINUTE * TICKS_PER_SECOND;
const RAID_WITHDRAW_TIMEOUT_TICKS = 4 * SECONDS_PER_MINUTE * TICKS_PER_SECOND;
/** How far around itself, in map points, a raid looks for someone to strike, how near one on his feet has to
 *  be to be caught (he walks as fast as the band), and how near one it struck at is finished off before it
 *  runs. */
const RAID_STRIKE_RADIUS_HEX = 30;
const RAID_CATCH_RADIUS_HEX = 16;
const RAID_FINISH_RADIUS_HEX = 12;
/** How far off, in map points, a raid sees the enemy's answer coming, and the share of the band's own points it
 *  runs from: past a long bow's reach and what he walks until the band looks again. */
const RAID_ANSWER_RADIUS_HEX = 44;
const RAID_ANSWER_SHARE = { num: 1, den: 2 } as const;
/** How near an answer that strong is on the band's heels: it would follow from sting to sting, so the band
 *  runs for home, until none is within the wider radius. */
const RAID_HEEL_RADIUS_HEX = 22;
const RAID_SHAKEN_RADIUS_HEX = 70;
/** The farthest a raid already out goes on to its next victim, a minute's walk: past that it goes home. */
const RAID_NEXT_NODES = 150;
/** How near home a raid that comes back lets its men go. */
const RAID_HOME_RADIUS_NODES = 30;
/** How long a raid that is due waits for the seat's wave to march, so the enemy has to look two ways, and
 *  the fewest men of a marching wave that may spare a band. */
const RAID_WAVE_PATIENCE_TICKS = 150 * TICKS_PER_SECOND;
const RAID_WAVE_MIN_MEN = 20;
const PERCENT = 100;

function targetNode(op: RaidOperation): HalfCellNode {
  return { hx: op.target.hx, hy: op.target.hy };
}

/** Where the band's current leg ends: the next waypoint, else the target, or home on the way back. */
function legEnd(env: OperationEnv, op: RaidOperation): HalfCellNode {
  return op.waypoints[op.leg] ?? (op.state === 'withdrawing' ? homeOf(env) : targetNode(op));
}

/** Whether {@link RAID_PASS_SHARE} of the band stands about `at`: one man held up does not hold the rest. */
function arrived(world: World, members: readonly Entity[], at: HalfCellNode): boolean {
  let there = 0;
  for (const e of members) {
    const node = nodeOfEntity(world, e);
    if (node !== null && nodeManhattan(node, at) <= RAID_PASS_RADIUS_NODES) there++;
  }
  return there * RAID_PASS_SHARE.den >= members.length * RAID_PASS_SHARE.num;
}

/** Whether nobody of the band walks: short of where it was sent, a house or a wall it did not know of bars
 *  the way and the walk was given up. */
function standsStill({ world }: OperationEnv, op: RaidOperation): boolean {
  return !op.members.some((e) => isTravelling(world, e));
}

/** One decision along the way: past every waypoint the band has reached, walked at too long or cannot get to,
 *  to the next. */
function walkOn(env: OperationEnv, op: RaidOperation): PlayerCommand[] {
  const { world, ctx } = env;
  let turned = false;
  while (op.leg < op.waypoints.length) {
    const late = op.state === 'moving' && ctx.tick - op.since >= RAID_LEG_TIMEOUT_TICKS;
    const barred = !turned && standsStill(env, op);
    if (!late && !barred && !arrived(world, op.members, legEnd(env, op))) break;
    op.leg++;
    if (op.state === 'moving') enter(op, 'moving', ctx.tick);
    turned = true;
  }
  return walkBand(env, op.members, legEnd(env, op), turned);
}

/** Turn the band home for `reason`, by a way of its own clear of the enemy's bows and of the men it sees. */
function withdraw(env: OperationEnv, op: RaidOperation, reason: OperationEndReason): PlayerCommand[] {
  enter(op, 'withdrawing', env.ctx.tick, reason);
  const lead = leadNode(env.world, op.members);
  op.waypoints = lead === null ? [] : wayHome(env, lead, op.members);
  op.leg = 0;
  return walkBand(env, op.members, legEnd(env, op), true);
}

function wayHome(
  env: OperationEnv,
  from: HalfCellNode,
  men: readonly Entity[],
  sight = raidSight(env.world, env.ctx, env.seat),
): HalfCellNode[] {
  return raidRoute(env.terrain, from, homeOf(env), raidCovers(sight, bandPoints(env, men)))?.waypoints ?? [];
}

/** Why the band goes home whatever it finds, or null: its seat calls its raids home, a man of it fell, it
 *  struck enough down, or it has been out long enough. */
function recallReason({ ctx, orders }: OperationEnv, op: RaidOperation): OperationEndReason | null {
  if (orders.raidsRecalled) return 'postureChanged';
  if (op.members.length < op.startMen) return 'losses';
  if (op.killed >= RAID_KILLS_ENOUGH) return 'enoughStruck';
  if (op.state === 'acting' && ctx.tick - op.since >= RAID_OUT_TIMEOUT_TICKS) return 'timedOut';
  return null;
}

/** What drives the band off where it stands, or null: enemy fighters near it who outweigh it
 *  ({@link outweighed}), or an alarmed enemy house it sees with the band in its reach. */
function answerTo(env: OperationEnv, sight: RaidSight, band: RaidBand): OperationEndReason | null {
  if (outweighed(sight, band, RAID_ANSWER_RADIUS_HEX)) return 'outmatched';
  return alarmedHouseNear(env, band.at) ? 'defenceMode' : null;
}

/** Whether the enemy fighters it sees within `radius` map points of the band come to more than
 *  {@link RAID_ANSWER_SHARE} of its own points. */
function outweighed(sight: RaidSight, band: RaidBand, radius: number): boolean {
  return pointsAbout(sight, band.at, radius) * RAID_ANSWER_SHARE.den > band.points * RAID_ANSWER_SHARE.num;
}

/** The points of the enemy fighters it sees within `radius` map points of `at`: round it, so that men who come
 *  at the band aslant are seen as far off as those who come down a row. */
function pointsAbout({ fighters }: RaidSight, at: HalfCellNode, radius: number): number {
  let points = 0;
  for (const f of fighters) if (hexDistance(f.at, at) <= radius) points += f.points;
  return points;
}

/** Whether `seat` sees an enemy building in defence mode with `centre` in the reach of its bows, reckoned from
 *  the walls: a band that shows itself stands a step out of it on purpose. Costs the buildings in defence
 *  mode. */
function alarmedHouseNear({ world, ctx, terrain, seat }: OperationEnv, centre: HalfCellNode): boolean {
  for (const e of world.query(DefenceMode, Owner)) {
    const other = world.get(e, Owner).player;
    if (other === seat || diplomacyStance(world, seat, other) !== 'enemy') continue;
    const node = anchorNodeOf(world, e);
    if (node === null || !playerSeesNode(ctx.fog, seat, node.hx, node.hy)) continue;
    const bow = threatWatchNodes(ctx, houseNationOf(ctx.content, world.get(e, Building)));
    if (wallDistanceWithin(world, ctx, terrain, e, bow, centre.hx, centre.hy) !== null) return true;
  }
  return false;
}

/** Whether `at` lies past the ground an enemy town's men follow a raider to, as far as the seat knows their
 *  houses: nearer, those the band no longer sees are still after it. */
function clearOfTowns({ world, ctx, seat }: OperationEnv, at: HalfCellNode): boolean {
  const { seen, remembered } = believedBuildings(world, ctx, seat);
  const near = (house: HalfCellNode | null) =>
    house !== null && hexDistance(house, at) <= GATHER_TOWN_CLEARANCE_HEX;
  return !remembered.some(near) && !seen.some((e) => near(anchorNodeOf(world, e)));
}

/** The victim the band is after, while he lives in the open within {@link RAID_FINISH_RADIUS_HEX} of it and
 *  runs under no bow, or null. */
function heldVictim(env: OperationEnv, op: RaidOperation, sight: RaidSight, band: RaidBand): Prey | null {
  const { entity } = op.target;
  if (entity === null || !op.struck.includes(entity) || !isAlive(env.world, entity)) return null;
  const near = preyNear(env.world, env.ctx, env.terrain, env.seat, band.at, RAID_FINISH_RADIUS_HEX, sight);
  return near.find((prey) => prey.entity === entity && !underFire(sight.shooters, prey.at)) ?? null;
}

/** Whom the whole band falls on next: the one it is after while he stands at his work, else the nearest
 *  person about it on {@link fairGround} who does or is near enough to be caught, one it has not struck at
 *  before first. */
function victimOf(env: OperationEnv, op: RaidOperation, sight: RaidSight, band: RaidBand): Prey | null {
  const near = preyNear(env.world, env.ctx, env.terrain, env.seat, band.at, RAID_STRIKE_RADIUS_HEX, sight);
  const stands = (prey: Prey) => !isTravelling(env.world, prey.entity);
  const fair = near.filter(
    (prey) =>
      (stands(prey) || hexDistance(prey.at, band.at) <= RAID_CATCH_RADIUS_HEX) &&
      fairGround(sight, prey.at, band.points),
  );
  const same = fair.find((prey) => prey.entity === op.target.entity && stands(prey));
  const fresh = fair.filter((prey) => !op.struck.includes(prey.entity));
  return same ?? fresh.find(stands) ?? fresh[0] ?? fair[0] ?? null;
}

/** The strike: every man of the band on `victim`, nobody and nothing else. */
function strike(env: OperationEnv, op: RaidOperation, victim: Prey): PlayerCommand[] {
  const { world, ctx } = env;
  if (op.state !== 'acting') enter(op, 'acting', ctx.tick);
  op.target = { hx: victim.at.hx, hy: victim.at.hy, entity: victim.entity, owner: victim.owner };
  op.waypoints = [];
  op.leg = 0;
  if (!op.struck.includes(victim.entity)) op.struck = [...op.struck, victim.entity].sort((a, b) => a - b);
  return op.members.flatMap((entity): PlayerCommand[] =>
    world.tryGet(entity, AttackOrder)?.target === victim.entity
      ? []
      : [{ kind: 'attackUnit', entity, target: victim.entity }],
  );
}

/** The next sting: a new target at most {@link RAID_NEXT_NODES} off, not about `shunned`, a show spot only
 *  where it `shows`, and the way to it, or null with none. From the first on, the raid counts as out on the
 *  enemy's ground. */
function seek(
  env: OperationEnv,
  op: RaidOperation,
  band: RaidBand,
  sight: RaidSight,
  shunned: HalfCellNode | null,
  shows = true,
): PlayerCommand[] | null {
  const { world, ctx, terrain, seat } = env;
  const hunt = { ...huntOf(env, waveOut(env) !== null), withinNodes: RAID_NEXT_NODES, shunned, shows };
  const pick = pickRaidTarget(world, ctx, terrain, seat, band, sight, hunt);
  if (pick === null) return null;
  if (op.state !== 'acting') enter(op, 'acting', ctx.tick);
  op.target = pick.target;
  op.waypoints = pick.waypoints;
  op.leg = 0;
  return walkBand(env, op.members, legEnd(env, op), true);
}

/** Run from an answer too close to slip past: the raid stays out, and strikes elsewhere once it has shaken
 *  the enemy off ({@link seek}). A place without an owner is what it runs to ({@link havenOf}). */
function run(env: OperationEnv, op: RaidOperation, band: RaidBand, sight: RaidSight): PlayerCommand[] {
  if (op.state !== 'acting') enter(op, 'acting', env.ctx.tick);
  const { at, waypoints } = havenOf(env, op, band, sight);
  const drivenOff = (runs(op) ? op.waypoints[0] : undefined) ?? band.at;
  op.target = { ...at, entity: null, owner: null };
  op.waypoints = [{ ...drivenOff }, ...waypoints];
  op.leg = 1;
  return walkBand(env, op.members, legEnd(env, op), true);
}

/** On along the run. A band that is `there` keeps to the wave it ran to as that marches, and goes home once it
 *  is no haven any more. */
function runOn(
  env: OperationEnv,
  op: RaidOperation,
  band: RaidBand,
  sight: RaidSight,
  there: boolean,
): PlayerCommand[] {
  const left =
    there && nodeManhattan(havenOf(env, op, band, sight).at, targetNode(op)) > RAID_PASS_RADIUS_NODES;
  return left ? run(env, op, band, sight) : walkOn(env, op);
}

/** Whether the band is on the run ({@link run}). */
function runs(op: RaidOperation): boolean {
  return op.target.owner === null;
}

/** Where a band runs to with the enemy after it, so that he follows it onto the seat's own men, and the way: to
 *  the seat's wave, while it is out nearer than home, clear of the enemy's bows on the whole way and stronger
 *  than what the band sees after it; else home, where the army and the towers stand. */
function havenOf(
  env: OperationEnv,
  op: RaidOperation,
  band: RaidBand,
  sight: RaidSight,
): { at: HalfCellNode; waypoints: HalfCellNode[] } {
  const home = homeOf(env);
  const men = (waveOut(env)?.men ?? []).filter((e) => isAlive(env.world, e));
  const wave = leadNode(env.world, men);
  if (wave !== null && nodeManhattan(band.at, wave) < nodeManhattan(band.at, home)) {
    const outweighs = bandPoints(env, men) > pointsAbout(sight, band.at, RAID_SHAKEN_RADIUS_HEX);
    const way =
      outweighs && !underFire(sight.shooters, wave)
        ? raidRoute(env.terrain, band.at, wave, raidCovers(sight, band.points))
        : null;
    if (way !== null && !way.underFire) return { at: wave, waypoints: way.waypoints };
  }
  return { at: home, waypoints: wayHome(env, band.at, op.members, sight) };
}

/** One decision of a band on its way out or on the enemy's ground. */
function roam(env: OperationEnv, op: RaidOperation): PlayerCommand[] {
  const { world, ctx, seat } = env;
  const recall = recallReason(env, op);
  if (recall !== null) return withdraw(env, op, recall);
  const homeward = sendHurtHome(env, op);
  const at = leadNode(world, op.members);
  if (at === null) return homeward;
  const sight = raidSight(world, ctx, seat);
  const band: RaidBand = { at, points: bandPoints(env, op.members) };
  return [...homeward, ...nextMove(env, op, band, sight)];
}

function nextMove(env: OperationEnv, op: RaidOperation, band: RaidBand, sight: RaidSight): PlayerCommand[] {
  const running = runs(op);
  const moved = followTarget(env, op);
  const lastLeg = op.leg >= op.waypoints.length;
  const there = lastLeg && arrived(env.world, op.members, targetNode(op));
  const answer = answerTo(env, sight, band);
  const close = outweighed(sight, band, RAID_HEEL_RADIUS_HEX);
  // One already struck at is finished off first, unless the answer is upon the band.
  const held = close ? null : heldVictim(env, op, sight, band);
  if (held !== null) return strike(env, op, held);
  if (answer !== null) {
    // A band on its way out slips past men it meets; one the town comes out at gets clear of them first.
    const slipsBy = op.state === 'moving' && !close && !lastLeg;
    if (running && (there || wayClear(op, sight, band))) return runOn(env, op, band, sight, there);
    return slipsBy && wayClear(op, sight, band) ? walkOn(env, op) : run(env, op, band, sight);
  }
  const victim = victimOf(env, op, sight, band);
  if (victim !== null) return strike(env, op, victim);
  if (running) {
    if (nodeManhattan(band.at, homeOf(env)) <= RAID_HOME_RADIUS_NODES) return withdraw(env, op, 'outmatched');
    // Among the men of its wave nobody is after it any more, however near a town they stand.
    const shaken = !outweighed(sight, band, RAID_SHAKEN_RADIUS_HEX) && (there || clearOfTowns(env, band.at));
    const next = shaken ? seek(env, op, band, sight, op.waypoints[0] ?? null) : null;
    return next ?? runOn(env, op, band, sight, there);
  }
  const shows = showsItself(env, op);
  if (there && shows && standsOn(env, op)) return show(env, op);
  const barred = !there && lastLeg && !moved && standsStill(env, op);
  if (!there && !barred)
    return lastLeg && moved ? walkBand(env, op.members, targetNode(op), true) : walkOn(env, op);
  const shunned = barred || shows ? targetNode(op) : null;
  // A town that did not come out at a show is struck at next, where it can be.
  const next =
    (there && shows ? seek(env, op, band, sight, shunned, false) : null) ??
    seek(env, op, band, sight, shunned);
  return next ?? withdraw(env, op, op.killed > 0 ? 'enoughStruck' : 'nothingToStrike');
}

/** Whether the band is out to set off a town's alarm: its target is a house that takes people in. */
function showsItself({ world, ctx, seat }: OperationEnv, op: RaidOperation): boolean {
  const { entity, owner } = op.target;
  if (entity === null || owner === null || isAlive(world, entity)) return false;
  const { seen, remembered } = believedBuildings(world, ctx, seat, owner);
  const type = seen.includes(entity)
    ? world.get(entity, Building).buildingType
    : remembered.find((b) => b.entity === entity)?.buildingType;
  return type !== undefined && shelterCapacityOf(ctx.content, type) > 0;
}

/** Whether a band about its show spot goes on there: while it still walks up, then for
 *  {@link RAID_SHOW_DECISIONS}, which its leg counts. */
function standsOn(env: OperationEnv, op: RaidOperation): boolean {
  const spot = targetNode(op);
  const up = op.members.some((e) => {
    const at = nodeOfEntity(env.world, e);
    return at !== null && nodeManhattan(at, spot) <= RAID_SHOW_RADIUS_NODES;
  });
  if (!up) return !standsStill(env, op);
  op.leg++;
  return op.leg - op.waypoints.length <= RAID_SHOW_DECISIONS;
}

/** The band stands at the rim of the town, until its answer comes, somebody is at hand to strike or its time is
 *  up. */
function show(env: OperationEnv, op: RaidOperation): PlayerCommand[] {
  if (op.state !== 'acting') enter(op, 'acting', env.ctx.tick);
  return walkBand(env, op.members, targetNode(op), false, RAID_SHOW_RADIUS_NODES);
}

/** The person a raid is on its way to moves on: the last leg leads to where the seat sees him now. Whether he
 *  did. */
function followTarget({ world, ctx, seat }: OperationEnv, op: RaidOperation): boolean {
  const { entity, hx, hy } = op.target;
  if (entity === null || !isAlive(world, entity)) return false;
  const at = nodeOfEntity(world, entity);
  if (at === null || !playerSeesNode(ctx.fog, seat, at.hx, at.hy)) return false;
  op.target.hx = at.hx;
  op.target.hy = at.hy;
  return at.hx !== hx || at.hy !== hy;
}

/** Whether what is left of the band's way, its target included, keeps clear of every bow and strong body of
 *  men it sees. */
function wayClear(op: RaidOperation, sight: RaidSight, band: RaidBand): boolean {
  const covers = raidCovers(sight, band.points);
  return ![...op.waypoints.slice(op.leg), targetNode(op)].some((at) => covered(covers, at));
}

/** The men hurt too badly go home on their own, round the enemy's bows, while enough whole ones are left to
 *  stay out; they no longer count as the raid's. */
function sendHurtHome(env: OperationEnv, op: RaidOperation): PlayerCommand[] {
  const { world } = env;
  const hurt = op.members.filter((e) => hurtOnRaid(world, e));
  if (hurt.length === 0 || op.members.length - hurt.length < RAID_STAY_MEN) return [];
  op.members = op.members.filter((e) => !hurt.includes(e));
  op.startMen -= hurt.length;
  return hurt.flatMap((e): PlayerCommand[] => {
    const at = nodeOfEntity(world, e);
    if (at === null) return [];
    const way = [...wayHome(env, at, [e]), homeOf(env)];
    return [
      ...stanceOrder(world, e, RAID_HOME_STANCE),
      ...way.map(
        ({ hx, hy }, i): PlayerCommand => ({ kind: 'moveUnit', entity: e, x: hx, y: hy, queued: i > 0 }),
      ),
    ];
  });
}

function step(env: OperationEnv, op: RaidOperation): readonly PlayerCommand[] {
  const { world, ctx } = env;
  const tick = ctx.tick;
  op.killed = op.struck.filter((e) => !isAlive(world, e)).length;
  if (op.members.length === 0) {
    enter(op, 'failed', tick, 'wiped');
    return [];
  }
  switch (op.state) {
    case 'forming': {
      if (!mayRaid(env)) {
        enter(op, 'done', tick, 'postureChanged');
        return homeStance(world, op.members);
      }
      const at = legEnd(env, op);
      const together = gatheredAt(world, op.members, at, RAID_GATHER_RADIUS_NODES);
      if (!together && tick - op.since < RAID_FORM_TIMEOUT_TICKS) return walkBand(env, op.members, at, false);
      op.leg = 1;
      enter(op, 'moving', tick);
      return walkBand(env, op.members, legEnd(env, op), true);
    }
    case 'moving':
    case 'acting':
      return roam(env, op);
    case 'withdrawing': {
      const lead = leadNode(world, op.members);
      const near = lead !== null && nodeManhattan(lead, homeOf(env)) <= RAID_HOME_RADIUS_NODES;
      if (near || tick - op.since >= RAID_WITHDRAW_TIMEOUT_TICKS) {
        enter(op, 'done', tick);
        return homeStance(world, op.members);
      }
      return walkOn(env, op);
    }
    case 'done':
    case 'failed':
      return [];
  }
}

/**
 * A new raid when the seat may send one ({@link mayRaid}) and its peace is over: up to {@link RAID_BAND_MEN}
 * men ({@link bandOf}), at the best target with a clear way to it ({@link pickRaidTarget}), looked for on
 * every {@link RAID_LOOK_EVERY_DECISIONS}th decision. A hard seat's sets out with its wave when one marches
 * soon enough. It gathers where its middle man stands. None with fewer than {@link RAID_MIN_MEN} to spare,
 * nothing worth striking or no way to it.
 */
function open(env: OperationEnv, free: readonly Entity[], id: number) {
  const { world, ctx, terrain, seat } = env;
  if (ctx.tick < raidsFromTick(world, seat) || !moduleBeatDue(ctx.tick, seat, RAID_LOOK_EVERY_DECISIONS))
    return null;
  if (!mayRaid(env)) return null;
  const march = waveOut(env);
  if (march === null && ctx.tick - raidReadyAt(world, seat) < RAID_WAVE_PATIENCE_TICKS) return null;
  const members = bandOf(env, free, march?.men ?? []);
  const at = leadNode(world, members);
  if (members.length < RAID_MIN_MEN || at === null) return null;
  const band: RaidBand = { at, points: bandPoints(env, members) };
  const sight = raidSight(world, ctx, seat);
  const pick = pickRaidTarget(world, ctx, terrain, seat, band, sight, huntOf(env, march !== null));
  if (pick === null) return null;
  if (march !== null) {
    const taken = new Set(members);
    world.mut(march.barracks, WaveMarch).men = march.men.filter((e) => !taken.has(e));
  }
  const op: RaidOperation = {
    id,
    kind: 'raid',
    state: 'forming',
    since: ctx.tick,
    members,
    target: pick.target,
    reason: null,
    waypoints: [{ hx: at.hx, hy: at.hy }, ...pick.waypoints],
    leg: 0,
    startMen: members.length,
    struck: [],
    killed: 0,
  };
  return {
    op,
    commands: [
      ...members.flatMap((e) => stanceOrder(world, e, RAID_STANCE)),
      ...walkBand(env, members, at, false),
    ],
  };
}

/** Whether the seat may send a raid out: its orders allow one, or its nation raids on while lightly raided
 *  itself (owner ruling). */
function mayRaid({ world, ctx, terrain, seat, orders }: OperationEnv): boolean {
  if (orders.raidsAllowed) return true;
  if (orders.raidsRecalled || !seatNationLean(world, ctx, seat).raidsWhileRaided) return false;
  return lightlyRaided(world, ctx, terrain, seat);
}

const FLANK_SIDES: readonly FlankSide[] = ['left', 'right'];

/** What a raid looks for: by a side drawn anew each time, and `alongWave` the enemy the wave is out
 *  against. */
function huntOf({ world, ctx, seat }: OperationEnv, alongWave: boolean): RaidHunt {
  const carrier = alongWave ? aiControlEntity(world, seat) : null;
  const pinned = carrier === null ? null : world.tryGet(carrier, ComputerStrategy)?.military.targetOwner;
  const roll = raidRoll(ctx, seat);
  return {
    side: FLANK_SIDES[roll.int(FLANK_SIDES.length)] ?? null,
    withinNodes: null,
    shows: true,
    shunned: null,
    pinned: pinned ?? null,
  };
}

/** The seat's marching wave, its men and the barracks it is held by, or null while none is out. */
function waveOut({ world, ctx, seat }: OperationEnv): { barracks: Entity; men: readonly Entity[] } | null {
  const barracks = seatBarracksOf(world, ctx, seat);
  const men = barracks === null ? undefined : world.tryGet(barracks, WaveMarch)?.men;
  return barracks === null || men === undefined ? null : { barracks, men };
}

/** The tick the seat's raid timer ran out at. */
function raidReadyAt(world: World, seat: number): number {
  const carrier = aiControlEntity(world, seat);
  return carrier === null ? 0 : (world.tryGet(carrier, ComputerOperations)?.readyAt.raid ?? 0);
}

/** The men of a new raid: from the free ones at home, no more than {@link RAID_ARMY_SHARE} of them, else
 *  from a wave still big without them, not yet in a fight. */
function bandOf(env: OperationEnv, free: readonly Entity[], marching: readonly Entity[]): Entity[] {
  const { world, ctx } = env;
  const ready = readyAtHome(env, free);
  const whole = ready.filter((e) => fitToRaid(world, e));
  const share = Math.floor((ready.length * RAID_ARMY_SHARE.num) / RAID_ARMY_SHARE.den);
  const spare = Math.min(RAID_BAND_MEN, share);
  if (spare >= RAID_MIN_MEN) return chooseRaiders(world, ctx, whole, spare, homeOf(env));
  if (marching.length < RAID_WAVE_MIN_MEN) return [];
  const idle = marching.filter(
    (e) =>
      isAlive(world, e) && !world.has(e, Engagement) && !world.has(e, AttackOrder) && fitToRaid(world, e),
  );
  return chooseRaiders(world, ctx, idle, RAID_BAND_MEN, leadNode(world, idle) ?? homeOf(env));
}

/** Spreads seats deciding on the same tick apart in {@link raidRoll}: the 32-bit golden-ratio constant. */
const SEAT_STREAM_MIX = 0x9e3779b9;

/** The seat's raid dice: seeded from the sim's stream position and the seat, read without drawing from the
 *  stream, so a raid draw shifts no other roll of the match. */
function raidRoll(ctx: SystemContext, seat: number): Rng {
  return new Rng(ctx.rng.getState() ^ Math.imul(seat + 1, SEAT_STREAM_MIX));
}

/** A wait between the cadence's shortest and longest, both included. */
function drawRaidDelay(roll: Rng, { delayMinTicks, delayMaxTicks }: RaidCadence): number {
  return delayMinTicks + roll.int(delayMaxTicks - delayMinTicks + 1);
}

/** The seat's wait for its next raid: its plan's draw, on hard at its nation's share. */
function drawRaidWait({ world, ctx, seat, orders }: OperationEnv, roll: Rng): number {
  const wait = drawRaidDelay(roll, orders.raidCadence);
  if (!computerProfileOf(world, seat).flankRaids) return wait;
  return Math.floor((wait * seatNationLean(world, ctx, seat).raidWaitPct) / PERCENT);
}

/** On the seat's first decision past {@link raidsFromTick} with its plan drawn: whether it raids in this
 *  match, at its cadence's chance, and when first. */
function firstRaidAt(env: OperationEnv): number | null {
  const { world, ctx, seat, orders } = env;
  if (orders.plan === null || ctx.tick < raidsFromTick(world, seat)) return null;
  const roll = raidRoll(ctx, seat);
  if (roll.int(PERCENT) >= orders.raidCadence.seatChancePct) return NEVER_READY;
  return ctx.tick + drawRaidWait(env, roll);
}

/** The raid of either kind of level: this file's for a seat that sends flank raids, else the plain one. */
export const raidHandler: OperationHandler<RaidOperation> = {
  phase: 'beforeCampaign',
  cooldownTicks: (env) => drawRaidWait(env, raidRoll(env.ctx, env.seat)),
  firstReadyAt: firstRaidAt,
  step: (env, op) => (sendsFlanks(env) ? step : stepPlainRaid)(env, op),
  // A raider a map task takes still in the raid's stance would hold it passive at the task.
  release: (world, men) =>
    homeStance(
      world,
      men.filter((e) => world.tryGet(e, Stance)?.mode === RAID_STANCE),
    ),
  open: (env, free, id) => (sendsFlanks(env) ? open : openPlainRaid)(env, free, id),
};

function sendsFlanks({ world, seat }: OperationEnv): boolean {
  return computerProfileOf(world, seat).flankRaids;
}

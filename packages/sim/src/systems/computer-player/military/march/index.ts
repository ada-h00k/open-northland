import {
  AttackOrder,
  Engagement,
  Health,
  Vehicle,
  vehicleCommander,
  WaveMarch,
} from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import { TICKS_PER_SECOND } from '../../../../core/loop.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, nodeManhattan } from '../../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../../nav/terrain/index.js';
import { isRangedFighter, weaponMix } from '../../../ai-shared/military/census.js';
import { isLiveFighter } from '../../../ai-shared/military/points.js';
import { anchorCentroid } from '../../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../../context.js';
import { vehicleAnchor } from '../../../footprint/index.js';
import { entityNode } from '../../../spatial/nodes.js';
import { VEHICLE_TARGET_SNAP_RADIUS } from '../../../vehicles/route.js';
import { seatBarracksOf } from '../../base.js';
import { ASSAULT_RING_RADIUS_NODES, meleeCoreFor, waveWorthy } from '../muster.js';
import { crewedCatapults, PARK_RING_MAX_NODES, PARK_SPACING_NODES } from '../siege-crew.js';
import { nodeOf } from './geometry.js';
import { asGroupOrder, driveCatapult, ringOrders } from './orders.js';
import { enemyTownNodes, gatheringPoint } from './route.js';
import { siegeOrders } from './siege.js';

export {
  GATHER_STANDOFF_NODES,
  GATHER_TOWN_CLEARANCE_HEX,
} from './route.js';
export { SIEGE_TIMEOUT_TICKS } from './siege.js';

// A launched wave gathers short of the enemy base and then goes in as one group attack-move, since a march in
// closed-up legs crawls. Every distance, share and timeout here is an approximation. Distances are Manhattan
// half-cell nodes unless named hex.

/** The fewest crewed catapults that make a wave a siege march: fewer stay parked at home, and a gathering
 *  wave whose catapults fall below it sends the rest home and goes on without them. */
export const SIEGE_MARCH_MIN_CATAPULTS = 4;

/** The share of the wave's men (percent) that has to stand at the gathering point before it goes in. */
const GATHER_QUORUM_PERCENT = 75;

/** How long the wave waits at the gathering point for its stragglers, from its first man's arrival. */
export const GATHER_WAIT_TICKS = 45 * TICKS_PER_SECOND;

/** The share of a wave (percent) without whom it goes in on no wait but the march's timeout: the
 *  men out for gear when it set out follow late, and would else die behind it a few at a time (authored). */
const GATHER_CORE_PERCENT = 50;

/** How long the wave's archers stay at the gathering point once it goes in: lighter dressed, they were
 *  seen reaching the enemy's houses ahead of the front rank (authored). */
export const ARCHERS_FOLLOW_TICKS = 10 * TICKS_PER_SECOND;

/** How long the wave may take to gather at all, from setting out: a band held up on the way, or stuck in
 *  fights, goes in with whoever it has rather than stand forever. */
export const GATHER_MARCH_TIMEOUT_TICKS = 5 * 60 * TICKS_PER_SECOND;

/** How far past the ring around the gathering point a man still counts as arrived: one cell, so a man the
 *  idle de-stack steps off his spot is not counted out. */
const GATHERED_SLACK_NODES = 2;

const PERCENT = 100;

/** How near the barracks door a crewed catapult stands to join a launching wave: the park band and one
 *  spacing more. */
const HOME_CATAPULT_NODES = PARK_RING_MAX_NODES + PARK_SPACING_NODES;

export interface WaveDecision {
  readonly commands: readonly PlayerCommand[];
  /** Whether a wave still marches after this decision: the door does not launch another meanwhile. */
  readonly active: boolean;
}

export const NO_WAVE: WaveDecision = { commands: [], active: false };

/** Which wave marches at what: the seat `player`'s, held by its `barracks`, at `target`, reached at the
 *  node `objective`. */
export interface WaveAim {
  readonly barracks: Entity;
  readonly player: number;
  readonly target: Entity;
  readonly objective: NodeId;
}

/** The men and catapults of the seat's marching wave, or null while none marches. */
export function marchingWave(
  world: World,
  ctx: SystemContext,
  player: number,
): { readonly men: ReadonlySet<Entity>; readonly catapults: ReadonlySet<Entity> } | null {
  const barracks = seatBarracksOf(world, ctx, player);
  const state = barracks === null ? undefined : world.tryGet(barracks, WaveMarch);
  return state === undefined ? null : { men: new Set(state.men), catapults: new Set(state.catapults) };
}

/** Takes the fallen off the seat's marching wave, so that whoever counts its men counts the living; a wave with
 *  nobody left ends. */
export function dropFallen(world: World, ctx: SystemContext, player: number): void {
  const barracks = seatBarracksOf(world, ctx, player);
  const march = barracks === null ? undefined : world.tryGet(barracks, WaveMarch);
  if (barracks === null || march === undefined) return;
  const living = march.men.filter((e) => isLiveFighter(world, e));
  if (living.length === 0) endMarch(world, barracks);
  else if (living.length < march.men.length) world.mut(barracks, WaveMarch).men = living;
}

export function endMarch(world: World, barracks: Entity): void {
  world.remove(barracks, WaveMarch);
}

/** The crewed catapults a wave setting out from `door` takes along: those parked there, or none while they
 *  are fewer than {@link SIEGE_MARCH_MIN_CATAPULTS} and stay as the settlement's defence. */
export function siegeTrainAt(world: World, ctx: SystemContext, player: number, door: HalfCellNode): Entity[] {
  const atHome = crewedCatapults(world, ctx, player)
    .filter(({ vehicle }) => {
      const at = vehicleAnchor(world, vehicle);
      return (
        at !== null &&
        world.get(vehicle, Vehicle).attack === null &&
        nodeManhattan(at, door) <= HOME_CATAPULT_NODES
      );
    })
    .map(({ vehicle }) => vehicle);
  return atHome.length >= SIEGE_MARCH_MIN_CATAPULTS ? atHome : [];
}

/**
 * Launch `men` from the barracks door `home` on `target`, taking the crewed catapults parked at home when
 * there are at least {@link SIEGE_MARCH_MIN_CATAPULTS} of them. The gathering point is found once, over the
 * lead catapult's walk-block when one goes, so the catapults can stand there too.
 */
export function launchWave(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  { barracks, player, target, objective }: WaveAim,
  home: NodeId,
  men: readonly Entity[],
): void {
  const catapults = siegeTrainAt(world, ctx, player, nodeOf(terrain, home));
  const town = enemyTownNodes(world, ctx, player, nodeOf(terrain, objective));
  world.add(barracks, WaveMarch, {
    target,
    gatherAt: gatheringPoint(world, ctx, terrain, home, objective, town, catapults[0] ?? null),
    since: ctx.tick,
    firstArrival: null,
    men: [...men],
    catapults,
  });
}

/** Add `men` to the wave storming `objective` and send them there as one group. */
export function reinforceWave(
  world: World,
  terrain: TerrainGraph,
  barracks: Entity,
  objective: NodeId,
  men: readonly Entity[],
): PlayerCommand[] {
  const march = world.mut(barracks, WaveMarch);
  march.men = [...new Set([...march.men, ...men])].sort((a, b) => a - b);
  return asGroupOrder(ringOrders(world, terrain, men, objective));
}

/**
 * One decision of the marching wave: it gathers short of the objective, then goes in as one attack-move, the
 * catapults at its towers first (`siege.ts`) and the archers {@link ARCHERS_FOLLOW_TICKS} later. The
 * gathering ends at {@link GATHER_QUORUM_PERCENT} or on a timeout, never below {@link GATHER_CORE_PERCENT}. A
 * man of `field` in a fight still belongs to the wave. One no longer {@link waveWorthy} falls back to the
 * muster.
 */
export function advanceWave(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  aim: WaveAim,
  field: readonly Entity[],
): WaveDecision {
  const { barracks, player, target, objective } = aim;
  const held = world.tryGet(barracks, WaveMarch);
  if (held === undefined) return NO_WAVE;
  const inField = new Set(field);
  const members = held.men.filter((e) => inField.has(e) || fighting(world, e));
  const catapults =
    held.gatherAt === null
      ? held.catapults.filter((v) => crewed(world, v))
      : gatheringCatapults(world, barracks, held.catapults);
  const mix = weaponMix(world, ctx, members);
  if (!waveWorthy(mix, meleeCoreFor(mix))) {
    endMarch(world, barracks);
    return NO_WAVE;
  }
  if (held.target !== target) {
    retarget(world, ctx, terrain, aim, catapults[0] ?? null, members);
  }
  const men = members.filter((e) => inField.has(e));
  const gatherAt = world.get(barracks, WaveMarch).gatherAt;
  if (gatherAt !== null) {
    if (!gathered(world, ctx, terrain, barracks, members, gatherAt)) {
      const at = terrain.nodeAtClamped(gatherAt.hx, gatherAt.hy);
      return {
        commands: [
          ...asGroupOrder(ringOrders(world, terrain, men, at)),
          ...catapults.flatMap((v) => driveCatapult(world, v, gatherAt, VEHICLE_TARGET_SNAP_RADIUS)),
        ],
        active: true,
      };
    }
    const live = world.mut(barracks, WaveMarch);
    live.gatherAt = null;
    live.since = ctx.tick;
  }
  const { since } = world.get(barracks, WaveMarch);
  const goingIn =
    ctx.tick - since < ARCHERS_FOLLOW_TICKS ? men.filter((e) => !isRangedFighter(world, ctx, e)) : men;
  return {
    commands: [
      ...asGroupOrder(ringOrders(world, terrain, goingIn, objective)),
      ...siegeOrders(world, ctx, terrain, player, catapults, objective, since),
    ],
    active: true,
  };
}

/**
 * Whether the gathering wave goes in: {@link GATHER_QUORUM_PERCENT} of `members` stand within the ring around
 * `gatherAt`, or a timeout has run out, the wait's only with {@link GATHER_CORE_PERCENT} of them there. Notes the
 * first man's arrival, from which the wait runs.
 */
function gathered(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  barracks: Entity,
  members: readonly Entity[],
  gatherAt: HalfCellNode,
): boolean {
  const reach = ASSAULT_RING_RADIUS_NODES + GATHERED_SLACK_NODES;
  let arrived = 0;
  for (const e of members) {
    if (nodeManhattan(nodeOf(terrain, entityNode(world, terrain, e)), gatherAt) <= reach) arrived++;
  }
  const state = world.get(barracks, WaveMarch);
  if (arrived > 0 && state.firstArrival === null) world.mut(barracks, WaveMarch).firstArrival = ctx.tick;
  const firstArrival = world.get(barracks, WaveMarch).firstArrival;
  return (
    arrived * PERCENT >= members.length * GATHER_QUORUM_PERCENT ||
    (firstArrival !== null &&
      ctx.tick - firstArrival >= GATHER_WAIT_TICKS &&
      arrived * PERCENT >= members.length * GATHER_CORE_PERCENT) ||
    ctx.tick - state.since >= GATHER_MARCH_TIMEOUT_TICKS
  );
}

/**
 * The crewed ones of a gathering wave's `catapults`, or none once fewer than
 * {@link SIEGE_MARCH_MIN_CATAPULTS} are left: those go home to be parked (`siege-crew.ts`) and the wave
 * gathers without them. A wave sent in keeps whatever it has left. A catapult that lost its driver stays
 * the wave's where it stands, out of the home crew's reach.
 */
function gatheringCatapults(world: World, barracks: Entity, catapults: readonly Entity[]): Entity[] {
  const manned = catapults.filter((v) => crewed(world, v));
  if (manned.length >= SIEGE_MARCH_MIN_CATAPULTS) return manned;
  const home = new Set(manned);
  const kept = catapults.filter((v) => !home.has(v) && (world.tryGet(v, Health)?.hitpoints ?? 0) > 0);
  if (kept.length !== catapults.length) world.mut(barracks, WaveMarch).catapults = kept;
  return [];
}

function fighting(world: World, e: Entity): boolean {
  return world.isAlive(e) && (world.has(e, Engagement) || world.has(e, AttackOrder));
}

function crewed(world: World, vehicle: Entity): boolean {
  const state = world.tryGet(vehicle, Vehicle);
  return (
    state !== undefined &&
    (world.tryGet(vehicle, Health)?.hitpoints ?? 0) > 0 &&
    vehicleCommander(state) !== null
  );
}

/** Point the wave at its new target: a wave still gathering gathers again on the way there from where it
 *  stands, at a point that fits the walk-block of the manned catapult `lead`, and its clocks restart; a
 *  wave already sent in is sent at the new objective by the next orders. */
function retarget(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  { barracks, player, target, objective }: WaveAim,
  lead: Entity | null,
  members: readonly Entity[],
): void {
  const state = world.get(barracks, WaveMarch);
  if (state.gatherAt === null) {
    world.mut(barracks, WaveMarch).target = target;
    return;
  }
  const centre = anchorCentroid(world, members);
  const start =
    (centre === null ? null : nearestMemberNode(world, terrain, centre, members)) ??
    terrain.nodeAtClamped(state.gatherAt.hx, state.gatherAt.hy);
  const town = enemyTownNodes(world, ctx, player, nodeOf(terrain, objective));
  const live = world.mut(barracks, WaveMarch);
  live.target = target;
  live.gatherAt = gatheringPoint(world, ctx, terrain, start, objective, town, lead);
  live.since = ctx.tick;
  live.firstArrival = null;
}

/** The node of the man standing nearest `centre`, the lowest id on a tie: a walkable start for the
 *  route. */
function nearestMemberNode(
  world: World,
  terrain: TerrainGraph,
  centre: HalfCellNode,
  men: readonly Entity[],
): NodeId | null {
  let best: NodeId | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const e of men) {
    const node = entityNode(world, terrain, e);
    const distance = nodeManhattan(nodeOf(terrain, node), centre);
    if (distance < bestDistance) {
      best = node;
      bestDistance = distance;
    }
  }
  return best;
}

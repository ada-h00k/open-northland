import { hexDistanceBetween } from '@open-northland/data';
import {
  ClaimAnimalOrder,
  CurrentAtomic,
  ErectSignpostOrder,
  Female,
  MealBreak,
  MoveGoal,
  mapBriefOf,
  OpenChestOrder,
  OrderQueue,
  PlayerOrder,
  Settler,
  TrainingOrder,
  zoneOfNode,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { HalfCellNode } from '../../../nav/halfcell.js';
import { homeSettlers } from '../../ai-shared/home-roster.js';
import { anchorNodeOf } from '../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../context.js';
import { isAdultSettler } from '../../family/eligibility.js';
import { interactionNode, resourceWorkCell } from '../../footprint/index.js';
import { isHero, isScoutJob } from '../../readviews/index.js';
import { anyNeedPressing } from '../../settlers/drives/needs.js';
import { seatBaseOf } from '../base.js';
import type { BuildOrder } from '../build-order/order/entries.js';
import { minutesToTicks } from '../game-phase.js';
import type { ComputerModule } from '../index.js';
import { recordScoutTurnBack } from '../knowledge/intel/index.js';
import { militaryDeadlineTick } from '../military/deadline.js';
import { type BoostErrand, boostErrandOf } from './boost-chests.js';
import { chestErrandOf, druidChestOrder, nextScoutChest } from './chests.js';
import { enemyFighterNear, scoutDanger, seatHasSoldier } from './danger.js';
import { nextLivestockCatch } from './livestock-catch.js';
import { keepWatch } from './lookouts.js';
import { nextSignpostTarget } from './signpost-coverage.js';
import { nextStaleZoneTarget } from './stale-zones.js';

export { nextScoutChest } from './chests.js';
export { type ScoutDanger, scoutDanger } from './danger.js';
export { nextLivestockCatch, SCOUT_CATCH_RADIUS_NODES } from './livestock-catch.js';
export { lookoutPosts, lookoutsWanted } from './lookouts.js';
export { SCOUT_LOSS_MEMORY_TICKS, SCOUT_TURN_BACK_MEMORY_TICKS } from './lost-zones.js';
export {
  nextSignpostTarget,
  SIGNPOST_LATTICE_SPACING_NODES,
  SIGNPOST_TARGET_TOLERANCE_NODES,
  signpostLatticeOffset,
} from './signpost-coverage.js';
export {
  nextStaleZoneTarget,
  SCOUT_REVISIT_TICKS,
  SCOUT_STALENESS_CAP_TICKS,
} from './stale-zones.js';

/** How long the opening lasts for the scout (authored): six game minutes, while the settlement's first
 *  lattice rings and corridors go up and its gatherers wait on them. */
const SCOUT_OPENING_TICKS = 6 * 60 * TICKS_PER_SECOND;
/** After the opening the scout's duties take turns in rounds of this length (authored, untuned): two game
 *  minutes. */
export const SCOUTING_ROUND_TICKS = 2 * 60 * TICKS_PER_SECOND;
/** How long before the seat's military deadline its scout starts scouting (owner ruling: scout once the
 *  peace ends, a trip before it is wasted; authored lead): five game minutes, about one walk out to a near
 *  enemy start, so the first look lands as the deadline comes. */
export const SCOUTING_DEADLINE_LEAD_TICKS = 5 * 60 * TICKS_PER_SECOND;

/** Owner ruling: on a map of few start men the scout starts at game minute 15; before it the man is
 *  worth more as a builder. */
const SMALL_START_SCOUT_FROM_TICKS = minutesToTicks(15);

/** Owner ruling: a seat starts small under this many adult men, heroes not counted (soldiers are, since
 *  the seat turns its start soldiers into civilians). battle_for_the_four_hills_multiplayer seats start
 *  with 7, ciezka_wspolpraca's with 9, specjalna_forteca's and its Ragnarök mode's with 10, the other
 *  measured maps' with 11-13. */
const SMALL_START_MEN = 10;

/** Whether `player`'s seat holds off its scout at `ctx.tick` (owner ruling): before
 *  {@link SMALL_START_SCOUT_FROM_TICKS} while fewer than {@link SMALL_START_MEN} of the men who stood at the
 *  map brief's scan (an entity below the brief's ceiling) still live, so start men lost count too. */
export function scoutHeldForBuilders(world: World, ctx: SystemContext, player: number): boolean {
  if (ctx.tick >= SMALL_START_SCOUT_FROM_TICKS) return false;
  const brief = mapBriefOf(world);
  if (brief === null) return false;
  let men = 0;
  for (const e of homeSettlers(world, ctx, player)) {
    if (e >= brief.entityCeiling || world.has(e, Female) || !isAdultSettler(world, e)) continue;
    if (isHero(world, e)) continue;
    if (++men >= SMALL_START_MEN) return false;
  }
  return true;
}

/** Whether `player`'s scout scouts at all at `ctx.tick`: from {@link SCOUTING_DEADLINE_LEAD_TICKS} before
 *  its {@link militaryDeadlineTick}, once the seat holds a soldier (owner ruling: a look at the enemy
 *  serves nothing before the seat can fight, peace over or not). Signposts and the round-up run from the
 *  start regardless. */
export function scoutingOpen(world: World, ctx: SystemContext, player: number): boolean {
  return scoutingLeadReached(world, ctx, player) && seatHasSoldier(world, ctx, player);
}

function scoutingLeadReached(world: World, ctx: SystemContext, player: number): boolean {
  return ctx.tick >= militaryDeadlineTick(world, ctx, player) - SCOUTING_DEADLINE_LEAD_TICKS;
}

/** How far (hex nodes) from the base door a scout with nothing left to do still stands at home
 *  (authored): a little past his 25-node sight, so one who looked at a far zone walks back instead of idling
 *  there. */
const SCOUT_HOME_RADIUS_NODES = 30;

/** Whether scouting leads the scout's duties at `tick`: every other round after the opening. A trip only
 *  starts on a decision, so a round decides which duty the next free scout takes up, not how long he
 *  keeps at it. */
function scoutingLeads(tick: number): boolean {
  return tick >= SCOUT_OPENING_TICKS && Math.floor(tick / SCOUTING_ROUND_TICKS) % 2 === 1;
}

/**
 * The GuideBuild module: the seat's scouts and the only issuer of their orders, so its duties can never
 * order the same man in one decision. One runs the errands, the others stand watch (`./lookouts.ts`). Of the
 * errands signposts come first, then the wooden chests, then the round-up
 * (authored): a lattice target and a chest stay put, while an animal that wanders off is picked up again
 * next decision. Scouting stale zones comes last in the opening, where the signposts gate where the
 * gatherers may work, and first in every {@link scoutingLeads} round after it, so the network keeps growing
 * between trips. Before {@link scoutingOpen} and with the fog off (nothing is stale) the order is the
 * three duties alone. A boost chest whose moment is near comes before all of them ({@link boostOrders}).
 */
function runScout(
  world: World,
  ctx: SystemContext,
  player: number,
  order: BuildOrder,
): readonly PlayerCommand[] {
  const scouts = homeSettlers(world, ctx, player).filter((e) =>
    isScoutJob(ctx.content, world.get(e, Settler).jobType),
  );
  if (scouts.length === 0 || scoutHeldForBuilders(world, ctx, player)) return [];
  const home = scoutHome(world, ctx, player);
  const { errands, commands } = scoutingOpen(world, ctx, player)
    ? keepWatch(world, ctx, player, scouts, home, (e) => !scoutKeptBusy(world, ctx, e))
    : { errands: scouts[0], commands: [] };
  return errands === undefined ? commands : [...runErrands(world, ctx, player, order, errands), ...commands];
}

/** The orders of the scout who runs the seat's errands. */
function runErrands(
  world: World,
  ctx: SystemContext,
  player: number,
  order: BuildOrder,
  scout: Entity,
): readonly PlayerCommand[] {
  const at = anchorNodeOf(world, scout);
  const home = scoutHome(world, ctx, player);
  const boost = boostErrandWaiting(world, ctx, player);
  // Away from home he waits for a boost's moment only while no enemy fighter comes near.
  const exposed = (): boolean =>
    at !== null && home !== null && !nearHome(at, home) && enemyFighterNear(world, ctx, player, at);
  if (boost !== null && !scoutKeptBusy(world, ctx, scout) && (boost.now || !exposed()))
    return boostOrders(world, ctx, scout, boost);
  if (world.has(scout, PlayerOrder) && !world.has(scout, CurrentAtomic))
    return at === null || home === null ? [] : retreat(world, ctx, player, scout, at, home);
  if (scoutBusy(world, ctx, scout)) return [];
  const danger = scoutDanger(world, ctx, player);
  const scouts = scoutingOpen(world, ctx, player);
  const leads = scouts && scoutingLeads(ctx.tick);
  const zone = leads ? nextStaleZoneTarget(world, ctx, player, order, danger) : null;
  if (zone !== null) return [{ kind: 'moveUnit', entity: scout, x: zone.hx, y: zone.hy }];
  const post = nextSignpostTarget(world, ctx, player, order, at);
  if (post !== null) return [{ kind: 'placeSignpost', entity: scout, x: post.hx, y: post.hy }];
  const chest = nextScoutChest(world, ctx, player, at, danger);
  if (chest !== null) return [{ kind: 'openChest', entity: scout, chest }];
  const herd = nextLivestockCatch(world, ctx, player, at, danger);
  if (herd?.kind === 'claim') return [{ kind: 'claimAnimal', entity: scout, animal: herd.animal }];
  if (herd?.kind === 'look') return [{ kind: 'moveUnit', entity: scout, x: herd.node.hx, y: herd.node.hy }];
  const late = scouts && !leads ? nextStaleZoneTarget(world, ctx, player, order, danger) : null;
  if (late !== null) return [{ kind: 'moveUnit', entity: scout, x: late.hx, y: late.hy }];
  return at !== null && home !== null && !nearHome(at, home) ? [walkHome(scout, home)] : [];
}

/** The boost chest `player`'s scout attends to ({@link boostErrandOf}), none before the seat's scouting lead:
 *  the seat keeps a scout for it. */
export function boostErrandWaiting(world: World, ctx: SystemContext, player: number): BoostErrand | null {
  return scoutingLeadReached(world, ctx, player) ? boostErrandOf(world, ctx, player) : null;
}

/** What the scout does about a boost chest whose moment is near, before any other duty: open it when the moment
 *  has come, else wait on the spot he opens it from, called back from a trip and off an opening whose moment
 *  passed. No order while he is on his way. */
function boostOrders(world: World, ctx: SystemContext, scout: Entity, boost: BoostErrand): PlayerCommand[] {
  const opening = chestErrandOf(world, scout) === boost.chest;
  if (boost.now) return opening ? [] : [{ kind: 'openChest', entity: scout, chest: boost.chest }];
  const terrain = ctx.terrain;
  const at = anchorNodeOf(world, scout);
  if (terrain === undefined || at === null) return [];
  const here = terrain.nodeAtClamped(at.hx, at.hy);
  const spot = resourceWorkCell(world, ctx, terrain, boost.chest, here);
  if (!opening && (here === spot || world.tryGet(scout, MoveGoal)?.cell === spot)) return [];
  const { x, y } = terrain.coordsOf(spot);
  return [{ kind: 'moveUnit', entity: scout, x, y }];
}

/** Where the scout falls back to: the base door, else the base anchor; null with no base. */
function scoutHome(world: World, ctx: SystemContext, player: number): HalfCellNode | null {
  const base = seatBaseOf(world, ctx, player);
  if (base === null) return null;
  const door = interactionNode(world, ctx, base);
  return door === null ? anchorNodeOf(world, base) : { hx: door.x, hy: door.y };
}

function nearHome(at: HalfCellNode, home: HalfCellNode): boolean {
  return hexDistanceBetween(at.hx, at.hy, home.hx, home.hy) <= SCOUT_HOME_RADIUS_NODES;
}

function walkHome(scout: Entity, home: HalfCellNode): PlayerCommand {
  return { kind: 'moveUnit', entity: scout, x: home.hx, y: home.hy };
}

/**
 * The walk home for a scout on a move whose goal lies in the {@link scoutDanger} reach, who stands in
 * it, or who sees an enemy fighter near him (owner ruling: a scout looks from nearby and turns back, he
 * does not die): a tower first seen on the way, or an army, ends the trip, and the goal's zone is
 * recorded so the next look goes elsewhere ({@link nextStaleZoneTarget}). None while he already walks
 * home.
 */
function retreat(
  world: World,
  ctx: SystemContext,
  player: number,
  scout: Entity,
  at: HalfCellNode,
  home: HalfCellNode,
): PlayerCommand[] {
  const cell = world.tryGet(scout, MoveGoal)?.cell;
  const terrain = ctx.terrain;
  if (cell === undefined || terrain === undefined) return [];
  const coords = terrain.coordsOf(cell);
  const goal = { hx: coords.x, hy: coords.y };
  if (nearHome(goal, home)) return [];
  const danger = scoutDanger(world, ctx, player);
  const threatened =
    danger.covers(goal.hx, goal.hy) ||
    danger.covers(at.hx, at.hy) ||
    enemyFighterNear(world, ctx, player, at);
  if (!threatened) return [];
  const brief = mapBriefOf(world);
  if (brief !== null) recordScoutTurnBack(world, player, zoneOfNode(brief, goal.hx, goal.hy), ctx.tick);
  return [walkHome(scout, home)];
}

/**
 * Whether `scout` is busy and takes no order: on an order, at a course, mid-action, or answering a need. CurrentAtomic
 * counts because the order markers are shed the moment a need drive starts an atomic. A hungry or tired
 * scout, on a meal break or with orders queued behind one, is left to the needs drive, which a fresh order
 * would hold up.
 */
export function scoutBusy(world: World, ctx: SystemContext, scout: Entity): boolean {
  return (
    scoutKeptBusy(world, ctx, scout) ||
    world.has(scout, ErectSignpostOrder) ||
    world.has(scout, PlayerOrder) ||
    world.has(scout, ClaimAnimalOrder) ||
    world.has(scout, OpenChestOrder)
  );
}

/** The part of {@link scoutBusy} no new order may break into: an action, a meal or a pressing need. */
function scoutKeptBusy(world: World, ctx: SystemContext, scout: Entity): boolean {
  return (
    world.has(scout, CurrentAtomic) ||
    world.has(scout, MealBreak) ||
    world.has(scout, TrainingOrder) ||
    (world.tryGet(scout, OrderQueue)?.orders.length ?? 0) > 0 ||
    anyNeedPressing(world, ctx, scout)
  );
}

/** The scout module over the seat's build order, whose collector goods name the deposits the lattice
 *  reaches out to. It also sends a druid to the magical chests, the one chest kind the scout cannot open. */
export function scoutModule(order: BuildOrder): ComputerModule {
  return {
    id: 'guideBuild',
    run: (world, ctx, player) => {
      const druid = druidChestOrder(world, ctx, player);
      const scout = runScout(world, ctx, player, order);
      return druid === null ? scout : [...scout, druid];
    },
  };
}

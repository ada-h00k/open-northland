import {
  AnimalForm,
  ChildOrder,
  type ChildOrderBlocker,
  FamilyDuty,
  isAboardVehicle,
  MakingLove,
  Marriage,
  MoveGoal,
  ownerOf,
  PathFollow,
  PathRequest,
  Position,
  Residence,
  removeCurrentAtomic,
  Settler,
  startWorkClock,
  Upgrading,
  workClockTicks,
} from '../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import { nodeOfPosition } from '../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { interactionNodeId } from '../../footprint/interaction.js';
import { zoneBinding } from '../../forbidden-zone/index.js';
import { isTravelling } from '../../movement/nav-state.js';
import { jobIgnoresHomeHouse } from '../../readviews/index.js';
import { serveOnComingHome } from '../../settlers/drives/at-home.js';
import { isServedAtHome } from '../../settlers/drives/home-errands.js';
import { anyNeedPressing } from '../../settlers/drives/needs.js';
import { enterBuilding } from '../../settlers/enter-building.js';
import { isInside, stepIn, stepOut } from '../../settlers/indoors.js';
import { interactionCell, unreachableCellVeto } from '../../settlers/targets/index.js';
import { builtHomeType, isMinor, storedFoodUnits } from '../households.js';
import { wearLodging } from '../lodging.js';
import { settlesCartFirst } from './cart-settling.js';
import { type ChildOrderPass, claimDuty, isDrivable, nodeUnder } from './duty.js';
import { childFoodCostAt, payChildFood } from './food-cost.js';
import { haulFood } from './food-errand.js';
import { birth, makeLoveDuration } from './make-love.js';
import { populationFull } from './population-limit.js';

/**
 * Ticks between the checks of an order whose awaited spouse is walking, staggered by the wife's id. An
 * authored cost bound, not original behavior: until the walk ends, a blocker, a larder eaten below the
 * cost, a pressing need or a voided order is acted on up to this long after it arises.
 */
export const WALK_WAIT_CHECK_TICKS = TICKS_PER_SECOND;

/** Drive one standing {@link ChildOrder} a tick through its stages: stock the larder, wait inside, hearts,
 *  birth. At most one stage runs per tick. */
export function driveOrder(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph | undefined,
  woman: Entity,
  pass: ChildOrderPass,
): void {
  const marriage = world.tryGet(woman, Marriage);
  // A widow's (or somehow-unmarried) order can never complete.
  if (marriage === undefined || !world.isAlive(marriage.spouse)) {
    dropOrder(world, woman);
    return;
  }
  const husband = marriage.spouse;
  // One child at a time: the `makeChild` command guards it, so reaching here is a stale re-issue.
  if (marriage.child !== null && world.isAlive(marriage.child) && isMinor(world, marriage.child)) {
    dropOrder(world, woman);
    return;
  }

  const home = world.tryGet(woman, Residence)?.home;
  // The live record: a `mut` below edits this same object.
  const order = world.get(woman, ChildOrder);
  const blocked = home === undefined ? 'noHome' : blockerAt(world, ctx, woman, husband, home);
  // A new try to walk home is no news until it finds a way, so the player is told of one closed way once.
  // An order short of food tries no walk home, so its reason gives way to the missing food.
  const triesAgain =
    blocked === undefined &&
    order.blocked === 'homeUnreachable' &&
    order.foodSearchMissed !== true &&
    home !== undefined &&
    !(hasWayHome(world, ctx, woman, home) && hasWayHome(world, ctx, husband, home));
  const reason = triesAgain ? order.blocked : blocked;
  if (order.blocked !== reason) world.mut(woman, ChildOrder).blocked = reason;
  if (home === undefined || blocked !== undefined) {
    if (home !== undefined) standDown(world, woman, husband, home);
    return;
  }

  const love = world.tryGet(woman, MakingLove);
  if (love !== undefined) {
    claimDuty(world, woman, pass);
    claimDuty(world, husband, pass);
    if (love.startedAt === undefined) startWorkClock(world.mut(woman, MakingLove), ctx.tick);
    pass.sessionsDriven.add(woman);
    if (workClockTicks(love, ctx.tick) >= love.duration) {
      birth(world, ctx, woman, husband, home, order.child);
    }
    return;
  }

  // Nothing is held back: residents eat the larder freely, so the cost is re-checked every tick and only
  // taken at the session start below.
  const player = ownerOf(world, woman);
  if (storedFoodUnits(world, ctx, home) < childFoodCostAt(world, ctx, player, home)) {
    haulFood(world, ctx, terrain, woman, home, order.foodSearchMissed === true, pass);
    return;
  }
  // The larder holds the cost, whoever filled it, so a search that once found nothing is no longer news.
  if (order.foodSearchMissed === true) world.mut(woman, ChildOrder).foodSearchMissed = undefined;

  claimDuty(world, woman, pass);
  if (!ensureInside(world, ctx, terrain, woman, home)) return;
  // A need pulling the husband away leaves him off duty: his needs drive serves it, or, with nothing that
  // can, his trade keeps him rather than the duty fence standing him idle. He is called once it passes.
  if (anyNeedPressing(world, ctx, husband)) return;
  claimDuty(world, husband, pass);
  if (terrain !== undefined && settlesCartFirst(world, ctx, terrain, husband, home)) return;
  if (!ensureInside(world, ctx, terrain, husband, home)) return;
  // Original behavior: the cost is taken once both spouses are home, as the hearts phase begins.
  payChildFood(world, ctx, player, home);
  world.add(woman, MakingLove, {
    elapsed: 0,
    startedAt: undefined,
    duration: makeLoveDuration(ctx.content, world.get(woman, Settler).tribe),
  });
  wearLodging(world, ctx, home, woman, 'child');
}

/**
 * Whether `woman`'s order only waits this tick for a spouse already on duty and walking: she herself on
 * an errand or on her way in, or her husband coming home to her. Its claims are renewed and its stages
 * left for the tick the walk ends or the next {@link WALK_WAIT_CHECK_TICKS} check.
 */
export function waitsOnWalk(world: World, tick: number, woman: Entity, pass: ChildOrderPass): boolean {
  if ((tick + woman) % WALK_WAIT_CHECK_TICKS === 0 || !world.has(woman, FamilyDuty)) return false;
  // A wife between food searches is not on an errand, wherever she walks.
  if (world.get(woman, ChildOrder).foodSearchMissed === true) return false;
  const home = world.tryGet(woman, Residence)?.home;
  if (home === undefined) return false;
  if (!isInside(world, woman, home)) {
    if (!isTravelling(world, woman)) return false;
    pass.dutyClaimed.claim(woman);
    return true;
  }
  const husband = world.tryGet(woman, Marriage)?.spouse;
  if (
    husband === undefined ||
    !world.isAlive(husband) ||
    !world.has(husband, FamilyDuty) ||
    !isTravelling(world, husband) ||
    isInside(world, husband, home)
  )
    return false;
  pass.dutyClaimed.claim(woman);
  pass.dutyClaimed.claim(husband);
  return true;
}

/**
 * What keeps a married couple from starting a child, or undefined when nothing does. No capacity gate:
 * `homeSize` caps families, and the newborn joins its parents' existing household. Original behavior:
 * the child task fails while the husband's trade is one `jobtypes.ini` marks `ignoresHomeHouseFlag`.
 */
export function childOrderBlocker(
  world: World,
  ctx: SystemContext,
  woman: Entity,
  husband: Entity,
): ChildOrderBlocker | undefined {
  const home = world.tryGet(woman, Residence)?.home;
  return home === undefined ? 'noHome' : blockerAt(world, ctx, woman, husband, home);
}

/** {@link childOrderBlocker} for the couple whose wife lives in `home`. */
function blockerAt(
  world: World,
  ctx: SystemContext,
  woman: Entity,
  husband: Entity,
  home: Entity,
): ChildOrderBlocker | undefined {
  const inSession = world.has(woman, MakingLove);
  // A birth under way finishes; the limit refuses only a new one.
  if (!inSession && populationFull(world, ownerOf(world, woman))) return 'populationLimit';
  // An upgrade must not interrupt the couple's already-paid hearts phase (owner ruling).
  if (builtHomeType(world, ctx, home) === undefined && !(inSession && world.has(home, Upgrading)))
    return 'homeUnbuilt';
  if (world.has(husband, AnimalForm)) return 'husbandAway';
  if (jobIgnoresHomeHouse(ctx.content, world.get(husband, Settler).jobType)) return 'husbandAway';
  if (world.tryGet(husband, Residence)?.home !== home) return 'livesApart';
  return homeOutOfReach(world, ctx, woman, husband, home);
}

/**
 * What keeps a spouse ashore from walking to `home`'s door: it stands on other land, or on the same land the
 * way is provably closed or its own walk there just failed. Our own rule, so a household split by water or
 * by a wall or its player's forbidden zone is never called home across it; a failed walk is tried again once
 * the settler forgets it (`UNREACHABLE_GOAL_MEMO_TICKS`). A rider aboard a vehicle is waited for instead,
 * until it steps off.
 */
function homeOutOfReach(
  world: World,
  ctx: SystemContext,
  woman: Entity,
  husband: Entity,
  home: Entity,
): ChildOrderBlocker | undefined {
  const terrain = ctx.terrain;
  if (terrain === undefined) return undefined;
  const wifeAt = isAboardVehicle(world, woman) ? undefined : nodeUnder(world, terrain, woman);
  const husbandAt = isAboardVehicle(world, husband) ? undefined : nodeUnder(world, terrain, husband);
  if (wifeAt === undefined && husbandAt === undefined) return undefined;
  const door = interactionNodeId(world, ctx, terrain, home);
  if (door === null) return undefined;
  const homeLand = terrain.componentOf(door);
  if (
    (wifeAt !== undefined && terrain.componentOf(wifeAt) !== homeLand) ||
    (husbandAt !== undefined && terrain.componentOf(husbandAt) !== homeLand)
  )
    return 'homeAcrossWater';
  const shutOut = (e: Entity, at: NodeId | undefined): boolean =>
    at !== undefined &&
    !isInside(world, e, home) &&
    (unreachableCellVeto(world, ctx, terrain, e, at)(door) ||
      zoneBinding(world, ctx.content, terrain, e)?.mayWalk(at, door) === false);
  return shutOut(woman, wifeAt) || shutOut(husband, husbandAt) ? 'homeUnreachable' : undefined;
}

/** Whether `e` is inside `home` or walks a found route to its door. */
function hasWayHome(world: World, ctx: SystemContext, e: Entity, home: Entity): boolean {
  if (isInside(world, e, home)) return true;
  return (
    ctx.terrain !== undefined &&
    world.has(e, PathFollow) &&
    world.tryGet(e, PathRequest)?.failed !== true &&
    world.tryGet(e, MoveGoal)?.cell === interactionNodeId(world, ctx, ctx.terrain, home)
  );
}

/** Drop an order that can never complete, and let its holder out of the house. */
function dropOrder(world: World, woman: Entity): void {
  world.remove(woman, ChildOrder);
  if (!isServedAtHome(world, woman)) stepOut(world, woman);
}

/** A precondition failed: the order persists but nobody is driven. */
function standDown(world: World, woman: Entity, husband: Entity, home: Entity): void {
  leaveHome(world, woman, home);
  leaveHome(world, husband, home);
  world.remove(woman, MakingLove);
}

/** Release `e` from waiting inside `home`, but never mid-sleep, mid-prayer or mid-meal there: this system
 *  runs before the planner, so popping it out each tick would leave it finishing the errand at the door. */
function leaveHome(world: World, e: Entity, home: Entity): void {
  if (isInside(world, e, home) && !isServedAtHome(world, e)) stepOut(world, e);
}

/**
 * Bring `e` to rest inside `home`, true only once it is inside with no need pulling it away. A pressing
 * need goes first: the needs drive runs after this system and outranks the {@link FamilyDuty} fence, so
 * a spouse re-driven home every tick would never reach what it needs.
 */
function ensureInside(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph | undefined,
  e: Entity,
  home: Entity,
): boolean {
  if (isInside(world, e, home)) return !anyNeedPressing(world, ctx, e);
  // A walk home is issued only to a drivable settler with no need pulling it away.
  if (!isDrivable(world, e) || anyNeedPressing(world, ctx, e)) return false;
  enterHome(world, ctx, terrain, e, home);
  return false;
}

/** Walk a drivable `e` to the home's door and step inside; mapless fixtures step in directly (no cells
 *  to walk). */
function enterHome(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph | undefined,
  e: Entity,
  home: Entity,
): void {
  // Shed a workplace rest marker so the walk home is visible; the arrival re-stamps it at the home.
  stepOut(world, e);
  // A clip left on a drivable settler holds nothing (a workshop's craft display), but plays on and
  // slides along the walk unless it is shed with the rest marker.
  removeCurrentAtomic(world, e);
  if (terrain === undefined) {
    stepIn(world, e, home);
    serveOnComingHome(world, ctx, e);
    return;
  }
  const p = world.get(e, Position);
  const hereNode = nodeOfPosition(p.x, p.y);
  const here = terrain.nodeAtClamped(hereNode.hx, hereNode.hy);
  enterBuilding(world, e, home, here, interactionCell(world, ctx, terrain, home, here), () =>
    serveOnComingHome(world, ctx, e),
  );
}

import { hexDistanceBetween } from '@open-northland/data';
import {
  AssistantPractisesTrades,
  Building,
  Carrying,
  HaulingCart,
  IdleSince,
  OrderQueue,
  Position,
  Rider,
  Settler,
  SiteAssignment,
  TrainingOrder,
  UnderConstruction,
} from '../../components/index.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import { type HalfCellNode, nodeOfPosition } from '../../nav/halfcell.js';
import { onErrand } from '../ai-shared/military/errand.js';
import { ownedBuildings, ownedSettlers } from '../ai-shared/seat-roster.js';
import type { SystemContext } from '../context.js';
import { mayPractiseAt, startPractice } from '../orders/education.js';
import { holdsCurrentOrder } from '../orders/queue.js';
import { unclaimedSeats } from '../orders/training-seats.js';
import { experiencePaysIn, isPracticeHouseType, tribePractisesAt } from '../progression/practice.js';
import { settlerTradePercent } from '../progression/raise-limit.js';
import { isScoutJob } from '../readviews/index.js';

/** Assistant decision beats between two practice dispatches of a seat, each sending at most one man, so a
 *  school fills over minutes. Our rule. */
export const PRACTICE_DISPATCH_EVERY_BEATS = 5;
/** The seats of a practice house the assistant leaves free for the player's own orders. Our rule. */
export const PRACTICE_SEATS_KEPT_FREE = 1;
/** How long a worker must have stood idle ({@link IdleSince}) before the assistant counts him as free. Our rule. */
export const PRACTICE_IDLE_TICKS = 30 * TICKS_PER_SECOND;
/** The trade percent from which the assistant sends nobody any more: too little is left to learn faster.
 *  Owner's ruling. */
export const PRACTICE_BELOW_PCT = 50;
/** The assistant takes a man from his work only while fewer people of the seat than this are out practising.
 *  Owner's ruling. */
export const PRACTICE_FROM_WORK_AT_ONCE = 2;

/**
 * The assistant's practice dispatch, for every seat with {@link AssistantPractisesTrades} on: every
 * {@link PRACTICE_DISPATCH_EVERY_BEATS}th beat it sends one owned worker who is {@link practiceWorthwhile} to
 * the practice course of his trade, at an own standing practice house that keeps {@link PRACTICE_SEATS_KEPT_FREE}
 * seats unclaimed after him. A man idle for {@link PRACTICE_IDLE_TICKS} goes before one at work, then the least
 * experienced, the one nearest a house and the lowest id. Never taken: a scout, whose idling is his watch, a
 * crew man of a building site, a man carrying out an order or on an errand, and from work a man with a load in
 * his hands or a cart. Our rule.
 */
export function dispatchPractice(world: World, ctx: SystemContext, beat: number): void {
  if (beat % PRACTICE_DISPATCH_EVERY_BEATS !== 0) return;
  const carriers = world.canonicalQuery(AssistantPractisesTrades);
  const seen = new Set<number>();
  for (const carrier of carriers) {
    const { player } = world.get(carrier, AssistantPractisesTrades);
    if (seen.has(player)) continue; // lowest-id carrier wins (the rules-singleton convention)
    seen.add(player);
    dispatchPracticeOf(world, ctx, player);
  }
}

/** Whether the assistant holds the course worth `e`'s time: he reads below {@link PRACTICE_BELOW_PCT} in the
 *  `jobType` he holds. */
export function practiceWorthwhile(world: World, ctx: SystemContext, e: Entity, jobType: number): boolean {
  return (
    experiencePaysIn(ctx.content, jobType) && settlerTradePercent(world, ctx, e, jobType) < PRACTICE_BELOW_PCT
  );
}

interface PracticeHouse {
  readonly house: Entity;
  readonly buildingType: number;
  readonly at: HalfCellNode;
}

interface PracticePick {
  readonly worker: Entity;
  readonly house: Entity;
  readonly idle: boolean;
  readonly percent: number;
  readonly distance: number;
}

function dispatchPracticeOf(world: World, ctx: SystemContext, player: number): void {
  const houses = openPracticeHouses(world, ctx, player);
  if (houses.length === 0) return;
  const people = ownedSettlers(world, player);
  const mayLeaveWork = practisingAmong(world, people) < PRACTICE_FROM_WORK_AT_ONCE;
  let pick: PracticePick | null = null;
  for (let i = 0; i < people.length; i++) {
    const e = people[i] as Entity;
    // A crew man waiting on a stalled site stays on its crew. A course would throw away the orders and the errand.
    if (world.has(e, SiteAssignment) || world.has(e, OrderQueue)) continue;
    if (onErrand(world, e) || holdsCurrentOrder(world, e)) continue;
    const { tribe, jobType } = world.get(e, Settler);
    if (jobType === null || isScoutJob(ctx.content, jobType)) continue;
    const since = world.tryGet(e, IdleSince)?.since;
    const idle = since !== undefined && ctx.tick - since >= PRACTICE_IDLE_TICKS;
    if (!idle && !(mayLeaveWork && handsFree(world, e))) continue;
    if (pick?.idle === true && !idle) continue;
    if (!practiceWorthwhile(world, ctx, e, jobType)) continue;
    const p = world.tryGet(e, Position);
    if (p === undefined) continue;
    const percent = settlerTradePercent(world, ctx, e, jobType);
    const here = nodeOfPosition(p.x, p.y);
    for (const { house, buildingType, at } of houses) {
      if (!tribePractisesAt(ctx.content, tribe, buildingType)) continue;
      const distance = hexDistanceBetween(here.hx, here.hy, at.hx, at.hy);
      const next = { worker: e, house, idle, percent, distance };
      // People come in ascending id, so a tie keeps the earlier pick.
      if (pick !== null && !goesBefore(next, pick)) continue;
      if (mayPractiseAt(world, ctx, e, house)) pick = next;
    }
  }
  if (pick !== null) startPractice(world, ctx, pick.worker, pick.house);
}

function goesBefore(a: PracticePick, b: PracticePick): boolean {
  if (a.idle !== b.idle) return a.idle;
  return a.percent === b.percent ? a.distance < b.distance : a.percent < b.percent;
}

/** Whether the man has no load to leave: none in his hands, and no cart or ship, whose hold may have one. */
function handsFree(world: World, e: Entity): boolean {
  return !world.has(e, Carrying) && !world.has(e, HaulingCart) && !world.has(e, Rider);
}

function practisingAmong(world: World, people: readonly Entity[]): number {
  let count = 0;
  for (let i = 0; i < people.length; i++)
    if (world.tryGet(people[i] as Entity, TrainingOrder)?.lesson?.kind === 'practice') count++;
  return count;
}

/** The seat's standing practice houses with more than {@link PRACTICE_SEATS_KEPT_FREE} seats unclaimed, in
 *  ascending id. */
function openPracticeHouses(world: World, ctx: SystemContext, player: number): PracticeHouse[] {
  const open: PracticeHouse[] = [];
  const buildings = ownedBuildings(world, player);
  for (let i = 0; i < buildings.length; i++) {
    const house = buildings[i] as Entity;
    if (world.has(house, UnderConstruction)) continue;
    const { buildingType } = world.get(house, Building);
    if (!isPracticeHouseType(ctx.content, buildingType)) continue;
    if (unclaimedSeats(world, ctx, house) <= PRACTICE_SEATS_KEPT_FREE) continue;
    const p = world.tryGet(house, Position);
    if (p !== undefined) open.push({ house, buildingType, at: nodeOfPosition(p.x, p.y) });
  }
  return open;
}

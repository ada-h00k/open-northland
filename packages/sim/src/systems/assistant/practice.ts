import { hexDistanceBetween } from '@open-northland/data';
import {
  AssistantPractisesTrades,
  Building,
  IdleSince,
  learningSlowdownFactor,
  Position,
  Settler,
  SettlerProgress,
  SiteAssignment,
  TrainingOrder,
  UnderConstruction,
} from '../../components/index.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import { type HalfCellNode, nodeOfPosition } from '../../nav/halfcell.js';
import { ownedBuildings, ownedSettlers } from '../ai-shared/seat-roster.js';
import type { SystemContext } from '../context.js';
import { mayPractiseAt, startPractice } from '../orders/education.js';
import { unclaimedSeats } from '../orders/training-seats.js';
import {
  isPracticeHouseType,
  isPractisableTrade,
  practiceSessionGain,
  tribePractisesAt,
} from '../progression/practice.js';
import { anotherSystemOwns } from '../settlers/action-owner.js';

/** Assistant decision beats between two practice dispatches of a seat, each sending at most one man, so a
 *  school fills over minutes. Our rule. */
export const PRACTICE_DISPATCH_EVERY_BEATS = 5;
/** The seats of a practice house the assistant leaves free for the player's own orders. Our rule. */
export const PRACTICE_SEATS_KEPT_FREE = 1;
/** How long a worker must have stood idle ({@link IdleSince}) before the assistant sends him. Our rule. */
export const PRACTICE_IDLE_TICKS = 30 * TICKS_PER_SECOND;

/**
 * The assistant's practice dispatch, for every seat with {@link AssistantPractisesTrades} on: every
 * {@link PRACTICE_DISPATCH_EVERY_BEATS}th beat it sends one owned worker who has stood idle for
 * {@link PRACTICE_IDLE_TICKS} to practise his trade at an own standing practice house that keeps
 * {@link PRACTICE_SEATS_KEPT_FREE} seats unclaimed after him: the largest session gain
 * ({@link practiceSessionGain}) first, then the nearest house, then the lowest id. A crew man of a building
 * site is left on it. He serves one session, as a player's order does, and its gates skip a worker still
 * cooling down from his last. Our rule.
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

interface PracticeHouse {
  readonly house: Entity;
  readonly buildingType: number;
  readonly at: HalfCellNode;
}

interface PracticePick {
  readonly worker: Entity;
  readonly house: Entity;
  readonly gain: number;
  readonly distance: number;
}

function dispatchPracticeOf(world: World, ctx: SystemContext, player: number): void {
  const houses = openPracticeHouses(world, ctx, player);
  if (houses.length === 0) return;
  let pick: PracticePick | null = null;
  const slowdown = learningSlowdownFactor(world);
  const people = ownedSettlers(world, player);
  for (let i = 0; i < people.length; i++) {
    const e = people[i] as Entity;
    const idle = world.tryGet(e, IdleSince);
    if (idle === undefined || ctx.tick - idle.since < PRACTICE_IDLE_TICKS) continue;
    // A crew man waiting on a stalled site stays on its crew.
    if (world.has(e, TrainingOrder) || world.has(e, SiteAssignment) || anotherSystemOwns(world, e)) continue;
    const { tribe, jobType } = world.get(e, Settler);
    if (!isPractisableTrade(ctx.content, jobType)) continue;
    const progress = world.tryGet(e, SettlerProgress) ?? {};
    const gain = practiceSessionGain(ctx.content, tribe, jobType, progress, slowdown);
    if (gain <= 0 || (pick !== null && gain < pick.gain)) continue;
    const p = world.tryGet(e, Position);
    if (p === undefined) continue;
    const here = nodeOfPosition(p.x, p.y);
    for (const { house, buildingType, at } of houses) {
      if (!tribePractisesAt(ctx.content, tribe, buildingType)) continue;
      const distance = hexDistanceBetween(here.hx, here.hy, at.hx, at.hy);
      // People come in ascending id, so a tie keeps the earlier pick.
      if (pick !== null && (gain === pick.gain ? distance >= pick.distance : gain < pick.gain)) continue;
      if (!mayPractiseAt(world, ctx, e, house)) continue;
      pick = { worker: e, house, gain, distance };
    }
  }
  if (pick === null) return;
  startPractice(world, ctx, pick.worker, pick.house);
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

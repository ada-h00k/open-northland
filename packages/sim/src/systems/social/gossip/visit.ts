import { hexDistanceBetween, MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  Chat,
  ChatCooldown,
  ChatSearchRest,
  CurrentAtomic,
  CustomerWait,
  HaulFlag,
  hasMissionBehaviour,
  IdleSince,
  JobAssignment,
  LostWay,
  ownerOf,
  PathRequest,
  Position,
  pullsHaulingCart,
  Residence,
  Resting,
  Rider,
  removeCurrentAtomic,
  VisitRest,
  WorkFlag,
} from '../../../components/index.js';
import type { Fixed } from '../../../core/fixed.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import { nodeOfPosition } from '../../../nav/halfcell.js';
import type { TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { NEED_RESERVE_UNITS, needBar } from '../../lifecycle/needs/scale.js';
import { isTravelling, redirectRoute } from '../../movement/nav-state.js';
import { atomicHoldsSettler } from '../../settlers/atomics/busy.js';
import { anyNeedPressing } from '../../settlers/drives/needs.js';
import { heldIndoors, stepOut } from '../../settlers/indoors.js';
import { entityNode } from '../../spatial/nodes.js';
import { type GossipCandidates, NO_PARTNER } from './candidates.js';
import { endChat } from './drive.js';
import {
  CHAT_PASSING_RETRY_TICKS,
  chatCooldownActive,
  freeForChat,
  mayLeavePastimeChat,
  partnerWay,
  shortOfCompany,
  startChat,
} from './plan.js';

/** The company bar, in need units, under which a merchant would rather call a settler off its work than another
 *  one: three quarters of a bar, so the round he talks is seldom wasted on it. Authored value. */
const VISIT_UNITS = (NEED_RESERVE_UNITS * 3) / 4;
const VISIT_DEFICIT: Fixed = needBar(NEED_RESERVE_UNITS - VISIT_UNITS);

/** How far in half-cell nodes from the market's door the people who visit it may be, one with nothing to do and
 *  one at work, who has to walk back. Authored values, 20 and 10 cells. */
export const VISIT_IDLE_REACH_NODES = 40;
export const VISIT_WORK_REACH_NODES = 20;

/** The longest walk in half-cell nodes a customer makes to the merchant who calls it, the stalls' own length and
 *  the way round a house beside it included, and how far from the merchant its own work and home may lie: both
 *  short of `WALK_RANGE_NODES`, or it would not find back without signposts. Authored values, 22 and 20 cells. */
const VISIT_WALK_NODES = 44;
const VISIT_HOME_NODES = 40;

/** How near in half-cell nodes somebody short of company is who steps up to a merchant with nothing to trade.
 *  Authored value, four cells. */
const COMPANY_REACH_NODES = 8;

/** The nodes of walk by which somebody with nothing to do may be farther off than one at work and still come in
 *  his place, by whether that one is short of company. Authored values, 4 and 10 cells. */
const LONELY_WORKER_NODES = 8;
const BUSY_WORKER_NODES = 20;

/** Ticks before the same settler visits a merchant again, one who had nothing to do and one who left its work
 *  for it, so the talks go round the neighbours and take little of anybody's work. Authored values, three and five
 *  minutes. */
export const VISIT_IDLE_REST_TICKS = 180 * TICKS_PER_SECOND;
export const VISIT_WORK_REST_TICKS = 300 * TICKS_PER_SECOND;

/** Ticks from one deal of a merchant to the next he sees to without having talked to a customer, for want of one.
 *  Authored value, two and a half minutes: merchants nobody visits trade at about half the pace of a busy market. */
const CUSTOMER_WAIT_TICKS = 150 * TICKS_PER_SECOND;

/** `merchant` takes up a deal: his wait for the next customer starts over. */
export function awaitNextCustomer(world: World, tick: number, merchant: Entity): void {
  world.add(merchant, CustomerWait, { until: tick + CUSTOMER_WAIT_TICKS });
}

/** `merchant` has talked to his customer: a deal the house has open is his to see to now. */
export function noteCustomerTalk(world: World, tick: number, merchant: Entity): void {
  world.add(merchant, CustomerWait, { until: tick + CUSTOMER_WAIT_TICKS, talked: true });
}

/** Whom a merchant calls: anybody for the sake of `trade`, and for mere `company` one with nothing to do or one
 *  short of company who passes by. */
export type VisitPurpose = 'trade' | 'company';

/** Whether `cand` is inside the house it works in, waiting there or at a batch that rests until it is back. */
function atWorkIndoors(world: World, cand: Entity): boolean {
  const inside = world.tryGet(cand, Resting)?.at;
  return (
    inside !== undefined &&
    inside === world.tryGet(cand, JobAssignment)?.workplace &&
    !heldIndoors(world, cand) &&
    !atomicHoldsSettler(world, cand)
  );
}

/** Whether `cand` may leave what it does for a visit now. Our rule: whoever strikes a tree, a stone or a site, carries a load
 *  or drives a cart goes on with it, somebody on his way to work turns round, a craftsman leaves his bench and
 *  idle chatter gives way. One a script or a note keeps where it stands is no customer: it would not walk back. */
function mayVisit(world: World, ctx: SystemContext, cand: Entity): boolean {
  const { tick } = ctx;
  if ((world.tryGet(cand, VisitRest)?.until ?? 0) > tick || chatCooldownActive(world, tick, cand))
    return false;
  if (world.has(cand, LostWay) || hasMissionBehaviour(world, cand, MISSION_BEHAVIOUR.DOES_NOT_WORK))
    return false;
  if (world.has(cand, Chat)) return mayLeavePastimeChat(world, tick, cand);
  if (world.has(cand, Rider) || pullsHaulingCart(world, cand)) return false;
  if (world.tryGet(cand, PathRequest)?.failed === true) return false;
  if (!freeForChat(world, tick, cand) || anyNeedPressing(world, ctx, cand)) return false;
  if (world.has(cand, Resting)) return atWorkIndoors(world, cand);
  // One at work outdoors who stands still is between two strokes.
  return !world.has(cand, CurrentAtomic) && (world.has(cand, IdleSince) || isTravelling(world, cand));
}

/** Whether `cand`'s workplace, flag and home are all near enough to `(hx, hy)` for it to walk back there. */
function findsBack(world: World, cand: Entity, hx: number, hy: number): boolean {
  const posts = [
    world.tryGet(cand, JobAssignment)?.workplace,
    (world.tryGet(cand, WorkFlag) ?? world.tryGet(cand, HaulFlag))?.flag,
    world.tryGet(cand, Residence)?.home,
  ];
  return posts.every((post) => {
    const p = post === undefined ? undefined : world.tryGet(post, Position);
    if (p === undefined) return true;
    const at = nodeOfPosition(p.x, p.y);
    return hexDistanceBetween(hx, hy, at.hx, at.hy) <= VISIT_HOME_NODES;
  });
}

/**
 * Find the `merchant` with his spot at the stalls on `(hx, hy)` his next customer and send that one on its way
 * there: the nearest settler of his side near his house's `door` with nothing to do, or sooner one at work close
 * by, first of all one short of company. His `colleagues` are left to their own customers. False when nobody is there to come. Our own rule: people walk up
 * to the stalls of themselves, and the merchants never leave them for a talk.
 */
export function callCustomer(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  merchant: Entity,
  hx: number,
  hy: number,
  door: { readonly x: number; readonly y: number },
  candidates: GossipCandidates,
  colleagues: readonly Entity[],
  purpose: VisitPurpose,
): boolean {
  const { tick } = ctx;
  const owner = ownerOf(world, merchant);
  const rest = world.tryGet(merchant, ChatSearchRest);
  if (owner === undefined || (rest !== undefined && rest.until > tick)) return false;
  const way = partnerWay(world, ctx, hx, hy, VISIT_WALK_NODES);
  const isIdle = (cand: Entity): boolean => world.has(cand, IdleSince) && !isTravelling(world, cand);
  const priceOf = (cand: Entity, dist: number, toBeat: number, x: number, y: number): number => {
    if (way.least(dist, x, y) > toBeat || ownerOf(world, cand) !== owner) return NO_PARTNER;
    const off = hexDistanceBetween(door.x, door.y, x, y);
    if (off > VISIT_IDLE_REACH_NODES || colleagues.includes(cand)) return NO_PARTNER;
    if (!mayVisit(world, ctx, cand) || !findsBack(world, cand, hx, hy)) return NO_PARTNER;
    const walk = way.to(dist, x, y);
    if (walk > VISIT_WALK_NODES) return NO_PARTNER;
    if (isIdle(cand)) return walk;
    const lonely = shortOfCompany(world, ctx, cand, VISIT_DEFICIT);
    if (purpose === 'company')
      return lonely && walk <= COMPANY_REACH_NODES && !world.has(cand, Resting) ? walk : NO_PARTNER;
    if (off > VISIT_WORK_REACH_NODES) return NO_PARTNER;
    return walk + (lonely ? LONELY_WORKER_NODES : BUSY_WORKER_NODES);
  };
  const budget = VISIT_WALK_NODES + BUSY_WORKER_NODES;
  const found = candidates.ensure().cheapest(hx, hy, 0, way.span, budget, priceOf);
  if (found === null) {
    world.add(merchant, ChatSearchRest, { until: tick + CHAT_PASSING_RETRY_TICKS });
    return false;
  }
  const idles = isIdle(found);
  const rests = idles ? VISIT_IDLE_REST_TICKS : VISIT_WORK_REST_TICKS;
  const from = idles ? entityNode(world, terrain, found) : undefined;
  if (world.has(found, Chat)) {
    // Its old partner goes into the breather; it goes straight along.
    endChat(world, tick, found);
    world.remove(found, ChatCooldown);
  }
  if (world.has(found, Resting)) {
    stepOut(world, found);
    removeCurrentAtomic(world, found);
  }
  startChat(world, merchant, found, 'visit');
  const p = world.get(merchant, Position);
  const at = nodeOfPosition(p.x, p.y);
  if (at.hx !== hx || at.hy !== hy) redirectRoute(world, merchant, terrain.nodeAt(hx, hy));
  world.add(found, VisitRest, from === undefined ? { until: tick + rests } : { until: tick + rests, from });
  awaitNextCustomer(world, tick, merchant);
  return true;
}

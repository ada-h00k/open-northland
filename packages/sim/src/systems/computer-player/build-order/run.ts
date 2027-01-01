import {
  aiControlEntity,
  type BuildLineId,
  BuildOrderPause,
  playerPlacementTribes,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import type { World } from '../../../ecs/world.js';
import { everyBuildingOf, homeBuildings } from '../../ai-shared/home-roster.js';
import { anchorNodeOf } from '../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../context.js';
import { seatBaseOf } from '../base.js';
import { computerProfileOf } from '../difficulty.js';
import { replaceMissingBase } from './base-replacement.js';
import { coverageCommand, housingCommand } from './commands.js';
import type { BuildDecision } from './decision.js';
import { grassReserved } from './ground/grass-reserve.js';
import { keepGroundPlan } from './ground/ground-plan.js';
import { type OpenLane, openLanes } from './lanes.js';
import { LineWalk } from './line-walk.js';
import { countOpenSites, laneHasSite, lineSites } from './open-sites.js';
import type { BuildOrder, LineStatuses } from './order/entries.js';
import { seatBuildOrder } from './order/seat-order.js';
import { constructionSites, homesAheadOfLine, waitsOnFreeSite } from './site-budget.js';
import { seatFoodFailing } from './steps/food-first.js';
import { daughtersBlocked, type HousingGate, housingGate } from './steps/housing.js';
import { decisionMemo } from './steps/memo.js';
import { holdsNamedPaper, paperedOpening } from './steps/papers.js';
import { keyedStatuses, StalledSearches } from './steps/stalled-searches.js';
import { lineStatuses } from './steps/status.js';
import { goodsMadeBy } from './supply/bill-sources.js';
import { homeStoreLift } from './supply/store-lift.js';
import { starvedUpgrade } from './supply/upgrade-supply.js';
import { type Siege, seatSiege } from './towers/siege.js';
import { atUnlockPending, neverWithoutMissing, TURN } from './turns.js';

/**
 * Runs the order's lines side by side. Each line acts on its first unmet step ({@link LineWalk}), so a razed
 * building is re-placed, after `REBUILD_DELAY_TICKS`, before any step of its line the seat has not reached
 * yet; a line never waits for another. A free construction site goes to the first line with a ready step in
 * its turn ({@link LineWalk.turns}), the order's priority within each turn, one command a decision. A placed
 * site meets its step at once, so up to the clock's `sitePace` sites go up side by side, each line within its
 * lookahead of its own oldest unfinished step, and one more for an earned workshop.
 *
 * A lane step a line has reached runs beside the lines ({@link openLanes}) while unmet and not held: it takes
 * one of those sites for itself, a tower ring more while the lines keep one, and leaves the lines the rest
 * ({@link lineSites}), so a tower ring with no room left stalls nothing. The sites that stand beyond the
 * clock's are counted by {@link countOpenSites}. Builders are never pinned to a site; the builder drive picks
 * its own.
 *
 * Three rules keep a site from rising under the enemy's bows only to be knocked down again, and a razed building from
 * being re-placed into the same fire ({@link seatSiege}): nothing is placed or upgraded while the seat is under
 * attack; no spot inside an enemy fighter's reach is ever picked, a tower garrison's included, since a garrison never
 * raids; and a razed building's step waits `REBUILD_DELAY_TICKS` from the last decision that saw the attack. Only a
 * lost barracks is re-placed at once, still outside the enemy's reach. The engine's own contested-ground rule, which
 * every seat shares, is narrower than the second and adds nothing here.
 */
export function runBuildOrder(
  world: World,
  ctx: SystemContext,
  player: number,
  fullOrder: BuildOrder,
): readonly PlayerCommand[] {
  const terrain = ctx.terrain;
  if (terrain === undefined) return [];
  const profile = computerProfileOf(world, player);
  const order = seatBuildOrder(world, ctx, player, fullOrder, profile);
  const owned = homeBuildings(world, ctx, player);
  const base = seatBaseOf(world, ctx, player);
  const sites = constructionSites(world, ctx, owned);
  if (base === null) return replaceMissingBase(world, ctx, terrain, player, owned, sites);
  // An upgrade that waits on a good only it could make would hold its site, and every line whose bill
  // needs that good, for good: it is called off so the workshop makes the good again.
  const starved = starvedUpgrade(world, ctx, player, owned, sites);
  if (starved !== null) return [{ kind: 'cancelUpgrade', building: starved }];
  const memo = decisionMemo();
  let knownStatuses: LineStatuses | undefined;
  const statusesNow = (): LineStatuses =>
    (knownStatuses ??= lineStatuses(world, ctx, player, owned, order, memo));
  const carrier = aiControlEntity(world, player);
  const started = (command: PlayerCommand): readonly PlayerCommand[] => {
    if (carrier !== null && world.has(carrier, BuildOrderPause)) world.remove(carrier, BuildOrderPause);
    return [command];
  };
  if (holdsNamedPaper(world, player)) {
    const papered = paperedOpening(world, ctx, terrain, player, owned, base, order, statusesNow());
    if (papered !== null) return started(papered);
  }
  const open = countOpenSites(world, ctx, player, owned, sites, order, profile);
  // A step placed at its unlock goes up over the pace; a profile's free-site pause still holds it.
  const unlockDue = atUnlockPending(world, ctx, player, order, owned);
  const drillMissing = neverWithoutMissing(world, ctx, player, order, owned);
  const waits =
    (!unlockDue && open.full) || (!open.paceTaken && waitsOnFreeSite(world, carrier, profile, ctx.tick));
  if (waits && !drillMissing) return [];

  // Scanned once the order has something to do: an idle decision never walks the map's people.
  let siege: Siege | undefined;
  const siegeOf = (): Siege => (siege ??= seatSiege(world, ctx, terrain, player, owned));
  // A warehouse below the top tier goes up to it ahead of the steps, on one of the pace's sites.
  const storeLift = (): PlayerCommand | null => {
    const lift = open.paceTaken ? null : homeStoreLift(world, ctx, player, owned, base);
    return lift === null || siegeOf().attacked ? null : lift;
  };
  const lift = drillMissing ? null : storeLift();
  if (lift !== null) return started(lift);
  const anchor = anchorNodeOf(world, base);
  if (anchor === null) return [];

  const statuses = statusesNow();
  let madeGoods: ReadonlySet<number> | undefined;
  const made = (): ReadonlySet<number> =>
    (madeGoods ??= goodsMadeBy(world, ctx, everyBuildingOf(world, player)));
  const underFire = () => siegeOf().underFire;
  const tribe = playerPlacementTribes(world, player)?.[0];
  let decision: BuildDecision | null = null;
  if (tribe !== undefined) {
    const reserveGrass = grassReserved(ctx, terrain, anchor, tribe, order, statuses);
    decision = { world, ctx, terrain, player, owned, anchor, tribe, underFire, reserveGrass, made };
    keepGroundPlan(decision, order, statuses);
  }
  const searches = new StalledSearches(world, player, keyedStatuses(order, statuses));
  const walk = new LineWalk({
    world,
    ctx,
    terrain,
    player,
    owned,
    sites,
    order,
    statuses,
    memo,
    searches,
    made,
    decision,
  });
  if (drillMissing) {
    const command = walk.neverWithoutCommand();
    if (command !== null) return started(command);
  }
  if (waits) return [];
  const passedLift = drillMissing ? storeLift() : null;
  if (passedLift !== null) return started(passedLift);
  let gate: HousingGate | undefined;
  const gateOf = (): HousingGate => (gate ??= housingGate(world, ctx, player, owned));
  const lanes = openLanes(
    world,
    ctx,
    walk.lines,
    statuses,
    sites,
    (line, step) => walk.passedOver(line, step),
    () => gateOf() === 'early' || homesAheadOfLine(profile),
  );
  const ofLines = lineSites(lanes, open, (lane) => walk.laneWorks(lane));

  walk.advanceMetLines();
  const foodFailing = seatFoodFailing(world, ctx, player, owned);
  const turns = walk.turns(foodFailing);
  if (unlockDue) {
    if (!siegeOf().attacked) {
      const command = walk.atUnlockCommand();
      if (command !== null) return started(command);
    }
    if (open.full) return [];
  }
  // A seat whose food production is missing gives its food turn, and a step already due, the free site
  // ahead of the lanes too, so a tower ring or a home never takes it first; under attack the lines hold.
  const tried = new Set<BuildLineId>();
  const paced = ofLines.own > 0;
  const foodTurn = foodFailing || turns.some((next) => next.turn === TURN.food);
  if (foodTurn && !siegeOf().attacked) {
    for (const next of turns) {
      if (next.turn > TURN.food) break;
      if (open.paceTaken && !(walk.takesExtraSite(next) && open.earnedOpen)) continue;
      tried.add(next.line.id);
      const command = walk.lineCommand(next.line, paced);
      if (command !== null) return started(command);
    }
  }

  /** Whether `lane` has work, a site to put it on, and nothing left to wait for. */
  const laneReady = (lane: OpenLane): boolean => {
    if (!walk.laneWorks(lane) || !laneHasSite(world, ctx, player, lane, open)) return false;
    if (searches.waits(lane.line, lane.step, ctx.tick)) return false;
    if (lane.entry.kind !== 'housing') return walk.sourced(lane.entry);
    if (gateOf() === 'closed') return false;
    // Ahead of its place in the line, the lane takes a site only while the daughters are blocked.
    return !lane.early || daughtersBlocked(world, ctx, player, owned, lane.entry);
  };
  for (const lane of lanes) {
    if (decision === null || !laneReady(lane)) continue;
    if (siegeOf().attacked) return [];
    const { entry } = lane;
    const placed =
      entry.kind === 'housing' ? housingCommand(decision, entry) : coverageCommand(decision, entry);
    searches.searched(lane.line, lane.step, ctx.tick, placed !== null, false);
    if (placed === null) continue;
    const command = walk.papered(placed, entry);
    // A home beside the workshops' sites is none of those the pause is for.
    return entry.kind === 'housing' && homesAheadOfLine(profile) ? [command] : started(command);
  }

  const linesFull = ofLines.own >= ofLines.cap;
  if (linesFull && !open.earnedOpen) return [];
  if (walk.hasWork() && siegeOf().attacked) {
    walk.holdRebuilds();
    return [];
  }
  const earnedOnly = open.paceTaken || linesFull;
  for (const next of turns) {
    if ((earnedOnly && !walk.takesExtraSite(next)) || tried.has(next.line.id)) continue;
    const command = walk.lineCommand(next.line, paced);
    if (command !== null) return started(command);
  }
  return [];
}

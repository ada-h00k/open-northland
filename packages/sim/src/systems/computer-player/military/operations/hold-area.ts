import { hexDistanceBetween, type MapAiTask } from '@open-northland/data';
import {
  computerControllerRuns,
  diplomacyStance,
  isMachinePlayer,
  MAX_PLAYERS,
  mapBriefOf,
} from '../../../../components/index.js';
import { isPlayerDead } from '../../../../components/match.js';
import { TICKS_PER_SECOND } from '../../../../core/loop.js';
import type { World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import { NO_COMPONENT, type TerrainGraph } from '../../../../nav/terrain/index.js';
import { holdAreaOf, onFortGround } from '../../../ai-shared/hold-ground.js';
import { everySettlerOf } from '../../../ai-shared/home-roster.js';
import { TOWER_POST_STRENGTH } from '../../../ai-shared/military/census.js';
import type { SystemContext } from '../../../context.js';
import { fogHides, playerSeesNode } from '../../../vision/gates.js';
import {
  believedFighterPoints,
  believedTowerPosts,
  lastFighterSighting,
} from '../../knowledge/intel/index.js';
import type { IntentArea } from '../../knowledge/map-intent/index.js';
import { believedDefendingPoints, knownDefendingPoints } from '../enemy-strength.js';
import { nodeOfEntity, visibleEnemyFighters, visibleFriendFighters } from './raid-target.js';

// What a hold reads about its area: which area the map rewards the seat for holding, the reachable spot in
// it, and the strength the seat believes holds it, from its own sight and memory only.

/** How far past an area's range a seat's start may lie and still count as the area's guardian, whose
 *  whole believed army defends it (authored): diamentowa_dolina's centre seat stands its market 7 map
 *  points from the centre and its towers up to 20, against a range of 13. */
const HOLD_GUARD_MARGIN_POINTS = 10;
/** How far past an area's range an enemy fighter the seat sees counts as contesting it (authored: about a
 *  soldier's sight, so a band inside notices an army walking in). */
export const HOLD_WATCH_MARGIN_POINTS = 12;

const SECONDS_PER_MINUTE = 60;

/** The node within `area` on `land` nearest its centre, ties to the lower row then column; null when no
 *  node of the area lies on that land. Scans the area's square once. */
export function postOf(terrain: TerrainGraph, area: IntentArea, land: number): HalfCellNode | null {
  if (land === NO_COMPONENT) return null;
  const { hx, hy } = area.point;
  let best: HalfCellNode | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let y = Math.max(0, hy - area.range); y <= Math.min(terrain.height - 1, hy + area.range); y++) {
    for (let x = Math.max(0, hx - area.range); x <= Math.min(terrain.width - 1, hx + area.range); x++) {
      const distance = hexDistanceBetween(hx, hy, x, y);
      if (distance > area.range || distance >= bestDistance) continue;
      const node = terrain.nodeAt(x, y);
      if (!terrain.isWalkable(node) || terrain.componentOf(node) !== land) continue;
      best = { hx: x, hy: y };
      bestDistance = distance;
    }
  }
  return best;
}

/** Whether `at` lies within `area`, by the script's own measure. */
export function insideArea(area: IntentArea, at: HalfCellNode): boolean {
  return hexDistance(at, area.point) <= area.range;
}

/** How long the seat still reckons with an enemy it last saw at the area and sees no more (authored): two
 *  walks across a large map, by when he has gone on, grown or fallen. His points age meanwhile as the intel
 *  ages them. */
const HOLD_MEMORY_TICKS = 10 * SECONDS_PER_MINUTE * TICKS_PER_SECOND;

/**
 * The points of the strongest side `seat` believes at `area`, allies counted together: sides that war on each
 * other there wear each other down, so a band need beat only the one that is left. Counted are the enemies it
 * sees within {@link HOLD_WATCH_MARGIN_POINTS} of the area, one it sees no man of there but last saw there
 * within {@link HOLD_MEMORY_TICKS} as it remembers him, the men it last saw posted in towers there, weighed as
 * strongly as the wave launch weighs them, and for an enemy whose start lies in the area
 * ({@link HOLD_GUARD_MARGIN_POINTS}) his whole army as the seat believes it, or only what it sees of it once
 * the guard is broken (`guardBroken`).
 * Approximation: a guardian's men away from the area still count. An enemy the seat knows nothing of adds
 * nothing ({@link unseenGuardian}). Costs the enemies' fighters and the seat's memory.
 */
export function believedAreaDefence(
  world: World,
  ctx: SystemContext,
  seat: number,
  area: IntentArea,
  guardBroken: boolean,
): number {
  const guardians = guardBroken ? NO_SEATS : areaGuardians(world, area);
  const sides = new Sides(world);
  const reach = { point: area.point, range: area.range + HOLD_WATCH_MARGIN_POINTS };
  const seen = pointsSeen(world, ctx, seat, reach);
  for (let other = 0; other < MAX_PLAYERS; other++) {
    if (other === seat || diplomacyStance(world, seat, other) !== 'enemy') continue;
    if (guardians.has(other)) sides.count(other, believedDefendingPoints(world, ctx, seat, other, 0));
    else sides.count(other, seen.get(other) ?? rememberedAtArea(world, ctx, seat, other, area));
  }
  for (const b of believedTowerPosts(world, seat)) {
    if (!guardians.has(b.owner) && onFortGround(area, b))
      sides.count(b.owner, b.postedPoints * TOWER_POST_STRENGTH);
  }
  return sides.strongest();
}

/**
 * The points a seat below hard believes hold `area`: every enemy fighter it sees within
 * {@link HOLD_WATCH_MARGIN_POINTS} of it added up, and for a guardian of the area his whole army as the seat
 * believes it. It reckons with nobody it sees no more. Costs the enemies' fighters.
 */
export function sightedAreaDefence(world: World, ctx: SystemContext, seat: number, area: IntentArea): number {
  const guardians = areaGuardians(world, area);
  let points = 0;
  for (const guardian of guardians)
    if (guardian !== seat && diplomacyStance(world, seat, guardian) === 'enemy')
      points += believedDefendingPoints(world, ctx, seat, guardian, 0);
  const watched = { point: area.point, range: area.range + HOLD_WATCH_MARGIN_POINTS };
  for (const [owner, seen] of pointsSeen(world, ctx, seat, watched))
    if (!guardians.has(owner)) points += seen;
  return points;
}

/** Whether a friend of `seat` holds `area` as far as the seat sees: one of his people inside it and no
 *  enemy fighter. Relations are read live. Costs the friends' people and the enemies' fighters. */
export function friendHoldsArea(world: World, ctx: SystemContext, seat: number, area: IntentArea): boolean {
  if (pointsSeen(world, ctx, seat, area).size > 0) return false;
  for (let other = 0; other < MAX_PLAYERS; other++) {
    if (other === seat || diplomacyStance(world, seat, other) !== 'friend') continue;
    const inside = everySettlerOf(world, other).some((e) => {
      const at = nodeOfEntity(world, e);
      return at !== null && insideArea(area, at) && playerSeesNode(ctx.fog, seat, at.hx, at.hy);
    });
    if (inside) return true;
  }
  return false;
}

/** The points of the strongest side `seat` sees standing in `area`, allies counted together. */
export function strongestSideSeen(world: World, ctx: SystemContext, seat: number, area: IntentArea): number {
  const sides = new Sides(world);
  for (const [owner, points] of pointsSeen(world, ctx, seat, area)) sides.count(owner, points);
  return sides.strongest();
}

/** The points of the friends' men `seat` sees in `area`: they hold it together, since a friend's win is the
 *  seat's own. */
export function friendPointsIn(world: World, ctx: SystemContext, seat: number, area: IntentArea): number {
  let points = 0;
  for (const f of visibleFriendFighters(world, ctx, seat)) if (insideArea(area, f.at)) points += f.points;
  return points;
}

/** The points of the enemy fighters `seat` sees in `area`, per owner. */
function pointsSeen(world: World, ctx: SystemContext, seat: number, area: IntentArea): Map<number, number> {
  const seen = new Map<number, number>();
  for (const f of visibleEnemyFighters(world, ctx, seat))
    if (insideArea(area, f.at)) seen.set(f.owner, (seen.get(f.owner) ?? 0) + f.points);
  return seen;
}

/** Points added up per side, a player joining the first side whose first player he is no enemy of. */
class Sides {
  private readonly sides: { readonly lead: number; points: number }[] = [];
  constructor(private readonly world: World) {}

  count(owner: number, points: number): void {
    const side = this.sides.find((s) => diplomacyStance(this.world, s.lead, owner) !== 'enemy');
    if (side === undefined) this.sides.push({ lead: owner, points });
    else side.points += points;
  }

  strongest(): number {
    return this.sides.reduce((most, side) => Math.max(most, side.points), 0);
  }
}

/** The points `seat` remembers of `other`'s fighters while it last saw them at `area`, lately
 *  ({@link HOLD_MEMORY_TICKS}); 0 otherwise. */
function rememberedAtArea(
  world: World,
  ctx: SystemContext,
  seat: number,
  other: number,
  area: IntentArea,
): number {
  const brief = mapBriefOf(world);
  const last = lastFighterSighting(world, seat, other);
  if (brief === null || last === null || ctx.tick - last.seenAt > HOLD_MEMORY_TICKS) return 0;
  // The zone most of them stood in, by its middle: a zone is about as wide as the area.
  const middle = {
    hx: Math.floor(((last.zone % brief.zonesWide) + 0.5) * brief.zoneNodes),
    hy: Math.floor((Math.floor(last.zone / brief.zonesWide) + 0.5) * brief.zoneNodes),
  };
  if (hexDistance(middle, area.point) > area.range + HOLD_WATCH_MARGIN_POINTS) return 0;
  return believedFighterPoints(world, seat, other, ctx.tick) ?? 0;
}

/** Whether a guardian of `area` the seat fights still lives whose men the seat has never seen: it knows from
 *  the map that somebody stands there, not how strong he is. */
export function unseenGuardian(world: World, ctx: SystemContext, seat: number, area: IntentArea): boolean {
  if (!fogHides(ctx.fog)) return false;
  for (const guardian of areaGuardians(world, area)) {
    if (guardian === seat || isPlayerDead(world, guardian)) continue;
    if (diplomacyStance(world, seat, guardian) !== 'enemy') continue;
    if (knownDefendingPoints(world, ctx, seat, guardian) === null) return true;
  }
  return false;
}

/** The seats whose start, by the map brief, lies within {@link HOLD_GUARD_MARGIN_POINTS} of `area`. */
function areaGuardians(world: World, area: IntentArea): ReadonlySet<number> {
  const guardians = new Set<number>();
  const reach = area.range + HOLD_GUARD_MARGIN_POINTS;
  for (const start of mapBriefOf(world)?.seats ?? []) {
    const near = (at: HalfCellNode) => hexDistance(at, area.point) <= reach;
    if (near(start) || start.buildings.some(near)) guardians.add(start.player);
  }
  return guardians;
}

/** The map-AI tasks that send a band away from home. */
const LEAVING_TASKS: ReadonlySet<MapAiTask['kind']> = new Set([
  'attack',
  'attackPlayer',
  'patrol',
  'landing',
]);

/**
 * The guardians of the area `seat` wins by holding that never leave it: map-AI seats no computer player
 * runs whose map program names no task that sends a band out. A human guardian may walk anywhere, so he
 * never stays. Such a seat threatens a band in the area, never the seat's home.
 */
export function stayingGuardians(world: World, ctx: SystemContext, seat: number): ReadonlySet<number> {
  const area = holdAreaOf(world, ctx, seat);
  if (area === null) return NO_SEATS;
  const staying = new Set<number>();
  for (const guardian of areaGuardians(world, area)) {
    if (!isMachinePlayer(world, guardian) || computerControllerRuns(world, guardian)) continue;
    const program = ctx.mapAiScript?.find((s) => s.player === guardian);
    if (program?.tasks.some((task) => LEAVING_TASKS.has(task.kind))) continue;
    staying.add(guardian);
  }
  return staying;
}

const NO_SEATS: ReadonlySet<number> = new Set();

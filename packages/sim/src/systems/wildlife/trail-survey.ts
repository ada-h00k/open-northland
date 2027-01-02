import { HUNTER_WORK_FLAG_RADIUS, TrailGround } from '../../components/index.js';
import { TICKS_PER_MINUTE } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import { hexRingHx, hexRingHy, hexRingLength } from '../../nav/halfcell.js';
import { enteredCost } from '../../nav/range-search.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import type { SystemContext } from '../context.js';
import { interactionCellOf } from '../footprint/interaction.js';
import { walkLengthsFrom } from '../signposts/index.js';
import { hexNodeDistance } from '../spatial/metric.js';
import { buildingSectors, type SectorGrid } from './building-sectors.js';

// Where the hunters of a hunters' house set their signs (our rule): out past the town, a walk away that does
// not wind round a river or a cliff. The numbers are authored.

/** How near and how far (map points) from the house's door its hunters set their signs with open ground all
 *  round. */
export const TRAIL_NEAREST_NODES = 24;
export const TRAIL_FARTHEST_NODES = 38;
/** Ground this far (map points) from every player's buildings is wild: a sign there is worth its full share,
 *  and where enough of it lies near the house its hunters go nowhere else. */
export const WILD_GROUND_NODES = 20;
/** What a sign right beside a building is worth, in percent of one on wild ground; it grows evenly between. */
export const TOWN_SIGN_PCT = 40;
/** Signs keep at least this far (map points) from every player's buildings. */
export const TRAIL_BUILDING_CLEARANCE_NODES = 9;
/** The same where the town has left too little such ground within {@link SURVEY_BANDS}: the gaps between
 *  houses. */
export const TOWN_GAP_CLEARANCE_NODES = 3;
/** The rings searched, each only when the ones before it left fewer than {@link ENOUGH_SPOTS}: a town grown
 *  round the house sends its hunters farther, never home for good. */
const SURVEY_BANDS = [
  { near: TRAIL_NEAREST_NODES, far: TRAIL_FARTHEST_NODES },
  { near: 42, far: 58 },
  { near: 62, far: 78 },
] as const;
const ENOUGH_SPOTS = 6;
/** The rings a band is sampled on lie this far apart, and each at this many bearings. */
const SURVEY_RING_STEP_NODES = 5;
const SURVEY_BEARINGS = 24;
const SURVEY_PERIOD_TICKS = TICKS_PER_MINUTE;
/** How far (map points) from where it was found an animal roams, and so how far past the outermost spot its
 *  hunters go after it. */
export const GAME_LEASH_NODES = 12;

const PERCENT = 100;

/** What a sign on `node` is worth, in percent of one on wild ground. */
export function signWorthPct(world: World, terrain: TerrainGraph, node: NodeId): number {
  const x = terrain.xOf(node);
  const y = terrain.yOf(node);
  const gap = buildingSectors(world, terrain).nearestWithin(x, y, WILD_GROUND_NODES) ?? WILD_GROUND_NODES;
  return TOWN_SIGN_PCT + Math.floor(((PERCENT - TOWN_SIGN_PCT) * gap) / WILD_GROUND_NODES);
}

/** The longest walk, in steps, to a spot `range` map points away that is not a detour. */
function walkCap(range: number): number {
  return Math.floor((3 * range) / 2) + TRAIL_BUILDING_CLEARANCE_NODES;
}

/** Visit the ring `range` map points round `(x, y)` at that many even `bearings`, but for the nodes off the map. */
export function forEachBearing(
  terrain: TerrainGraph,
  x: number,
  y: number,
  range: number,
  bearings: number,
  visit: (hx: number, hy: number, range: number) => void,
): void {
  const length = hexRingLength(range);
  for (let bearing = 0; bearing < bearings; bearing++) {
    const step = Math.floor((bearing * length) / bearings);
    const hx = hexRingHx(x, y, range, step);
    const hy = hexRingHy(y, range, step);
    if (terrain.inBounds(hx, hy)) visit(hx, hy, range);
  }
}

/** How far (map points) round a sign the ground is the same land, so that no track runs out on the water. */
const SIGN_LAND_NODES = 2;

/** Whether `(hx, hy)` lies far enough from water and cliffs for a sign. */
export function onFirmGround(terrain: TerrainGraph, hx: number, hy: number): boolean {
  const land = terrain.componentOf(terrain.nodeAt(hx, hy));
  for (let step = 0; step < hexRingLength(SIGN_LAND_NODES); step++) {
    const x = hexRingHx(hx, hy, SIGN_LAND_NODES, step);
    const y = hexRingHy(hy, SIGN_LAND_NODES, step);
    if (!terrain.inBounds(x, y) || terrain.componentOf(terrain.nodeAt(x, y)) !== land) return false;
  }
  return true;
}

/** How much of the ground a hunters' house at a spot would send its hunters to is wild, in percent, water,
 *  cliffs and other land left out: what its survey would find were `buildings` all there are, but for the walks
 *  there. For one search: a node asked about once is remembered, since the rings of near spots share most. */
export function wildGround(terrain: TerrainGraph, buildings: SectorGrid): (x: number, y: number) => number {
  const wildAt = new Map<NodeId, boolean>();
  const isWild = (node: NodeId, hx: number, hy: number): boolean => {
    let wild = wildAt.get(node);
    if (wild === undefined) {
      wild = !buildings.anyWithin(hx, hy, WILD_GROUND_NODES);
      wildAt.set(node, wild);
    }
    return wild;
  };
  return (x, y) => wildPctRound(terrain, isWild, x, y);
}

function wildPctRound(
  terrain: TerrainGraph,
  isWild: (node: NodeId, hx: number, hy: number) => boolean,
  x: number,
  y: number,
): number {
  const land = terrain.componentOf(terrain.nodeAt(x, y));
  let ground = 0;
  let wild = 0;
  const count = (hx: number, hy: number): void => {
    const node = terrain.nodeAt(hx, hy);
    if (terrain.componentOf(node) !== land) return;
    ground++;
    if (isWild(node, hx, hy)) wild++;
  };
  for (let range = TRAIL_NEAREST_NODES; range <= TRAIL_FARTHEST_NODES; range += SURVEY_RING_STEP_NODES)
    forEachBearing(terrain, x, y, range, SURVEY_BEARINGS, count);
  return ground === 0 ? 0 : Math.floor((PERCENT * wild) / ground);
}

/** Whether a walk of no more than {@link walkCap} leads from where `ring` is centred to a node of it, which
 *  lies on the map. */
type InWalk = (hx: number, hy: number, range: number) => boolean;

function walksFrom(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  center: NodeId,
  far: number,
): InWalk {
  const x = terrain.xOf(center);
  const y = terrain.yOf(center);
  const costs = walkLengthsFrom(world, ctx.content, terrain, x, y, walkCap(far));
  return (hx, hy, range) => costs !== null && enteredCost(costs, hx, hy) <= walkCap(range);
}

/** Look over the ground round `house` again when its last survey has run out. */
export function surveyTrailGround(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  house: Entity,
): void {
  if (ctx.tick < (world.tryGet(house, TrailGround)?.surveyAt ?? 0)) return;
  world.add(house, TrailGround, {
    ...groundRound(world, ctx, terrain, house),
    surveyAt: ctx.tick + SURVEY_PERIOD_TICKS,
  });
}

interface SurveyedGround {
  spots: NodeId[];
  reach: number;
}

/** A node a short walk leads to from where a {@link Ring} is centred: how far (map points) it lies from there, and
 *  how far from the nearest player's building, {@link WILD_GROUND_NODES} at the most. */
export interface OpenNode {
  readonly node: NodeId;
  readonly range: number;
  readonly gap: number;
}

/** The nodes of firm ground `ring` is sampled at that a short walk leads to from its centre. */
export function openNodes(world: World, ctx: SystemContext, terrain: TerrainGraph, ring: Ring): OpenNode[] {
  const inWalk = walksFrom(world, ctx, terrain, ring.center, ring.far);
  const sectors = buildingSectors(world, terrain);
  const x = terrain.xOf(ring.center);
  const y = terrain.yOf(ring.center);
  const nodes: OpenNode[] = [];
  const keepOpen = (hx: number, hy: number, range: number): void => {
    if (!inWalk(hx, hy, range) || !onFirmGround(terrain, hx, hy)) return;
    const gap = sectors.nearestWithin(hx, hy, WILD_GROUND_NODES) ?? WILD_GROUND_NODES;
    nodes.push({ node: terrain.nodeAt(hx, hy), range, gap });
  };
  for (let range = ring.near; range <= ring.far; range += SURVEY_RING_STEP_NODES)
    forEachBearing(terrain, x, y, range, SURVEY_BEARINGS, keepOpen);
  return nodes;
}

function groundRound(world: World, ctx: SystemContext, terrain: TerrainGraph, house: Entity): SurveyedGround {
  const door = interactionCellOf(world, ctx, terrain, house);
  if (door === null) return { spots: [], reach: HUNTER_WORK_FLAG_RADIUS };
  /** The nodes of band `index`, asked for once. */
  const sampled: OpenNode[][] = [];
  const bandNodes = (index: number): readonly OpenNode[] => {
    const band = SURVEY_BANDS[index];
    if (band === undefined) return [];
    sampled[index] ??= openNodes(world, ctx, terrain, { center: door, ...band });
    return sampled[index];
  };
  /** The nodes of the first `bands` bands that stand `clearance` off every building. */
  const clearOf = (clearance: number, bands: number): SurveyedGround => {
    const ground: SurveyedGround = { spots: [], reach: HUNTER_WORK_FLAG_RADIUS };
    for (let index = 0; index < bands; index++) {
      for (const { node, range, gap } of bandNodes(index)) {
        if (gap < clearance) continue;
        ground.spots.push(node);
        ground.reach = Math.max(ground.reach, range + GAME_LEASH_NODES);
      }
    }
    return ground;
  };
  const wild = clearOf(WILD_GROUND_NODES, 1);
  if (wild.spots.length >= ENOUGH_SPOTS) return wild;
  for (let bands = 1; bands <= SURVEY_BANDS.length; bands++) {
    const clear = clearOf(TRAIL_BUILDING_CLEARANCE_NODES, bands);
    if (clear.spots.length >= ENOUGH_SPOTS) return clear;
  }
  return clearOf(TOWN_GAP_CLEARANCE_NODES, SURVEY_BANDS.length);
}

/** How far (map points) from a flag of his own, which stands in for the house, a hunter sets his signs: near it
 *  while that leaves enough ground clear of buildings, else anywhere on the flag's ground. */
const FLAG_NEAREST_NODES = 5;
const FLAG_TRAIL_NODES = 20;

/** The spots for the signs of a hunter whose own flag stands on `flag`, out to `far` map points from it. */
export function flagSpots(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  flag: NodeId,
  far: number,
): NodeId[] {
  const clearOf = (nodes: readonly OpenNode[], clearance: number): NodeId[] =>
    nodes.filter(({ gap }) => gap >= clearance).map(({ node }) => node);
  const ringTo = (out: number): Ring => ({ center: flag, near: FLAG_NEAREST_NODES, far: Math.min(out, far) });
  const beside = clearOf(
    openNodes(world, ctx, terrain, ringTo(FLAG_TRAIL_NODES)),
    TRAIL_BUILDING_CLEARANCE_NODES,
  );
  if (beside.length >= ENOUGH_SPOTS) return beside;
  const whole = openNodes(world, ctx, terrain, ringTo(far));
  const clear = clearOf(whole, TRAIL_BUILDING_CLEARANCE_NODES);
  return clear.length >= ENOUGH_SPOTS ? clear : clearOf(whole, TOWN_GAP_CLEARANCE_NODES);
}

/** The ring `near` to `far` map points round `center`. */
export interface Ring {
  readonly center: NodeId;
  readonly near: number;
  readonly far: number;
}

/** The `spots` that lie in `ring`, a short walk from its centre. */
export function spotsIn(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  ring: Ring,
  spots: readonly NodeId[],
): NodeId[] {
  const range = (node: NodeId): number => hexNodeDistance(terrain, ring.center, node);
  const near = spots.filter((node) => range(node) >= ring.near && range(node) <= ring.far);
  if (near.length === 0) return near;
  const inWalk = walksFrom(world, ctx, terrain, ring.center, ring.far);
  return near.filter((node) => inWalk(terrain.xOf(node), terrain.yOf(node), range(node)));
}

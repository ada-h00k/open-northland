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
import { buildingSectors } from './building-sectors.js';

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

/** How far (map points) round a sign the ground is the same land, so that no track runs out on the water. */
const SIGN_LAND_NODES = 2;

function onFirmGround(terrain: TerrainGraph, hx: number, hy: number): boolean {
  const land = terrain.componentOf(terrain.nodeAt(hx, hy));
  for (let step = 0; step < hexRingLength(SIGN_LAND_NODES); step++) {
    const x = hexRingHx(hx, hy, SIGN_LAND_NODES, step);
    const y = hexRingHy(hy, SIGN_LAND_NODES, step);
    if (!terrain.inBounds(x, y) || terrain.componentOf(terrain.nodeAt(x, y)) !== land) return false;
  }
  return true;
}

/** How much of the ground a hunters' house at `(x, y)` would send its hunters to is wild, in percent, water,
 *  cliffs and other land left out: what its survey would find, but for the walks there. */
export function wildGroundPct(world: World, terrain: TerrainGraph, x: number, y: number): number {
  const sectors = buildingSectors(world, terrain);
  const land = terrain.componentOf(terrain.nodeAt(x, y));
  let ground = 0;
  let wild = 0;
  for (let range = TRAIL_NEAREST_NODES; range <= TRAIL_FARTHEST_NODES; range += SURVEY_RING_STEP_NODES) {
    const length = hexRingLength(range);
    for (let bearing = 0; bearing < SURVEY_BEARINGS; bearing++) {
      const step = Math.floor((bearing * length) / SURVEY_BEARINGS);
      const hx = hexRingHx(x, y, range, step);
      const hy = hexRingHy(y, range, step);
      if (!terrain.inBounds(hx, hy) || terrain.componentOf(terrain.nodeAt(hx, hy)) !== land) continue;
      ground++;
      if (!sectors.anyWithin(hx, hy, WILD_GROUND_NODES)) wild++;
    }
  }
  return ground === 0 ? 0 : Math.floor((PERCENT * wild) / ground);
}

/** Whether a walk of no more than {@link walkCap} leads from where `ring` is centred to a node of it. */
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
  return (hx, hy, range) =>
    costs !== null && terrain.inBounds(hx, hy) && enteredCost(costs, hx, hy) <= walkCap(range);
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

function groundRound(world: World, ctx: SystemContext, terrain: TerrainGraph, house: Entity): SurveyedGround {
  const door = interactionCellOf(world, ctx, terrain, house);
  if (door === null) return { spots: [], reach: HUNTER_WORK_FLAG_RADIUS };
  const sectors = buildingSectors(world, terrain);
  const x = terrain.xOf(door);
  const y = terrain.yOf(door);
  /** The nodes of band `index` a walk leads to, asked for once. */
  const walked: { readonly node: NodeId; readonly range: number }[][] = [];
  const bandNodes = (index: number): readonly { readonly node: NodeId; readonly range: number }[] => {
    const held = walked[index];
    const band = SURVEY_BANDS[index];
    if (held !== undefined || band === undefined) return held ?? [];
    const inWalk = walksFrom(world, ctx, terrain, door, band.far);
    const nodes: { readonly node: NodeId; readonly range: number }[] = [];
    for (let range = band.near; range <= band.far; range += SURVEY_RING_STEP_NODES) {
      const length = hexRingLength(range);
      for (let bearing = 0; bearing < SURVEY_BEARINGS; bearing++) {
        const step = Math.floor((bearing * length) / SURVEY_BEARINGS);
        const hx = hexRingHx(x, y, range, step);
        const hy = hexRingHy(y, range, step);
        if (inWalk(hx, hy, range) && onFirmGround(terrain, hx, hy))
          nodes.push({ node: terrain.nodeAt(hx, hy), range });
      }
    }
    walked[index] = nodes;
    return nodes;
  };
  /** The nodes of the first `bands` bands that stand `clearance` off every building. */
  const clearOf = (clearance: number, bands: number): SurveyedGround => {
    const ground: SurveyedGround = { spots: [], reach: HUNTER_WORK_FLAG_RADIUS };
    for (let index = 0; index < bands; index++) {
      for (const { node, range } of bandNodes(index)) {
        if (sectors.anyWithin(terrain.xOf(node), terrain.yOf(node), clearance)) continue;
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

/** The spots tried for one trail or one animal; with none open the next look tries again. */
const SPOT_TRIES = 12;

/** A node drawn from `ring` that a short walk leads to from its centre, `clearance` off every building, and
 *  `admits` takes; null when none of the {@link SPOT_TRIES} drawn is one. */
export function openSpot(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  ring: Ring,
  clearance: number,
  admits: (node: NodeId) => boolean,
): NodeId | null {
  const inWalk = walksFrom(world, ctx, terrain, ring.center, ring.far);
  const sectors = buildingSectors(world, terrain);
  const x = terrain.xOf(ring.center);
  const y = terrain.yOf(ring.center);
  for (let i = 0; i < SPOT_TRIES; i++) {
    const range = ring.near + ctx.rng.int(ring.far - ring.near + 1);
    const step = ctx.rng.int(hexRingLength(range));
    const hx = hexRingHx(x, y, range, step);
    const hy = hexRingHy(y, range, step);
    if (!inWalk(hx, hy, range) || sectors.anyWithin(hx, hy, clearance)) continue;
    if (!onFirmGround(terrain, hx, hy)) continue;
    const node = terrain.nodeAt(hx, hy);
    if (admits(node)) return node;
  }
  return null;
}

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

// Where the hunters of a hunters' house look for game (our rule): out past the town, a walk away that does not
// wind round a river or a cliff. The numbers are authored.

/** How near and how far (map points) from the house's door its hunters look for trails with open ground all
 *  round. */
export const TRAIL_NEAREST_NODES = 24;
export const TRAIL_FARTHEST_NODES = 38;
/** Trails run at least this far (map points) from every player's buildings. */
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
/** How far (map points) from where it was found drawn game roams, and so how far past the outermost spot its
 *  hunters go after it. */
export const GAME_LEASH_NODES = 12;

const PERCENT = 100;

/** The longest walk, in steps, to a spot `range` map points away that is not a detour. */
function walkCap(range: number): number {
  return Math.floor((3 * range) / 2) + TRAIL_BUILDING_CLEARANCE_NODES;
}

/** How much of the ground a hunters' house at `(x, y)` would send its hunters to is clear of buildings, in
 *  percent, water, cliffs and other land left out: what its survey would find, but for the walks there. */
export function clearGroundPct(world: World, terrain: TerrainGraph, x: number, y: number): number {
  const sectors = buildingSectors(world, terrain);
  const land = terrain.componentOf(terrain.nodeAt(x, y));
  let ground = 0;
  let clear = 0;
  for (let range = TRAIL_NEAREST_NODES; range <= TRAIL_FARTHEST_NODES; range += SURVEY_RING_STEP_NODES) {
    const length = hexRingLength(range);
    for (let bearing = 0; bearing < SURVEY_BEARINGS; bearing++) {
      const step = Math.floor((bearing * length) / SURVEY_BEARINGS);
      const hx = hexRingHx(x, y, range, step);
      const hy = hexRingHy(y, range, step);
      if (!terrain.inBounds(hx, hy) || terrain.componentOf(terrain.nodeAt(hx, hy)) !== land) continue;
      ground++;
      if (!sectors.anyWithin(hx, hy, TRAIL_BUILDING_CLEARANCE_NODES)) clear++;
    }
  }
  return ground === 0 ? 0 : Math.floor((PERCENT * clear) / ground);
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
  clearPct: number;
}

function groundRound(world: World, ctx: SystemContext, terrain: TerrainGraph, house: Entity): SurveyedGround {
  const ground = {
    spots: [] as NodeId[],
    reach: HUNTER_WORK_FLAG_RADIUS,
    clearPct: PERCENT,
  };
  const door = interactionCellOf(world, ctx, terrain, house);
  if (door === null) return ground;
  const sectors = buildingSectors(world, terrain);
  const x = terrain.xOf(door);
  const y = terrain.yOf(door);
  /** Take the nodes of ring `range` a walk leads to that stand `clearance` off every building; answers how
   *  many a walk leads to. */
  const takeRing = (inWalk: InWalk, range: number, clearance: number): number => {
    let reached = 0;
    const length = hexRingLength(range);
    for (let bearing = 0; bearing < SURVEY_BEARINGS; bearing++) {
      const step = Math.floor((bearing * length) / SURVEY_BEARINGS);
      const hx = hexRingHx(x, y, range, step);
      const hy = hexRingHy(y, range, step);
      if (!inWalk(hx, hy, range)) continue;
      reached++;
      if (sectors.anyWithin(hx, hy, clearance)) continue;
      ground.spots.push(terrain.nodeAt(hx, hy));
      ground.reach = Math.max(ground.reach, range + GAME_LEASH_NODES);
    }
    return reached;
  };
  let inWalk: InWalk = () => false;
  for (const band of SURVEY_BANDS) {
    inWalk = walksFrom(world, ctx, terrain, door, band.far);
    let reached = 0;
    for (let range = band.near; range <= band.far; range += SURVEY_RING_STEP_NODES)
      reached += takeRing(inWalk, range, TRAIL_BUILDING_CLEARANCE_NODES);
    if (band === SURVEY_BANDS[0] && reached > 0)
      ground.clearPct = Math.floor((PERCENT * ground.spots.length) / reached);
    if (ground.spots.length >= ENOUGH_SPOTS) return ground;
  }
  // The few spots found lie in the gaps too.
  ground.spots = [];
  for (const band of SURVEY_BANDS)
    for (let range = band.near; range <= band.far; range += SURVEY_RING_STEP_NODES)
      takeRing(inWalk, range, TOWN_GAP_CLEARANCE_NODES);
  return ground;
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
    const node = terrain.nodeAt(hx, hy);
    if (admits(node)) return node;
  }
  return null;
}

import { ANIMAL_FLAG, type HouseGame } from '@open-northland/data';
import { DrawnGame, GameDraw, ownerOf, Position, Settler, WildHabitat } from '../../components/index.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import { hexRingHx, hexRingHy, hexRingLength, positionOfNode } from '../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import type { System, SystemContext } from '../context.js';
import { finishedHouseGame } from '../economy/house-game.js';
import { slowedTicks } from '../economy/work-slowdown.js';
import { dynamicBlockOverlay, routeRegions } from '../footprint/index.js';
import { interactionCellOf } from '../footprint/interaction.js';
import { houseRoster } from '../readviews/finished-houses.js';
import { animalHitpoints, isHunterJob } from '../readviews/index.js';
import { settleWildRange, stampAnimalBody, stampAnimalFlags } from '../spawn/animals.js';
import { assignedWorkers } from '../stores/assigned-workers.js';
import { buildingSectors } from './building-sectors.js';

// The game a hunters' house draws (our rule, not the original's). The numbers a balance pass moves are the
// house's own (`HouseGame`); the ground below is authored so a hunter has a walk to his prey and the game
// keeps off the streets.

/** How near and how far (map points) from the house's door its game comes out. */
export const GAME_NEAREST_NODES = 16;
export const GAME_FARTHEST_NODES = 28;
/** The game comes out at least this far (map points) from every player's buildings, so a house in the
 *  middle of a town draws none and one at its edge does. */
export const GAME_BUILDING_CLEARANCE_NODES = 9;
/** How far (map points) from where it came out drawn game roams. */
const GAME_LEASH_NODES = 12;
/** The spots tried for one animal; with none open it comes the next time round. */
const GAME_SPOT_TRIES = 12;

const PERCENT = 100;

const hunterHouses = houseRoster(
  'hunterHouses',
  (world, ctx, e) => finishedHouseGame(world, ctx, e) !== undefined,
);

/**
 * Once per game second, each hunters' house with a hunter posted moves toward the next animal its ground
 * draws. All such houses of one player share his game: every further hunter among them adds less
 * ({@link drawPct}), and a house gets the part its own hunters are of them all, so more houses bring ever
 * less to each. A house whose game waits undisturbed draws no more of it.
 */
export const houseGameSystem: System = (world, ctx) => {
  // Caught up every tick, so a busy tick's building writes never pile past the feed's limit.
  const houses = hunterHouses(world, ctx);
  const { terrain } = ctx;
  if (terrain === undefined || houses.length === 0 || ctx.tick % TICKS_PER_SECOND !== 0) return;

  const hunters = new Map<number, number>();
  for (const house of houses) {
    const owner = ownerOf(world, house);
    if (owner !== undefined) hunters.set(owner, (hunters.get(owner) ?? 0) + huntersAt(world, ctx, house));
  }
  const waiting = new Map<Entity, number>();
  for (const e of world.query(DrawnGame)) {
    const { house } = world.get(e, DrawnGame);
    waiting.set(house, (waiting.get(house) ?? 0) + 1);
  }
  for (const house of houses) {
    const game = finishedHouseGame(world, ctx, house);
    const posted = huntersAt(world, ctx, house);
    const all = hunters.get(ownerOf(world, house) ?? -1) ?? 0;
    if (game === undefined || posted === 0 || all === 0) continue;
    if ((waiting.get(house) ?? 0) >= posted * game.waitingPerHunter) continue;
    const gained = Math.floor((TICKS_PER_SECOND * drawPct(game, all) * posted) / all);
    const due = slowedTicks(world, game.ticksPerAnimal) * PERCENT;
    const progress = Math.min(due, (world.tryGet(house, GameDraw)?.progress ?? 0) + gained);
    const came = progress >= due && drawAnimal(world, ctx, terrain, house, game);
    world.add(house, GameDraw, { progress: came ? 0 : progress, shut: progress >= due && !came });
  }
};

/** How fast the game comes to a player with `hunters` at his hunters' houses, in percent of one hunter's. */
export function drawPct(game: HouseGame, hunters: number): number {
  let pct = 0;
  for (let i = 0; i < hunters && i < game.hunterSharePct.length; i++) pct += game.hunterSharePct[i] ?? 0;
  return pct;
}

function huntersAt(world: World, ctx: SystemContext, house: Entity): number {
  let count = 0;
  for (const e of assignedWorkers(world, house)) {
    if (isHunterJob(ctx.content, world.tryGet(e, Settler)?.jobType ?? null)) count++;
  }
  return count;
}

/** Bring one grown animal out on open ground around `house`; false when no spot tried is open. It never
 *  breeds and stays about where it came out. */
function drawAnimal(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  house: Entity,
  game: HouseGame,
): boolean {
  const tribe = game.tribes[ctx.rng.int(game.tribes.length)];
  const hitpoints = tribe === undefined ? null : animalHitpoints(ctx.content, tribe);
  const spot = gameSpot(world, ctx, terrain, house);
  if (tribe === undefined || hitpoints === null || hitpoints <= 0 || spot === null) return false;
  const e = world.create();
  world.add(e, Position, positionOfNode(terrain.xOf(spot), terrain.yOf(spot)));
  stampAnimalBody(world, ctx, e, tribe, hitpoints);
  stampAnimalFlags(world, e, ANIMAL_FLAG.NEVER_BREEDS);
  settleWildRange(world, ctx, e, new Set<NodeId>());
  world.mut(e, WildHabitat).leash = GAME_LEASH_NODES;
  world.add(e, DrawnGame, { house });
  return true;
}

/** An open node around `house` its hunters can walk to and no building stands near, or null when none of
 *  the {@link GAME_SPOT_TRIES} drawn is one. */
function gameSpot(world: World, ctx: SystemContext, terrain: TerrainGraph, house: Entity): NodeId | null {
  const door = interactionCellOf(world, ctx, terrain, house);
  if (door === null) return null;
  const blocked = dynamicBlockOverlay(world, ctx, terrain);
  const regions = routeRegions(world, ctx, terrain);
  const sectors = buildingSectors(world, terrain);
  const x = terrain.xOf(door);
  const y = terrain.yOf(door);
  for (let i = 0; i < GAME_SPOT_TRIES; i++) {
    const range = GAME_NEAREST_NODES + ctx.rng.int(GAME_FARTHEST_NODES - GAME_NEAREST_NODES + 1);
    const step = ctx.rng.int(hexRingLength(range));
    const hx = hexRingHx(x, y, range, step);
    const hy = hexRingHy(y, range, step);
    if (!terrain.inBounds(hx, hy)) continue;
    const node = terrain.nodeAt(hx, hy);
    if (!terrain.isWalkable(node) || blocked.has(node)) continue;
    if (terrain.componentOf(node) !== terrain.componentOf(door) || regions.unroutable(door, node)) continue;
    if (sectors.anyWithin(hx, hy, GAME_BUILDING_CLEARANCE_NODES)) continue;
    return node;
  }
  return null;
}

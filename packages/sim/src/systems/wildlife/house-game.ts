import { ANIMAL_FLAG, type HouseGame } from '@open-northland/data';
import {
  DrawnGame,
  GameDraw,
  GameTrail,
  ownerOf,
  Position,
  Settler,
  WildHabitat,
} from '../../components/index.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import { hexRingHx, hexRingHy, hexRingLength, positionOfNode } from '../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import { groundDistance, huntingGround } from '../conflict/hunting/index.js';
import type { System, SystemContext } from '../context.js';
import { finishedHouseGame, hunterHouseOf } from '../economy/house-game.js';
import { liveFlagOf } from '../economy/work-flag.js';
import { slowedTicks } from '../economy/work-slowdown.js';
import { dynamicBlockOverlay, routeRegions } from '../footprint/index.js';
import { interactionCellOf } from '../footprint/interaction.js';
import { houseRoster } from '../readviews/finished-houses.js';
import { animalHitpoints, isHunterJob } from '../readviews/index.js';
import { entityNode } from '../spatial/nodes.js';
import { settleWildRange, stampAnimalBody, stampAnimalFlags } from '../spawn/animals.js';
import { assignedWorkers } from '../stores/assigned-workers.js';
import { buildingSectors } from './building-sectors.js';

// The game a hunters' house draws (our rule, not the original's). The numbers a balance pass moves are the
// house's own (`HouseGame`); the ground below is authored so a hunter has a walk to his prey and the game
// keeps off the streets.

/** How near and how far (map points) from the house's door its hunters look for trails. */
export const TRAIL_NEAREST_NODES = 24;
export const TRAIL_FARTHEST_NODES = 38;
/** How far (map points) from a flag of his own, which stands in for the door, a hunter looks for them. */
const FLAG_TRAIL_NODES = 20;
/** Trails run at least this far (map points) from every player's buildings, so a house in the middle of a
 *  town finds none and one at its edge does. */
export const TRAIL_BUILDING_CLEARANCE_NODES = 9;
/** How near and how far (map points) from the hunter on its trail an animal is found. */
const GAME_NEAREST_NODES = 9;
const GAME_FARTHEST_NODES = 14;
/** How far (map points) from where it was found drawn game roams. */
const GAME_LEASH_NODES = 12;
/** The spots tried for one trail or one animal; with none open the next look tries again. */
const SPOT_TRIES = 12;

const PERCENT = 100;

const hunterHouses = houseRoster(
  'hunterHouses',
  (world, ctx, e) => finishedHouseGame(world, ctx, e) !== undefined,
);

/**
 * Once per game second, each hunters' house with a hunter posted moves toward the next animal, which stays
 * out of sight until a hunter on the trail finds it ({@link findGame}). All such houses of one player share
 * his game: every further hunter among them adds less ({@link drawPct}), and a house gets the part its own
 * hunters are of them all, so more houses bring ever less to each.
 */
export const houseGameSystem: System = (world, ctx) => {
  // Caught up every tick, so a busy tick's building writes never pile past the feed's limit.
  const houses = hunterHouses(world, ctx);
  const { terrain } = ctx;
  if (terrain === undefined || houses.length === 0 || ctx.tick % TICKS_PER_SECOND !== 0) return;

  const hunters = new Map<number, number>();
  const grounds = new Map<Entity, readonly HuntingGround[]>();
  for (const house of houses) {
    const own = groundsOf(world, ctx, terrain, house);
    grounds.set(house, own);
    const owner = ownerOf(world, house);
    if (owner !== undefined) hunters.set(owner, (hunters.get(owner) ?? 0) + own.length);
  }
  const waiting = new Map<Entity, number>();
  for (const e of world.query(DrawnGame)) {
    const { house } = world.get(e, DrawnGame);
    // One that strayed where none of them hunts any more is lost to the house.
    const at = entityNode(world, terrain, e);
    if (grounds.get(house)?.some((ground) => liesIn(terrain, ground, at)) === true)
      waiting.set(house, (waiting.get(house) ?? 0) + 1);
  }
  for (const house of houses) {
    const game = finishedHouseGame(world, ctx, house);
    const posted = grounds.get(house)?.length ?? 0;
    const all = hunters.get(ownerOf(world, house) ?? -1) ?? 0;
    if (game === undefined || posted === 0 || all === 0) continue;
    const before = world.tryGet(house, GameDraw)?.progress ?? 0;
    const gained = Math.floor((TICKS_PER_SECOND * drawPct(game, all) * posted) / all);
    const room = Math.max(0, posted * game.waitingPerHunter - (waiting.get(house) ?? 0));
    const progress = Math.min(room * animalDue(world, game), before + gained);
    if (progress !== before) world.add(house, GameDraw, { progress });
  }
};

type HuntingGround = NonNullable<ReturnType<typeof huntingGround>>;

function liesIn(terrain: TerrainGraph, ground: HuntingGround, node: NodeId): boolean {
  return groundDistance(terrain, ground.anchorCell, node) <= ground.radius;
}

/** The {@link GameDraw} progress one animal takes. */
function animalDue(world: World, game: HouseGame): number {
  return slowedTicks(world, game.ticksPerAnimal) * PERCENT;
}

/** How fast the game comes to a player with `hunters` at his hunters' houses, in percent of one hunter's. */
export function drawPct(game: HouseGame, hunters: number): number {
  let pct = 0;
  for (let i = 0; i < hunters && i < game.hunterSharePct.length; i++) pct += game.hunterSharePct[i] ?? 0;
  return pct;
}

/** The ground each hunter posted at `house` hunts, one apiece. */
function groundsOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  house: Entity,
): readonly HuntingGround[] {
  const grounds: HuntingGround[] = [];
  for (const e of assignedWorkers(world, house)) {
    if (!isHunterJob(ctx.content, world.tryGet(e, Settler)?.jobType ?? null)) continue;
    const ground = huntingGround(world, terrain, e);
    if (ground !== null) grounds.push(ground);
  }
  return grounds;
}

/** The ground a hunter looks for trails in: the ring `near` to `far` map points round `center`. */
export interface TrailGround {
  readonly center: NodeId;
  readonly near: number;
  readonly far: number;
}

/** Where `hunter` of `house` looks for trails: round the flag he was given, else out past the town round the
 *  house's door; null for a house without one. */
export function trailGround(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  house: Entity,
  hunter: Entity,
): TrailGround | null {
  const flag = liveFlagOf(world, hunter);
  if (flag !== undefined) {
    const center = entityNode(world, terrain, flag.flag);
    return { center, near: 0, far: Math.min(FLAG_TRAIL_NODES, flag.radius) };
  }
  const center = interactionCellOf(world, ctx, terrain, house);
  if (center === null) return null;
  return { center, near: TRAIL_NEAREST_NODES, far: TRAIL_FARTHEST_NODES };
}

/**
 * The end of `hunter`'s look at a trail: with an animal of his house's due, it is found a bowshot away, and
 * its draw starts on the next one. Without one the trail was cold.
 */
export function findGame(world: World, ctx: SystemContext, hunter: Entity): void {
  world.remove(hunter, GameTrail);
  const { terrain } = ctx;
  const house = hunterHouseOf(world, ctx, hunter);
  const game = house === null ? undefined : finishedHouseGame(world, ctx, house);
  if (terrain === undefined || house === null || game === undefined) return;
  const progress = world.tryGet(house, GameDraw)?.progress ?? 0;
  const due = animalDue(world, game);
  const ground = huntingGround(world, terrain, hunter);
  if (progress < due || ground === null) return;
  const here = entityNode(world, terrain, hunter);
  const found = { center: here, near: GAME_NEAREST_NODES, far: GAME_FARTHEST_NODES };
  // Far enough inside his ground that its roaming cannot take it out.
  const inner = { ...ground, radius: ground.radius - GAME_LEASH_NODES };
  const spot = openSpot(world, ctx, terrain, found, here, (node) => liesIn(terrain, inner, node));
  if (spot !== null && standGame(world, ctx, terrain, house, game, spot))
    world.add(house, GameDraw, { progress: progress - due });
}

/** Stand one grown animal of the house's game on `spot`. It never breeds and stays about there. */
function standGame(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  house: Entity,
  game: HouseGame,
  spot: NodeId,
): boolean {
  const tribe = game.tribes[ctx.rng.int(game.tribes.length)];
  const hitpoints = tribe === undefined ? null : animalHitpoints(ctx.content, tribe);
  if (tribe === undefined || hitpoints === null || hitpoints <= 0) return false;
  const e = world.create();
  world.add(e, Position, positionOfNode(terrain.xOf(spot), terrain.yOf(spot)));
  stampAnimalBody(world, ctx, e, tribe, hitpoints);
  stampAnimalFlags(world, e, ANIMAL_FLAG.NEVER_BREEDS);
  settleWildRange(world, ctx, e, new Set<NodeId>());
  world.mut(e, WildHabitat).leash = GAME_LEASH_NODES;
  world.add(e, DrawnGame, { house });
  return true;
}

/** An open node in `ring` that a walk from `from` reaches, `admits` takes and no building stands near, or
 *  null when none of the {@link SPOT_TRIES} drawn is one. */
export function openSpot(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  ring: Pick<TrailGround, 'center' | 'near' | 'far'>,
  from: NodeId,
  admits: (node: NodeId) => boolean,
): NodeId | null {
  const blocked = dynamicBlockOverlay(world, ctx, terrain);
  const regions = routeRegions(world, ctx, terrain);
  const sectors = buildingSectors(world, terrain);
  const x = terrain.xOf(ring.center);
  const y = terrain.yOf(ring.center);
  for (let i = 0; i < SPOT_TRIES; i++) {
    const range = ring.near + ctx.rng.int(ring.far - ring.near + 1);
    const step = ctx.rng.int(hexRingLength(range));
    const hx = hexRingHx(x, y, range, step);
    const hy = hexRingHy(y, range, step);
    if (!terrain.inBounds(hx, hy)) continue;
    const node = terrain.nodeAt(hx, hy);
    if (!terrain.isWalkable(node) || blocked.has(node)) continue;
    if (terrain.componentOf(node) !== terrain.componentOf(from) || regions.unroutable(from, node)) continue;
    if (sectors.anyWithin(hx, hy, TRAIL_BUILDING_CLEARANCE_NODES)) continue;
    if (admits(node)) return node;
  }
  return null;
}

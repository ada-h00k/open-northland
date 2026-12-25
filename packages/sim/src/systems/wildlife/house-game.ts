import { ANIMAL_FLAG, type HouseGame } from '@open-northland/data';
import {
  DrawnGame,
  GameDraw,
  GameTrail,
  ownerOf,
  Position,
  Settler,
  TrailGround,
  WildHabitat,
} from '../../components/index.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import { positionOfNode } from '../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import { groundDistance, huntingGround, preyInReach } from '../conflict/hunting/index.js';
import type { System, SystemContext } from '../context.js';
import { finishedHouseGame, hunterHouseOf } from '../economy/house-game.js';
import { liveFlagOf } from '../economy/work-flag.js';
import { slowedTicks } from '../economy/work-slowdown.js';
import { houseRoster } from '../readviews/finished-houses.js';
import { animalHitpoints, isHunterJob } from '../readviews/index.js';
import { entityNode } from '../spatial/nodes.js';
import { settleWildRange, stampAnimalBody, stampAnimalFlags } from '../spawn/animals.js';
import { assignedWorkers } from '../stores/assigned-workers.js';
import {
  GAME_LEASH_NODES,
  openSpot,
  surveyTrailGround,
  TOWN_GAP_CLEARANCE_NODES,
  TRAIL_BUILDING_CLEARANCE_NODES,
} from './trail-survey.js';

// The game a hunters' house draws (our rule, not the original's). The numbers a balance pass moves are the
// house's own (`HouseGame`); the ground below is authored so a hunter has a walk to his prey and the game
// keeps off the streets.

/** How near and how far (map points) from the hunter on its trail an animal is found. */
const GAME_NEAREST_NODES = 9;
const GAME_FARTHEST_NODES = 14;
/** The game comes at its full pace while this share of the ground near the house, in percent, is clear of
 *  buildings; it slows with less, down to {@link TOWN_PACE_PCT} in the middle of a town. */
export const CLEAR_GROUND_PCT = 50;
export const TOWN_PACE_PCT = 60;

const PERCENT = 100;

const hunterHouses = houseRoster(
  'hunterHouses',
  (world, ctx, e) => finishedHouseGame(world, ctx, e) !== undefined,
);

/**
 * Once per game second, each hunter posted at a hunters' house moves toward his next animal, which stays out of
 * sight until he finds it on the trail ({@link findGame}). All such hunters of one player share his game: every
 * further one adds less ({@link drawPct}), and each has the same part of it, so none goes empty-handed while
 * another has all the luck.
 */
export const houseGameSystem: System = (world, ctx) => {
  // Caught up every tick, so a busy tick's building writes never pile past the feed's limit.
  const houses = hunterHouses(world, ctx);
  const { terrain } = ctx;
  if (terrain === undefined || houses.length === 0 || ctx.tick % TICKS_PER_SECOND !== 0) return;

  const hunters = new Map<number, number>();
  const posts: { readonly game: HouseGame; readonly grounds: readonly HunterGround[] }[] = [];
  for (const house of houses) {
    const game = finishedHouseGame(world, ctx, house);
    if (game === undefined) continue;
    const grounds = groundsOf(world, ctx, terrain, house);
    if (grounds.length > 0) surveyTrailGround(world, ctx, terrain, house);
    posts.push({ game, grounds });
    const owner = ownerOf(world, house) ?? NO_OWNER;
    hunters.set(owner, (hunters.get(owner) ?? 0) + grounds.length);
  }
  const found = new Map<Entity, Entity[]>();
  for (const e of world.query(DrawnGame)) {
    const { hunter } = world.get(e, DrawnGame);
    const own = found.get(hunter);
    if (own === undefined) found.set(hunter, [e]);
    else own.push(e);
  }
  for (const { game, grounds } of posts) {
    for (const ground of grounds) {
      const { hunter } = ground;
      const all = hunters.get(ownerOf(world, hunter) ?? NO_OWNER) ?? grounds.length;
      const before = world.tryGet(hunter, GameDraw)?.progress ?? 0;
      const gained = Math.floor((TICKS_PER_SECOND * drawPct(game, all) * ground.pacePct) / (all * PERCENT));
      const waiting = waitingGame(world, ctx, terrain, ground, found.get(hunter) ?? []);
      const room = Math.max(0, game.waitingPerHunter - waiting);
      const progress = Math.min(room * animalDue(world, game), before + gained);
      if (progress !== before) world.add(hunter, GameDraw, { progress });
    }
  }
};

/** How many of `animals` its hunter can still go after. One that strayed out of his ground, or to where no way
 *  leads, is lost to him. */
function waitingGame(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  ground: HunterGround,
  animals: readonly Entity[],
): number {
  if (animals.length === 0) return 0;
  const { hunter } = ground;
  const job = world.tryGet(hunter, Settler)?.jobType ?? null;
  const reaches = preyInReach(world, ctx, terrain, hunter, entityNode(world, terrain, hunter), job);
  return animals.filter((e) => liesIn(terrain, ground, entityNode(world, terrain, e)) && reaches(e)).length;
}

type HuntingGround = NonNullable<ReturnType<typeof huntingGround>>;
/** One hunter's ground and the pace, in percent, the game comes to him there. */
type HunterGround = HuntingGround & { readonly hunter: Entity; readonly pacePct: number };

function liesIn(terrain: TerrainGraph, ground: HuntingGround, node: NodeId): boolean {
  return groundDistance(terrain, ground.anchorCell, node) <= ground.radius;
}

/** Stands for the player of a house nobody owns. */
const NO_OWNER = -1;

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
): readonly HunterGround[] {
  const grounds: HunterGround[] = [];
  const clearPct = world.tryGet(house, TrailGround)?.clearPct;
  const homePace = clearPct === undefined ? PERCENT : gamePacePct(clearPct);
  for (const e of assignedWorkers(world, house)) {
    if (!isHunterJob(ctx.content, world.tryGet(e, Settler)?.jobType ?? null)) continue;
    const ground = huntingGround(world, terrain, e);
    // The game by a flag of his own does not mind the town.
    if (ground !== null)
      grounds.push({
        ...ground,
        hunter: e,
        pacePct: liveFlagOf(world, e) === undefined ? homePace : PERCENT,
      });
  }
  return grounds;
}

/** The pace, in percent, the game comes to a house with `clearPct` of the ground near it clear. */
export function gamePacePct(clearPct: number): number {
  const clear = Math.min(clearPct, CLEAR_GROUND_PCT);
  return TOWN_PACE_PCT + Math.floor(((PERCENT - TOWN_PACE_PCT) * clear) / CLEAR_GROUND_PCT);
}

/**
 * The end of `hunter`'s look at a trail: with an animal of his due, it is found a bowshot away, and his draw
 * starts on the next one. Without one the trail was cold.
 */
export function findGame(world: World, ctx: SystemContext, hunter: Entity): void {
  world.remove(hunter, GameTrail);
  const { terrain } = ctx;
  const house = hunterHouseOf(world, ctx, hunter);
  const game = house === null ? undefined : finishedHouseGame(world, ctx, house);
  if (terrain === undefined || house === null || game === undefined) return;
  const progress = world.tryGet(hunter, GameDraw)?.progress ?? 0;
  const due = animalDue(world, game);
  const ground = huntingGround(world, terrain, hunter);
  if (progress < due || ground === null) return;
  const here = entityNode(world, terrain, hunter);
  const found = { center: here, near: GAME_NEAREST_NODES, far: GAME_FARTHEST_NODES };
  // Far enough inside his ground that its roaming cannot take it out.
  const inner = { ...ground, radius: ground.radius - GAME_LEASH_NODES };
  const openAt = (clearance: number): NodeId | null =>
    openSpot(world, ctx, terrain, found, clearance, (node) => liesIn(terrain, inner, node));
  // Between the houses where a trail runs too close to a town for more.
  const spot = openAt(TRAIL_BUILDING_CLEARANCE_NODES) ?? openAt(TOWN_GAP_CLEARANCE_NODES);
  if (spot !== null && standGame(world, ctx, terrain, hunter, game, spot))
    world.add(hunter, GameDraw, { progress: progress - due });
}

/** Stand one grown animal of the house's game on `spot` for `hunter`. It never breeds and stays about there. */
function standGame(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  hunter: Entity,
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
  world.add(e, DrawnGame, { hunter });
  return true;
}

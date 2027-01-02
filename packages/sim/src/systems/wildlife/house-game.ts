import { ANIMAL_FLAG, GROUND_CLIMATES, type GroundClimate, type HouseGame } from '@open-northland/data';
import {
  DrawnGame,
  FULL_GAME_BAR,
  GameBar,
  GameSign,
  GameTrail,
  type GameTrailState,
  ownerOf,
  Position,
  Settler,
  WalkFacing,
  WildHabitat,
  workSlowdownFactor,
} from '../../components/index.js';
import { TICKS_PER_MINUTE, TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import {
  HEX_HEADING,
  type HexHeading,
  hexHeadingBetween,
  hexRingHx,
  hexRingHy,
  hexRingLength,
  positionOfNode,
} from '../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import { groundDistance, type HuntingGround, huntingGround, preyInReach } from '../conflict/hunting/index.js';
import type { System, SystemContext } from '../context.js';
import { finishedHouseGame, hunterHouseOf } from '../economy/house-game.js';
import { dynamicBlockOverlay } from '../footprint/index.js';
import { faceAlong, INITIAL_WALK_DIRECTION, walkOfHexHeading, walkTurnSteps } from '../movement/turning.js';
import { jobExperiencePercent } from '../progression/index.js';
import { houseRoster } from '../readviews/finished-houses.js';
import { animalHitpoints, isHunterJob } from '../readviews/index.js';
import { gameSignAtNode } from '../spatial/game-signs.js';
import { entityNode } from '../spatial/nodes.js';
import { settleWildRange, stampAnimalBody, stampAnimalFlags } from '../spawn/animals.js';
import { assignedWorkers } from '../stores/assigned-workers.js';
import {
  forEachBearing,
  GAME_LEASH_NODES,
  type OpenNode,
  onFirmGround,
  openNodes,
  signWorthPct,
  surveyTrailGround,
  TOWN_GAP_CLEARANCE_NODES,
  WILD_GROUND_NODES,
} from './trail-survey.js';

// The game the hunters of a hunters' house bring down (our rule, not the original's). The numbers a balance
// pass moves are the house's own (`HouseGame`) and what the town takes off a sign (`trail-survey.ts`).

/** How near and how far (map points) from the last sign the animal it led to is found on his ground, and how
 *  far out it is looked for when none of that is wild. */
const GAME_NEAREST_NODES = 9;
const GAME_FARTHEST_NODES = 39;
const GAME_OUTERMOST_NODES = 79;
/** How much farther (map points) from the sign a place may lie for each one it lies farther from the houses,
 *  and how much worse a place than the best one chance may draw. */
const GAP_WORTH_NODES = 10;
const GAME_STRAY_NODES = 6;
/** How far (map points) past the place it was found at he goes after the animal, which runs off once shot at. */
const GAME_FLIGHT_NODES = 30;
/** How near and how far (map points) from where he stands a sign the hunter looked round for lies. */
export const SPOTTED_NEAREST_NODES = 3;
export const SPOTTED_FARTHEST_NODES = 5;
/** The animals of one hunter that may roam about at once: one he cannot get at must not stop his hunt. */
const MAX_LOOSE_GAME = 2;
/** How long a sign lies before it is lost in the grass, so that a slow hunt litters no meadow. */
const SIGN_TICKS = 4 * TICKS_PER_MINUTE;
/** The rings round an animal's spot its country is told by, and at how many bearings each. */
const COUNTRY_RINGS_NODES = [4, 8, 12] as const;
const COUNTRY_BEARINGS = 12;

const PERCENT = 100;

const hunterHouses = houseRoster(
  'hunterHouses',
  (world, ctx, e) => finishedHouseGame(world, ctx, e) !== undefined,
);

/** Once per game second, look over the ground of each hunters' house with a hunter, and clear the signs that
 *  have lain too long or whose hunter hunts for no such house any more. */
export const houseGameSystem: System = (world, ctx) => {
  // Caught up every tick, so a busy tick's building writes never pile past the feed's limit.
  const houses = hunterHouses(world, ctx);
  const { terrain } = ctx;
  if (terrain === undefined || ctx.tick % TICKS_PER_SECOND !== 0) return;
  for (const sign of [...world.query(GameSign)]) {
    const { hunter, until } = world.get(sign, GameSign);
    if (ctx.tick >= until || !world.isAlive(hunter) || hunterHouseOf(world, ctx, hunter) === null)
      world.destroy(sign);
  }
  for (const house of houses)
    if (postedHunters(world, ctx, house) > 0) surveyTrailGround(world, ctx, terrain, house);
};

function postedHunters(world: World, ctx: SystemContext, house: Entity): number {
  let hunters = 0;
  for (const e of assignedWorkers(world, house))
    if (isHunterJob(ctx.content, world.tryGet(e, Settler)?.jobType ?? null)) hunters++;
  return hunters;
}

/** How much `hunters` hunters of one player find together, in percent of what one alone does. */
export function gameFoundPct(game: HouseGame, hunters: number): number {
  let pct = 0;
  for (let i = 0; i < hunters && i < game.hunterSharePct.length; i++) pct += game.hunterSharePct[i] ?? 0;
  return pct;
}

/** How much a sign tells a hunter of `experiencePct`, in percent of what it tells one of none. */
export function signSkillPct(game: HouseGame, experiencePct: number): number {
  return PERCENT + Math.floor((game.skillPct * experiencePct) / PERCENT);
}

/** The part of {@link FULL_GAME_BAR} a sign `hunter` set on `spot` fills: all the hunters of his player share
 *  the game evenly, the town takes its toll, and his experience tells him more from the same sign. */
function signFills(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  game: HouseGame,
  hunter: Entity,
  spot: NodeId,
): number {
  const player = ownerOf(world, hunter);
  let hunters = 0;
  for (const house of hunterHouses(world, ctx))
    if (ownerOf(world, house) === player) hunters += postedHunters(world, ctx, house);
  const share = Math.floor(gameFoundPct(game, hunters) / Math.max(1, hunters));
  const worth = signWorthPct(world, terrain, spot);
  const skill = signSkillPct(game, jobExperiencePercent(world, ctx, hunter, game.good));
  const whole = PERCENT * PERCENT * PERCENT * game.signsPerAnimal * workSlowdownFactor(world);
  // Rounded up, or the last of a dozen signs would leave the bar a sliver short.
  return Math.ceil((FULL_GAME_BAR * share * worth * skill) / whole);
}

/** Turn `hunter` to the next of his sign's `headings`. The first one settles which end he goes through them from:
 *  the one nearer to the way he came. */
export function lookNext(
  world: World,
  hunter: Entity,
  trail: Readonly<GameTrailState>,
  headings: readonly HexHeading[],
): void {
  if (headings.length === 0) return;
  let look = trail;
  if (trail.bends === 0) {
    const came = world.tryGet(hunter, WalkFacing)?.direction ?? INITIAL_WALK_DIRECTION;
    const stepsTo = (back: boolean): number =>
      walkTurnSteps(came, walkOfHexHeading(lookHeading({ bends: 0, back }, headings)));
    look = { ...trail, back: stepsTo(true) < stepsTo(false) };
    if (look.back !== trail.back) world.add(hunter, GameTrail, look);
  }
  faceAlong(world, hunter, walkOfHexHeading(lookHeading(look, headings)));
}

/** The one of `headings`, which are some, that his look after `bends` others is along. */
function lookHeading(
  { bends, back }: Pick<GameTrailState, 'bends' | 'back'>,
  headings: readonly HexHeading[],
): HexHeading {
  const at = bends % headings.length;
  return headings[back ? headings.length - 1 - at : at] ?? HEX_HEADING.E;
}

/**
 * A clip played over the sign `hunter` is at; returns how many more it takes, the next one's heading taken. The
 * last one its kind takes leaves the sign on the ground and fills his {@link GameBar}; a full bar brings an
 * animal in sight, and his signs go. What the sign gave past a full bar starts the next one.
 */
export function workGameSign(world: World, ctx: SystemContext, hunter: Entity): number {
  const trail = world.tryGet(hunter, GameTrail);
  const { terrain } = ctx;
  const house = hunterHouseOf(world, ctx, hunter);
  const game = house === null ? undefined : finishedHouseGame(world, ctx, house);
  const kind = game?.signs[trail?.sign ?? 0];
  if (trail === undefined || terrain === undefined || game === undefined || kind === undefined) {
    world.remove(hunter, GameTrail);
    return 0;
  }
  const bends = trail.bends + 1;
  if (bends < kind.times) {
    const onward = world.add(hunter, GameTrail, { ...trail, bends });
    lookNext(world, hunter, onward, kind.headings);
    return kind.times - bends;
  }
  world.remove(hunter, GameTrail);
  const here = entityNode(world, terrain, hunter);
  const at =
    kind.headings.length === 0
      ? here
      : spottedNode(world, ctx, terrain, here, lookHeading(trail, kind.headings));
  leaveSign(world, ctx, terrain, hunter, kind.landscapeType, at);
  const before = world.tryGet(hunter, GameBar)?.filled ?? 0;
  const told = before + signFills(world, ctx, terrain, game, hunter, here);
  const filled = Math.min(FULL_GAME_BAR, told);
  world.add(hunter, GameBar, { filled, lastSign: trail.sign, wider: null });
  const wider = filled < FULL_GAME_BAR ? null : findGame(world, ctx, terrain, game, hunter, here);
  if (wider === null) return 0;
  world.add(hunter, GameBar, { filled: told - filled, lastSign: trail.sign, wider });
  clearSignsOf(world, hunter);
  return 0;
}

/** Where the sign a hunter on `here` looked round for lies: on open ground a little way off along `looked`, his
 *  last look, or at his feet when there is none. */
function spottedNode(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  here: NodeId,
  looked: HexHeading,
): NodeId {
  const x = terrain.xOf(here);
  const y = terrain.yOf(here);
  const land = terrain.componentOf(here);
  const blocked = dynamicBlockOverlay(world, ctx, terrain);
  const open: NodeId[] = [];
  for (let range = SPOTTED_NEAREST_NODES; range <= SPOTTED_FARTHEST_NODES; range++) {
    for (let step = 0; step < hexRingLength(range); step++) {
      const hx = hexRingHx(x, y, range, step);
      const hy = hexRingHy(y, range, step);
      if (!terrain.inBounds(hx, hy) || hexHeadingBetween(x, y, hx, hy) !== looked) continue;
      const node = terrain.nodeAt(hx, hy);
      if (terrain.componentOf(node) !== land || !onFirmGround(terrain, hx, hy)) continue;
      if (!blocked.has(node) && !gameSignAtNode(world, hx, hy)) open.push(node);
    }
  }
  return open[ctx.rng.int(Math.max(1, open.length))] ?? here;
}

function leaveSign(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  hunter: Entity,
  landscapeType: number,
  node: NodeId,
): void {
  const looks = ctx.content.landscapeGfx.filter((record) => record.logicType === landscapeType);
  const look = looks[ctx.rng.int(Math.max(1, looks.length))];
  if (look === undefined) return;
  const sign = world.create();
  world.add(sign, Position, positionOfNode(terrain.xOf(node), terrain.yOf(node)));
  world.add(sign, GameSign, { gfxIndex: look.index, hunter, until: ctx.tick + SIGN_TICKS });
}

function clearSignsOf(world: World, hunter: Entity): void {
  for (const sign of [...world.query(GameSign)])
    if (world.get(sign, GameSign).hunter === hunter) world.destroy(sign);
}

/** Stand an animal for `hunter`, at his last sign on `here`, as far out of the town as the ground goes, and
 *  give his ground stretched to it. Null with no open ground, or with the ones he found before still about. */
function findGame(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  game: HouseGame,
  hunter: Entity,
  here: NodeId,
): HuntingGround | null {
  const ground = huntingGround(world, terrain, hunter);
  if (ground === null) return null;
  if (looseGame(world, ctx, terrain, ground, hunter, here) >= MAX_LOOSE_GAME) return null;
  const nodesTo = (far: number): OpenNode[] =>
    openNodes(world, ctx, terrain, { center: here, near: GAME_NEAREST_NODES, far }).filter(
      ({ gap }) => gap >= TOWN_GAP_CLEARANCE_NODES,
    );
  // Far enough inside his ground that its roaming cannot take it out.
  const reach = ground.radius - GAME_LEASH_NODES;
  let open = nodesTo(GAME_FARTHEST_NODES).filter(
    ({ node }) => groundDistance(terrain, ground.anchorCell, node) <= reach,
  );
  if (!open.some(({ gap }) => gap >= WILD_GROUND_NODES)) open = nodesTo(GAME_OUTERMOST_NODES);
  const worth = ({ gap, range }: OpenNode): number => GAP_WORTH_NODES * gap - range;
  const best = open.reduce((most, node) => Math.max(most, worth(node)), Number.NEGATIVE_INFINITY);
  const wildest = open.filter((node) => worth(node) >= best - GAME_STRAY_NODES);
  const spot = wildest[ctx.rng.int(Math.max(1, wildest.length))]?.node;
  if (spot === undefined || !standGame(world, ctx, terrain, hunter, game, spot)) return null;
  const out = groundDistance(terrain, ground.anchorCell, spot) + GAME_FLIGHT_NODES;
  return { anchorCell: ground.anchorCell, radius: Math.max(ground.radius, out) };
}

/** How many of the animals `hunter` found he can still go after. One that strayed out of his ground, or to
 *  where no way leads, is lost to him. */
function looseGame(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  ground: HuntingGround,
  hunter: Entity,
  here: NodeId,
): number {
  const job = world.tryGet(hunter, Settler)?.jobType ?? null;
  const reaches = preyInReach(world, ctx, terrain, here, job);
  let loose = 0;
  for (const e of world.query(DrawnGame)) {
    if (world.get(e, DrawnGame).hunter !== hunter) continue;
    const at = entityNode(world, terrain, e);
    if (groundDistance(terrain, ground.anchorCell, at) <= ground.radius && reaches(e)) loose++;
  }
  return loose;
}

/** The country most of the land round `spot` is, so that a strip of beach makes no desert. */
function countryRound(terrain: TerrainGraph, spot: NodeId): GroundClimate {
  const x = terrain.xOf(spot);
  const y = terrain.yOf(spot);
  const land = terrain.componentOf(spot);
  const counts = new Map<GroundClimate, number>([[terrain.climateAt(x, y), 1]]);
  const count = (hx: number, hy: number): void => {
    if (terrain.componentOf(terrain.nodeAt(hx, hy)) !== land) return;
    const climate = terrain.climateAt(hx, hy);
    counts.set(climate, (counts.get(climate) ?? 0) + 1);
  };
  for (const range of COUNTRY_RINGS_NODES) forEachBearing(terrain, x, y, range, COUNTRY_BEARINGS, count);
  let most: GroundClimate = GROUND_CLIMATES[0];
  for (const climate of GROUND_CLIMATES)
    if ((counts.get(climate) ?? 0) > (counts.get(most) ?? 0)) most = climate;
  return most;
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
  const country = countryRound(terrain, spot);
  const tribes = game.grounds.find(({ climate }) => climate === country)?.tribes ?? game.tribes;
  const tribe = tribes[ctx.rng.int(tribes.length)];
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

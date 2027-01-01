import { hexDistanceBetween, MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  AttackOrder,
  Engagement,
  EquipOrder,
  Health,
  hasMissionBehaviour,
  PlayerOrder,
  Position,
  Rider,
} from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../../nav/terrain/index.js';
import { colonyGarrisons } from '../../../ai-shared/home-roster.js';
import { type Body, bodiesOf } from '../../../ai-shared/military/bodies.js';
import { fighterWeaponClass } from '../../../ai-shared/military/census.js';
import type { EnemyArmy } from '../../../ai-shared/military/defence/index.js';
import { mapAiSoldierClaims } from '../../../ai-shared/military/ownership.js';
import { marchingMen } from '../../../ai-shared/military/settlement-defence.js';
import { stanceOrder } from '../../../ai-shared/military/stance.js';
import { standing, strengthOf, sumOf } from '../../../ai-shared/military/strength.js';
import { towerPostFor } from '../../../conflict/tower-post.js';
import type { SystemContext } from '../../../context.js';
import { ownedFightersOf } from '../../../movement/collision/owned-fighters.js';
import { MILITARY_MODE } from '../../../readviews/index.js';
import { manhattan } from '../../../spatial/metric.js';
import { entityNode } from '../../../spatial/nodes.js';
import { nodeOf } from '../march/geometry.js';
import { asGroupOrder } from '../march/orders.js';
import { marchOrders, type Rally, rallyAt } from '../muster.js';
import type { CoverFire } from './cover-fire.js';
import { groundFor, headingOf } from './ground.js';
import type { Stands } from './stands.js';

// An enemy army at the seat's own town. A player calls everybody in to one place under his towers first, meets the
// army there or goes out at it as one body once he is the stronger, and lets it burn what he cannot save
// rather than feed it his men one at a time. Every share here is in permille of `standing` (`strength.ts`):
// 1000 is an even fight.

/** From what standing the gathered men go out at the enemy, and down to what they stay at him (authored). */
const STRIKE_FROM = 1300;
const STRIKE_WHILE = 750;

/** From what standing they go out at an enemy short of the town, past their houses' help (authored). */
const SALLY_FROM = 2200;

/** The fewest men a body caught in the open fights on with, and down to what standing (authored): men who turn
 *  their backs fall without striking back, so only the few and the hopeless run for the ground. */
const CAUGHT_MIN_MEN = 4;
const CAUGHT_WHILE = 400;

/** How near its middle an enemy body stands for a body caught in the open to reckon with it, in map points
 *  (authored): both sides' sight and the spread of the two bodies. */
const MEETING_NODES = 36;

/** How near the enemy, in map points, a man fights or walks to count as striking at him, and a man counts
 *  as able to join a strike with the rest (authored: a bow's reach and a few steps). */
const AT_ENEMY_NODES = 26;

/** The seat's answer to an army at its town. */
export interface HomeBattle {
  readonly commands: readonly PlayerCommand[];
  /** Where its men gather. */
  readonly ground: NodeId;
  /** Who it goes out at, null while it waits for him at `ground`. */
  readonly target: HalfCellNode | null;
  /** The men it commands. */
  readonly men: ReadonlySet<Entity>;
}

/** The {@link HomeBattle} of a seat whose town the `armies` come at, fought by `men`, its armed men at home, under the
 *  `fire` of its houses and `theirFire` of his; null with nobody to fight. */
export function homeBattle(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  stands: Stands,
  armies: readonly EnemyArmy[],
  fire: CoverFire,
  theirFire: CoverFire,
  onHomeGround: (x: number, y: number) => boolean,
  men: readonly Entity[],
): HomeBattle | null {
  const first = armies[0];
  if (men.length === 0 || first === undefined) return null;
  const foes = armies.map((army) => ({
    army,
    strength: strengthOf(
      world,
      ctx,
      army.men.map((m) => m.entity),
    ),
  }));
  const total = sumOf(foes.map((f) => f.strength));
  const at = groundFor(world, ctx, terrain, stands, armies, total, fire, theirFire, onHomeGround, men);
  const rally = rallyAt(world, ctx, terrain, at, men);

  const bodies = bodiesOf(placesOf(world, terrain, men));
  const main = strongestOf(world, ctx, bodies);
  let target: HalfCellNode | null = null;
  // The army most of the men are already at comes first, so a band between two never turns from one to the other.
  const choices = armies.map((army) => {
    const going = men.filter((e) => headsFor(world, terrain, e, army.centre));
    return { army, going, striking: going.length * 2 >= men.length };
  });
  for (const { army, going, striking } of [
    ...choices.filter((c) => c.striking),
    ...choices.filter((c) => !c.striking),
  ]) {
    const near = foes.filter((f) => hexDistance(f.army.centre, army.centre) <= AT_ENEMY_NODES * 2);
    const theirs = sumOf(near.map((f) => f.strength));
    const able = strengthOf(world, ctx, striking ? going : [...new Set([...main, ...going])]);
    const atTown = onHomeGround(army.centre.hx, army.centre.hy);
    const need = striking ? STRIKE_WHILE : atTown ? STRIKE_FROM : SALLY_FROM;
    const cover = fire.at(army.centre);
    const shotAt = theirFire.at(army.centre);
    if (standing(able, theirs, cover, shotAt) < need) continue;
    target = army.centre;
    break;
  }
  if (target !== null) {
    const commands = strikeOrders(world, terrain, men, terrain.nodeAtClamped(target.hx, target.hy));
    return { commands, ground: at, target, men: new Set(men) };
  }
  // A body caught away from the ground that can hold its own fights where it stands.
  const caught = new Set<Entity>();
  for (const body of bodies) {
    const near = foes.filter((f) => hexDistance(f.army.centre, body.centre) <= MEETING_NODES);
    if (near.length === 0 || body.men.length < CAUGHT_MIN_MEN) continue;
    const members = body.men.map((m) => m.entity);
    const theirs = sumOf(near.map((f) => f.strength));
    const cover = fire.at(body.centre);
    const shotAt = theirFire.at(body.centre);
    if (standing(strengthOf(world, ctx, members), theirs, cover, shotAt) < CAUGHT_WHILE) continue;
    const enemies = near.map((f) => f.army);
    if (inContact(world, body, enemies)) for (const e of members) caught.add(e);
  }
  const free = caught.size === 0 ? men : men.filter((e) => !caught.has(e));
  const commands = [
    ...[...caught].flatMap((e) => stanceOrder(world, e, MILITARY_MODE.ATTACK)),
    ...holdOrders(world, terrain, free, rally),
  ];
  return { commands, ground: at, target, men: new Set(men) };
}

/** How near an enemy a man counts as in contact, in map points: a few steps short of a fighter's sight of 18,
 *  since the enemy who sees him runs at him. */
const CONTACT_NODES = 12;

/** The part of a body in contact or in a fight, in percent, that keeps all of it there (authored). */
const HELD_IN_CONTACT_PCT = 30;
const PERCENT = 100;

/** Whether so many of a body fight or stand a few steps from a man of `enemies` that it cannot leave without being
 *  cut down from behind. */
function inContact(world: World, { men }: Body, enemies: readonly EnemyArmy[]): boolean {
  let touching = 0;
  for (const { entity, x, y } of men) {
    const close =
      world.has(entity, Engagement) ||
      enemies.some((army) => army.men.some((r) => hexDistanceBetween(r.x, r.y, x, y) <= CONTACT_NODES));
    if (close) touching++;
  }
  return touching * PERCENT >= men.length * HELD_IN_CONTACT_PCT;
}

/** Where each of `men` stands. */
function placesOf(world: World, terrain: TerrainGraph, men: readonly Entity[]) {
  return men.map((entity) => {
    const node = entityNode(world, terrain, entity);
    return { entity, x: terrain.xOf(node), y: terrain.yOf(node) };
  });
}

/** The men of the strongest of `bodies`, the first on a tie. */
function strongestOf(world: World, ctx: SystemContext, bodies: readonly Body[]): readonly Entity[] {
  let best: readonly Entity[] = [];
  let bestPoints = -1;
  for (const body of bodies) {
    const members = body.men.map((m) => m.entity);
    const { points } = strengthOf(world, ctx, members);
    if (points <= bestPoints) continue;
    best = members;
    bestPoints = points;
  }
  return best;
}

/** The armed men at home on `door`'s land the seat may order, in a fight or not: those on no post and not sent
 *  `toTowers` this decision, in no wave, operation, colony garrison, vehicle or map task. Ascending id. Costs the
 *  seat's fighters. */
export function homeBand(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  door: NodeId,
  toTowers: ReadonlySet<Entity>,
): Entity[] {
  const away = new Set([
    ...toTowers,
    ...marchingMen(world, player, true),
    ...mapAiSoldierClaims(world, player),
    ...colonyGarrisons(world, player),
  ]);
  const land = terrain.componentOf(door);
  return ownedFightersOf(world, ctx.content, player).filter(
    (e) =>
      !away.has(e) &&
      world.has(e, Position) &&
      !world.has(e, Rider) &&
      (world.tryGet(e, Health)?.hitpoints ?? 0) > 0 &&
      terrain.componentOf(entityNode(world, terrain, e)) === land &&
      fighterWeaponClass(world, ctx, e) !== null &&
      towerPostFor(world, ctx, e) === null &&
      world.tryGet(e, PlayerOrder)?.scripted !== true &&
      !hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.NOT_CONTROLLABLE),
  );
}

/** Whether `e` fights at or marches ready to fight on the body round `enemy`. */
function headsFor(world: World, terrain: TerrainGraph, e: Entity, enemy: HalfCellNode): boolean {
  const goal = world.tryGet(e, PlayerOrder)?.attackMove?.goal;
  if (goal === undefined && !world.has(e, Engagement) && !world.has(e, AttackOrder)) return false;
  const node = goal ?? entityNode(world, terrain, e);
  return hexDistanceBetween(terrain.xOf(node), terrain.yOf(node), enemy.hx, enemy.hy) <= AT_ENEMY_NODES;
}

/** Whether `e` is out for a weapon or armour, which a call to the battle waits for; one out for anything else drops
 *  it. */
function fetchesArms(world: World, e: Entity): boolean {
  const group = world.tryGet(e, EquipOrder)?.group;
  return group === 'weapon' || group === 'armor';
}

/** How far past the ring round the ground a man still counts as at it, in Manhattan nodes (authored): the ground
 *  shifts a little as the men come in, and nobody is sent after it step by step. */
const GROUND_SLACK_NODES = 12;

/** How near the ground, in map points, a man already fighting is left to it (authored): the rest see the enemy
 *  he fights and join him. */
const FIGHTS_NEAR_GROUND_NODES = 18;

/** Everyone to the rally's ground on a plain walk, which stops for no fight on the way: a man who took up
 *  every enemy he passed would never arrive. There they stand ready to attack: a blow on one brings all of them,
 *  where men told to defend their places watched the next one fall (measured). */
function holdOrders(
  world: World,
  terrain: TerrainGraph,
  men: readonly Entity[],
  rally: Rally,
): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  const close = rally.holdRadius + GROUND_SLACK_NODES;
  let placed = 0;
  for (const e of men) {
    const at = entityNode(world, terrain, e);
    const { hx, hy } = nodeOf(terrain, at);
    const ready = stanceOrder(world, e, MILITARY_MODE.ATTACK);
    if (fetchesArms(world, e) || manhattan(terrain, at, rally.door) <= close) {
      commands.push(...ready);
      continue;
    }
    const distance = hexDistance({ hx, hy }, nodeOf(terrain, rally.door));
    if (world.has(e, Engagement) && distance <= FIGHTS_NEAR_GROUND_NODES) continue;
    const order = world.tryGet(e, PlayerOrder);
    const comes = manhattan(terrain, headingOf(world, terrain, e), rally.door) <= close;
    if (order !== undefined && order.attackMove === undefined && comes) continue;
    const spot = rally.free[placed++] ?? rally.door;
    const { x, y } = terrain.coordsOf(spot);
    commands.push(...ready, { kind: 'moveUnit', entity: e, x, y });
  }
  return commands;
}

/** Everyone at the enemy round `target` as one group, less those already at him or on the way. */
function strikeOrders(
  world: World,
  terrain: TerrainGraph,
  men: readonly Entity[],
  target: NodeId,
): PlayerCommand[] {
  const enemy = nodeOf(terrain, target);
  const going = men.filter((e) => !fetchesArms(world, e) && !headsFor(world, terrain, e, enemy));
  return asGroupOrder(marchOrders(world, terrain, going, target));
}

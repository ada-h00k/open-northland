import { type ContentSet, MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  AnimalForm,
  AttackOrder,
  Engagement,
  EquipOrder,
  ExploreOrder,
  Fleeing,
  Frightened,
  HuntFocus,
  hasMissionBehaviour,
  MealBreak,
  NeedOrder,
  ownerOf,
  PathRequest,
  Person,
  PickupClaim,
  PlayerOrder,
  Rider,
  TrainingOrder,
} from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import { interactionNodeId } from '../footprint/interaction.js';
import { sourceFormsOf } from '../readviews/food.js';
import { isFighterJob } from '../readviews/jobs.js';
import { personJobOf } from '../readviews/people/stage.js';
import { entityNode } from '../spatial/nodes.js';
import { type ForbiddenZoneView, forbiddenZoneOf } from './view.js';

/** Who a script sends, or has stand where it put him. */
const SCRIPT_HELD =
  MISSION_BEHAVIOUR.UNLIMITED_WALK_RANGE |
  MISSION_BEHAVIOUR.NOT_CONTROLLABLE |
  MISSION_BEHAVIOUR.DOES_NOT_WORK;

/** The zone that keeps a man of `jobType` and `player` off his own errands there, or null: fighters go where
 *  the fight is. Owner ruling. */
export function tradeZone(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  player: number,
  jobType: number | null,
): ForbiddenZoneView | null {
  const zone = forbiddenZoneOf(world, content, terrain, player);
  return zone === null || isFighterJob(content, jobType) ? null : zone;
}

/** The zone `e` keeps his own goals out of and walks out of, or null while it does not bind him: a fighter,
 *  whoever a script holds, and one who carries out his player's order. */
export function zoneBinding(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  e: Entity,
): ForbiddenZoneView | null {
  const player = ownerOf(world, e);
  if (player === undefined) return null;
  const zone = forbiddenZoneOf(world, content, terrain, player);
  if (zone === null || !world.has(e, Person) || world.has(e, AnimalForm)) return null;
  if (hasMissionBehaviour(world, e, SCRIPT_HELD) || obeysPlayer(world, e)) return null;
  // Nobody books a course in or behind the zone but the player, and one begun before he painted is served out.
  const course = world.tryGet(e, TrainingOrder)?.house;
  const door = course === undefined ? null : interactionNodeId(world, { content, terrain }, terrain, course);
  if (door !== null && (zone.holds(door) || zone.keepsFrom(entityNode(world, terrain, e), door))) return null;
  return isFighterJob(content, personJobOf(world, content, e)) ? null : zone;
}

/** Whether what `e` does now is his player's order: a walk, a good to fetch, a need to answer, or the vehicle
 *  he crews calling him in. A sweeping scout walks under an order, but picks where to himself, and one who
 *  breaks off an errand for a meal, or finds nothing to answer the need with, goes about his own. */
function obeysPlayer(world: World, e: Entity): boolean {
  if (world.has(e, PlayerOrder)) return !world.has(e, ExploreOrder);
  const need = world.tryGet(e, NeedOrder);
  if (need !== undefined && need.unserved !== true) return true;
  if (world.tryGet(e, Rider)?.boarding === true) return true;
  const errand = world.tryGet(e, EquipOrder);
  return errand?.issuer === 'player' && errand.stage !== 'return' && !world.has(e, MealBreak);
}

/** Which nodes `e`'s own walks from `here` may end on under his player's zone, for a search that reads no
 *  navigation limit; null when the zone does not bind him. */
export function groundOutsideZone(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  e: Entity,
  here: NodeId,
): ((node: NodeId) => boolean) | null {
  const zone = zoneBinding(world, content, terrain, e);
  return zone === null ? null : (node) => zone.mayWalk(here, node);
}

/** Whether `e`'s own zone, and no wall or river, is what refused his walk: the route search says so, or he
 *  stands in the zone. */
export function zoneRefusedWalk(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  e: Entity,
): boolean {
  const request = world.tryGet(e, PathRequest);
  if (request?.failed !== true) return false;
  return request.zoned === true || walkZone(world, content, terrain, e)?.holds(request.start) === true;
}

/** Whether `e` walks for a good its player's assistant sent it for, rather than to a meal or a bed on the
 *  way there. The walk back to where it stood is its own again. */
function runsAssistantErrand(world: World, content: ContentSet, e: Entity): boolean {
  const order = world.tryGet(e, EquipOrder);
  if (order === undefined || order.issuer === 'player' || order.stage !== 'acquire') return false;
  const claimed = world.tryGet(e, PickupClaim)?.goodType;
  if (claimed === undefined || order.goodType === null) return false;
  return sourceFormsOf(content, order.goodType).includes(claimed);
}

/** The zone the assistant keeps `e`'s errands out of: every man's, fighters included. */
export function assistantZone(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  e: Entity,
): ForbiddenZoneView | null {
  const player = ownerOf(world, e);
  return player === undefined ? null : forbiddenZoneOf(world, content, terrain, player);
}

/**
 * The zone the walk `e` is on, or about to take, keeps out of: {@link zoneBinding}'s but for a fight and a run
 * from a blow, and a fighter's while he fetches a good for the assistant. A hunter on his game is at work.
 */
export function walkZone(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  e: Entity,
): ForbiddenZoneView | null {
  const player = ownerOf(world, e);
  if (player === undefined || forbiddenZoneOf(world, content, terrain, player) === null) return null;
  if (world.has(e, Fleeing) || world.has(e, Frightened)) return null;
  if (world.has(e, Engagement) && (!world.has(e, HuntFocus) || world.has(e, AttackOrder))) return null;
  if (!obeysPlayer(world, e) && runsAssistantErrand(world, content, e))
    return assistantZone(world, content, terrain, e);
  return zoneBinding(world, content, terrain, e);
}

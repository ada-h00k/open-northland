import { type ContentSet, MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  AnimalForm,
  Engagement,
  EquipOrder,
  ExploreOrder,
  Fleeing,
  Frightened,
  hasMissionBehaviour,
  ownerOf,
  PathRequest,
  Person,
  PlayerOrder,
} from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import { isFighterJob } from '../readviews/jobs.js';
import { personJobOf } from '../readviews/people/stage.js';
import { type ForbiddenZoneView, forbiddenZoneOf } from './view.js';

/** The zone that keeps a man of `jobType` and `player` off his own errands there, or null: fighters go where
 *  the fight is, and the map's author sends whom he lifted the walk range of. Owner ruling. */
export function tradeZone(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  player: number,
  jobType: number | null,
): ForbiddenZoneView | null {
  const zone = forbiddenZoneOf(world, terrain, player);
  return zone === null || isFighterJob(content, jobType) ? null : zone;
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
  const player = ownerOf(world, e);
  if (player === undefined || forbiddenZoneOf(world, terrain, player) === null) return null;
  if (hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.UNLIMITED_WALK_RANGE)) return null;
  const zone = tradeZone(world, content, terrain, player, personJobOf(world, content, e));
  return zone === null ? null : (node) => zone.mayWalk(here, node);
}

/** Whether `here`, where `e` stands, lies in his player's zone. */
export function standsInZone(world: World, terrain: TerrainGraph, e: Entity, here: NodeId): boolean {
  const player = ownerOf(world, e);
  return player !== undefined && forbiddenZoneOf(world, terrain, player)?.closes(here) === true;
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
  return request.zoned === true || walkZone(world, content, terrain, e)?.closes(request.start) === true;
}

/** Whether `e` is out for a good its player's assistant sent it for. The walk back to where it stood is its
 *  own again. */
function runsAssistantErrand(world: World, e: Entity): boolean {
  const order = world.tryGet(e, EquipOrder);
  return order !== undefined && order.issuer !== 'player' && order.stage !== 'return';
}

/** The zone the assistant keeps `e`'s errands out of: every man's, fighters included. */
export function assistantZone(world: World, terrain: TerrainGraph, e: Entity): ForbiddenZoneView | null {
  const player = ownerOf(world, e);
  return player === undefined ? null : forbiddenZoneOf(world, terrain, player);
}

/**
 * The zone the walk `e` is on, or about to take, keeps out of; null for one that may cross it: an ordered
 * walk, a fight, a run from a blow, a fighter on no errand of the assistant's, and whoever a script sends
 * without a walk range.
 */
export function walkZone(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  e: Entity,
): ForbiddenZoneView | null {
  const player = ownerOf(world, e);
  if (player === undefined) return null;
  const zone = forbiddenZoneOf(world, terrain, player);
  if (zone === null || !world.has(e, Person) || world.has(e, AnimalForm)) return null;
  // A sweeping scout walks under an order, but picks where to himself.
  if (world.has(e, PlayerOrder) && !world.has(e, ExploreOrder)) return null;
  if (world.has(e, Engagement)) return null;
  if (world.has(e, Fleeing) || world.has(e, Frightened)) return null;
  if (hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.UNLIMITED_WALK_RANGE)) return null;
  return isFighterJob(content, personJobOf(world, content, e)) && !runsAssistantErrand(world, e)
    ? null
    : zone;
}

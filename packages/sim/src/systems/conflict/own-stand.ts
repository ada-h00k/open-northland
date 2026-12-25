import type { Entity, World } from '../../ecs/world.js';
import { forEachRingNode } from '../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import { onNodeCentre } from '../movement/nav-state.js';
import type { MeleeSlots } from './melee-slots.js';

/** How far (map points) a fighter looks for a node of his own. Authored: two rings, past the body on this one
 *  and that body's neighbours, who are usually his line. */
const OWN_STAND_RADIUS = 2;

/**
 * Where a fighter at rest on `here` steps before he strikes, or null when he may strike from where he stands.
 * Two bodies never rest on one node and nobody strikes from between two: one stopped halfway takes `here`,
 * and one on the node of a body with the better claim ({@link MeleeSlots.yieldsNode}) the nearest free node
 * from which `strikes` holds, else the nearest free one. Null too when nothing near is free or a wall
 * stands on `here`, so a man hemmed in fights on.
 */
export function ownStand(
  world: World,
  terrain: TerrainGraph,
  slots: MeleeSlots,
  e: Entity,
  here: NodeId,
  strikes: (cell: NodeId) => boolean,
): NodeId | null {
  if (slots.yieldsNode(e, here)) return freeNodeNear(terrain, slots, e, here, undefined, strikes);
  return onNodeCentre(world, e) || !slots.isOpen(here) ? null : here;
}

/** The free node nearest `here` by rings, then in ring order, that `e` walks to directly, one that `suits`
 *  before any other; null within {@link OWN_STAND_RADIUS}. */
export function freeNodeNear(
  terrain: TerrainGraph,
  slots: MeleeSlots,
  e: Entity,
  here: NodeId,
  ownGoal: NodeId | undefined,
  suits: (cell: NodeId) => boolean = () => true,
): NodeId | null {
  const at = { hx: terrain.xOf(here), hy: terrain.yOf(here) };
  const near = slots.nearChaser(e, here);
  let found: NodeId | null = null;
  let suited = false;
  for (let ring = 1; ring <= OWN_STAND_RADIUS && !suited; ring++) {
    forEachRingNode(at, ring, terrain.width, terrain.height, (hx, hy) => {
      const cell = terrain.nodeAt(hx, hy);
      if (!slots.isOpen(cell) || slots.isTaken(cell, ownGoal) || !near.within(cell, ring)) return true;
      suited = suits(cell);
      if (suited || found === null) found = cell;
      return !suited;
    });
  }
  return found;
}

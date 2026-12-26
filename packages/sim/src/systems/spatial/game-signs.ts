import { hexDistanceBetween } from '@open-northland/data';
import { GameSign, Position } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import { nodeOfPosition } from '../../nav/halfcell.js';
import { createRegionIndex } from './region.js';

/** The hunters' snares and tracks by node, so the placement-time razing scan and the pick of a next spot read
 *  only the near ones. */
const index = createRegionIndex(GameSign, {
  verifier: 'gameSignRegionIndex',
  plural: 'game signs',
  component: 'GameSign',
  singular: 'game sign',
});

/** Every sign whose node lies within the box `reach` nodes around `(hx, hy)`, ascending-id. */
export function gameSignsNearNode(world: World, hx: number, hy: number, reach: number): Entity[] {
  return index.near(world, hx, hy, reach);
}

/** Whether a sign lies within `reach` map points of `(hx, hy)`. */
export function gameSignWithin(world: World, hx: number, hy: number, reach: number): boolean {
  return index.someNear(world, hx, hy, reach, (sign) => {
    const at = world.get(sign, Position);
    const node = nodeOfPosition(at.x, at.y);
    return hexDistanceBetween(node.hx, node.hy, hx, hy) <= reach;
  });
}

/** Whether a sign lies exactly on `(hx, hy)`. */
export function gameSignAtNode(world: World, hx: number, hy: number): boolean {
  return index.atNode(world, hx, hy).length > 0;
}

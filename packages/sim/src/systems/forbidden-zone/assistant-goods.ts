import type { ContentSet } from '@open-northland/data';
import type { World } from '../../ecs/world.js';
import type { SpatialGate } from '../../nav/node-circle.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import { goodsSearchLimitAt } from '../signposts/reach.js';
import { goodsSearchGate } from '../signposts/settlement-reach.js';
import { outsideZone } from './gate.js';
import { forbiddenZoneOf } from './view.js';

// Where a player's assistant may send his man for a good from `here`: the goods search there, less the
// forbidden zone. Not in the folder's index, since the signposts read the zone through it.

/** The assistant's reach for goods, or null where neither signposts nor a zone bound it. */
export function assistantGoodsLimit(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  player: number,
  here: NodeId,
): SpatialGate | null {
  const goods = goodsSearchLimitAt(world, content, terrain, player, terrain.xOf(here), terrain.yOf(here));
  return outsideZone(goods, forbiddenZoneOf(world, content, terrain, player), here);
}

/** {@link assistantGoodsLimit} that keeps to the land under `here` where signposts set no bound. */
export function assistantGoodsGate(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  player: number,
  here: NodeId,
): SpatialGate {
  const goods = goodsSearchGate(world, content, terrain, player, here);
  return outsideZone(goods, forbiddenZoneOf(world, content, terrain, player), here);
}

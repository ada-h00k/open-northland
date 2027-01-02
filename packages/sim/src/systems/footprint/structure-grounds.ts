import { stepCache } from '../../ecs/step-caches.js';
import type { World } from '../../ecs/world.js';
import { ClusterRegions, RegionGrounds } from '../../nav/pathfinding/index.js';
import type { TerrainGraph } from '../../nav/terrain/index.js';
import type { ContentContext } from '../context.js';
import { walkBlockMask } from './walk-block-mask.js';

// Derived state, never hashed: the grounds key on the terrain and the structures alone.

const groundsByWorld = stepCache<World, RegionGrounds>();

/** The open grounds of `terrain` between its buildings, resources and landscape blocks, kept level with them
 *  for as long as the world steps. */
export function structureGrounds(world: World, ctx: ContentContext, terrain: TerrainGraph): RegionGrounds {
  const mask = walkBlockMask(world, ctx, terrain);
  const held = groundsByWorld.get(world);
  if (held !== undefined && held.regions.mask === mask) return held;
  const grounds = new RegionGrounds(new ClusterRegions(terrain, mask));
  groundsByWorld.set(world, grounds);
  // Reads the grounds held then: a closure over them would keep them after a step cache let them go.
  world.registerCacheVerifier('structureGrounds', () => groundsByWorld.get(world)?.regions.verify() ?? []);
  return grounds;
}

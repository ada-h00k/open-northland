import { PRAYER_SITE } from '@open-northland/data';
import { ownerOf, Position, UnderConstruction } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { isFinishedPrayerSite } from './buildings.js';

/** Rechecked during prayer: lost ownership or rebuilding ends service. */
export function prayerSiteAvailable(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  site: Entity,
): boolean {
  if (
    !world.has(site, Position) ||
    world.has(site, UnderConstruction) ||
    ownerOf(world, site) !== ownerOf(world, settler)
  )
    return false;
  return (
    isFinishedPrayerSite(world, ctx, site, PRAYER_SITE.temple) ||
    isFinishedPrayerSite(world, ctx, site, PRAYER_SITE.headquarters)
  );
}

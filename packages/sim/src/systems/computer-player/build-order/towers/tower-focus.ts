import { Building, ownerOf, Upgrading } from '../../../../components/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { isBuilt } from '../../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../../context.js';
import { isServedConstructionSite } from '../../../settlers/targets/index.js';
import { computerProfileOf } from '../../difficulty.js';
import { peaceDeadlineTick } from '../../military/deadline.js';
import { TOWER_CONTENT_IDS } from '../ground/front.js';
import { towersWanted } from './tower-defence.js';

/** How many towers have every builder on them under peace (owner ruling: the economy first, the first tower about
 *  the end of the peace); after it, as many as the seat wants. Left to compete with a dozen sites, a lower tower
 *  that ten loads finish in five minutes stood unbuilt for half an hour with its stone in store (measured). */
const FOCUS_TOWERS_UNDER_PEACE = 1;

/** The tower site of a hard seat's among `owned` that all its builders go to, or null: a tower shut while it rises
 *  to its next tier, else the first open site while fewer stand than the seat needs soon. */
export function towerFocusSite(world: World, ctx: SystemContext, owned: readonly Entity[]): Entity | null {
  const index = contentIndex(ctx.content);
  let site: Entity | null = null;
  let shut: Entity | null = null;
  let standing = 0;
  for (const e of owned) {
    const id = index.buildings.get(world.get(e, Building).buildingType)?.id;
    if (id === undefined || !TOWER_CONTENT_IDS.includes(id)) continue;
    if (world.has(e, Upgrading)) shut ??= e;
    if (isBuilt(world, e) || world.has(e, Upgrading)) standing++;
    else if (site === null && isServedConstructionSite(world, ctx.content, e)) site = e;
  }
  const first = shut ?? site;
  const player = first === null ? undefined : ownerOf(world, first);
  if (player === undefined || !computerProfileOf(world, player).guardsRoads) return null;
  if (shut !== null) return shut;
  if (standing < FOCUS_TOWERS_UNDER_PEACE) return site;
  if (ctx.tick < peaceDeadlineTick(world, player)) return null;
  return standing < (towersWanted(world, ctx, player, owned) ?? 0) ? site : null;
}

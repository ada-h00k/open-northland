import { ownerOf, Upgrading } from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { isBuilt } from '../../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../../context.js';
import { isTowerBuilding } from '../../../readviews/index.js';
import { isServedConstructionSite } from '../../../settlers/targets/index.js';
import { homeStockOf } from '../../home-stock.js';
import { peaceDeadlineTick } from '../../military/deadline.js';
import { setAside, sitesShortfalls } from '../supply/upgrade-supply.js';
import { towersWanted } from './tower-defence.js';

/** How many towers have every builder on them under peace (owner ruling: the economy first, the first tower about
 *  the end of the peace); after it, as many as the seat wants. Left to compete with a dozen sites, a lower tower
 *  that ten loads finish in five minutes stood unbuilt for half an hour with its stone in store (measured). */
const FOCUS_TOWERS_UNDER_PEACE = 1;

/** The tower site among a seat's `owned` buildings that all its builders go to, or null: a tower shut while it rises
 *  to its next tier, else the first open site while fewer stand than the seat needs soon and all it still lacks lies
 *  ready. The builders of a seat with bare stores waited by the tower for its stone, and its smithies waited for
 *  them (seen on wyspa_lupiezcow). */
export function towerFocusSite(world: World, ctx: SystemContext, owned: readonly Entity[]): Entity | null {
  let site: Entity | null = null;
  let shut: Entity | null = null;
  let standing = 0;
  for (const e of owned) {
    if (!isTowerBuilding(world, ctx, e)) continue;
    if (world.has(e, Upgrading)) shut ??= e;
    if (isBuilt(world, e) || world.has(e, Upgrading)) standing++;
    else if (site === null && isServedConstructionSite(world, ctx.content, e)) site = e;
  }
  const first = shut ?? site;
  const player = first === null ? undefined : ownerOf(world, first);
  if (player === undefined) return null;
  if (shut !== null) return shut;
  if (site === null || !goodsLieReady(world, ctx, player, owned, site)) return null;
  if (standing < FOCUS_TOWERS_UNDER_PEACE) return site;
  if (ctx.tick < peaceDeadlineTick(world, player)) return null;
  return standing < (towersWanted(world, ctx, player, owned) ?? 0) ? site : null;
}

/** Whether the seat holds all that `site` still lacks, past what its sites have on them. */
function goodsLieReady(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  site: Entity,
): boolean {
  const lacking = sitesShortfalls(world, ctx, [site]);
  if (lacking.size === 0) return true;
  const stock = homeStockOf(world, ctx, player);
  const aside = setAside(world, owned);
  for (const [good, units] of lacking) if (stock.units(good) - (aside.get(good) ?? 0) < units) return false;
  return true;
}

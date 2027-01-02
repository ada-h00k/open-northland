import type { ContentSet, HomeTax as HomeTaxRule } from '@open-northland/data';
import {
  Building,
  Female,
  FULL_HOME_TAX,
  HomeTax,
  isScriptedEconomySeat,
  Marriage,
  ownerOf,
  UnderConstruction,
} from '../../components/index.js';
import { ONE } from '../../core/fixed.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import type { System, SystemContext } from '../context.js';
import { houseRoster } from '../readviews/finished-houses.js';
import { hasNoTrade, homeTaxOf, isFighterJob, personJobOf } from '../readviews/index.js';
import { accessibleStockAmounts, recordUnstaffedOutput, setAccessibleStockAmount } from '../stores/index.js';
import { residentsOf } from './households.js';

// The home tax (owner's rule, not the original's). A nation's finished homes gather a good from the families
// that live and work there, faster the more of them share the home. A home holds one unit, and nothing gathers
// toward the next one until somebody takes it.

const taxedHomes = houseRoster('taxedHomes', (world, ctx, e) => {
  const home = world.tryGet(e, Building);
  if (home === undefined || home.built < ONE || world.has(e, UnderConstruction)) return false;
  return homeTaxOf(ctx.content, home) !== undefined;
});

/** Fill the bar of every taxed home with no unit in it for this second, and lay a unit where the bar is full. Moving in or out changes the pace from now on and leaves what the bar holds. */
export const homeTaxSystem: System = (world, ctx) => {
  // Caught up every tick, so a busy tick's building writes never pile past the feed's limit.
  const homes = taxedHomes(world, ctx);
  if (ctx.tick % TICKS_PER_SECOND !== 0) return;
  for (const home of homes) gatherTax(world, ctx, home);
};

function gatherTax(world: World, ctx: SystemContext, home: Entity): void {
  const owner = ownerOf(world, home);
  const rule = homeTaxOf(ctx.content, world.get(home, Building));
  if (rule === undefined || owner === undefined || isScriptedEconomySeat(world, owner)) return;
  const payers = payingFamiliesOf(world, ctx.content, home);
  const held = world.tryGet(home, HomeTax);
  if (held === undefined && payers === 0) return;
  const gained = taxLiesAt(world, home, rule) ? 0 : taxPerSecond(rule, payers);
  const reached = (held?.filled ?? 0) + gained;
  const due = reached >= FULL_HOME_TAX;
  const filled = due ? 0 : reached;
  if (held === undefined) world.add(home, HomeTax, { payers, filled });
  else if (held.payers !== payers || held.filled !== filled)
    Object.assign(world.mut(home, HomeTax), { payers, filled });
  if (!due) return;
  setAccessibleStockAmount(world, home, rule.goodType, 1);
  recordUnstaffedOutput(world, ctx, home, rule.goodType, 1);
  ctx.events.emit({ kind: 'homeTaxPaid', home });
}

function taxLiesAt(world: World, home: Entity, rule: HomeTaxRule): boolean {
  return (accessibleStockAmounts(world, home)?.get(rule.goodType) ?? 0) > 0;
}

/** What a home's bar gains in a second while `payers` families pay. */
export function taxPerSecond(rule: HomeTaxRule, payers: number): number {
  const seconds = rule.seconds[Math.min(payers, rule.seconds.length) - 1];
  return seconds === undefined ? 0 : Math.ceil(FULL_HOME_TAX / seconds);
}

/** How many families of `home` pay: a couple who both live there, the husband in a trade that is no soldier's
 *  or hero's. */
export function payingFamiliesOf(world: World, content: ContentSet, home: Entity): number {
  const residents = residentsOf(world, home);
  let paying = 0;
  for (const e of residents) {
    const spouse = world.has(e, Female) ? undefined : world.tryGet(e, Marriage)?.spouse;
    if (spouse === undefined || !residents.includes(spouse) || hasNoTrade(world, e)) continue;
    if (!isFighterJob(content, personJobOf(world, content, e))) paying++;
  }
  return paying;
}

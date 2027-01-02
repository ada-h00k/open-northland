import type { EquipClass } from '@open-northland/data';
import { assistantExperienceLimit, Equipment, unitsCarried } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { homeSettlers } from '../../ai-shared/home-roster.js';
import { assistantGrantGroupOf, learnsAtWork } from '../../assistant/grant-trades.js';
import { takesGrantedThrow } from '../../conflict/thrown.js';
import type { SystemContext } from '../../context.js';
import { packingPlaceIn } from '../../equipment/bundle.js';
import { drinkEquivalents, holdsAnyOf } from '../../equipment/drink-equivalents.js';
import { isFighterArmed } from '../../equipment/fighter-arms.js';
import { lineArmsOf } from '../../equipment/weapon-line.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { settlerUnderExperienceLimit } from '../../progression/raise-limit.js';
import { heldJobOf, isSoldier, mayChangeEquipment } from '../../readviews/index.js';

/** How the seat's men stand to a good they carry in the bag. */
export interface BagUse {
  /** The men it serves who carry one or have room for it, in a free place or a bundle. */
  readonly users: number;
  /** Those of them who carry one, or another good that does all it does. */
  readonly carrying: number;
}

const NO_USE: BagUse = { users: 0, carrying: 0 };

/** Whether settler `e` is one a good serves. */
type Serves = (world: World, ctx: SystemContext, e: Entity) => boolean;

/**
 * The {@link BagUse} of `good` over `player`'s people, by the takers the seat hands it to: a battle good by
 * its soldiers, an experience raise by the workers who learn at work and are under the seat's experience limit,
 * a company drink by the workers, anything else by every man. Costs the seat's fighters for a
 * battle good, its people at home for another; read each good once per decision.
 */
export function bagUseOf(world: World, ctx: SystemContext, player: number, good: number): BagUse {
  const equip = contentIndex(ctx.content).goods.get(good)?.equip;
  if (equip === undefined || equip.category !== 'misc') return NO_USE;
  const soldier = soldierTest(equip);
  const serves = soldier ?? civilTest(world, ctx, player, equip);
  const men =
    soldier === null ? homeSettlers(world, ctx, player) : ownedFightersOf(world, ctx.content, player);
  const same = drinkEquivalents(ctx.content, good, equip);
  let users = 0;
  let carrying = 0;
  for (let i = 0; i < men.length; i++) {
    const e = men[i] as Entity;
    if (!mayChangeEquipment(world, e) || !serves(world, ctx, e)) continue;
    const bag = world.tryGet(e, Equipment)?.misc;
    const held =
      bag !== undefined &&
      (unitsCarried(bag, good) > 0 || bag.some((slot) => slot !== null && holdsAnyOf(slot, same)));
    if (held) carrying++;
    else if (
      bag !== undefined &&
      !bag.includes(null) &&
      packingPlaceIn(ctx.content, bag, good, isSoldier(world, ctx.content, e)) < 0
    )
      continue;
    users++;
  }
  return { users, carrying };
}

/** The soldiers a battle good or a healing one serves, or null for any other good. Approximation: the cloak
 *  counts for every man, though the assistant hands it to fighters alone. */
function soldierTest(equip: EquipClass): Serves | null {
  if (equip.thrown !== undefined) return takesGrantedThrow;
  const arms = lineArmsOf(equip) ?? (equip.mend === undefined ? null : 'any');
  if (arms === null || equip.hidesAfterSeconds !== undefined) return null;
  return (world, ctx, e) => isSoldier(world, ctx.content, e) && isFighterArmed(world, ctx, e, arms);
}

function civilTest(world: World, ctx: SystemContext, player: number, equip: EquipClass): Serves {
  const { content } = ctx;
  // The seat grants both of these to its workers alone (`grants.ts`).
  if (equip.experienceGainPct !== undefined) {
    const limit = assistantExperienceLimit(world, player);
    return (_world, _ctx, e) => {
      const job = heldJobOf(world, content, e);
      return (
        job !== null && learnsAtWork(content, job) && settlerUnderExperienceLimit(world, ctx, e, job, limit)
      );
    };
  }
  if (equip.companyHoldSeconds !== undefined)
    return (_world, _ctx, e) => assistantGrantGroupOf(content, heldJobOf(world, content, e)) === 'workers';
  return () => true;
}

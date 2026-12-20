import type { WeaponArrowBlock } from '@open-northland/data';
import { isWildlife, Settler } from '../../../../../../components/index.js';
import type { Fixed } from '../../../../../../core/fixed.js';
import type { Entity, World } from '../../../../../../ecs/world.js';
import { armedWith } from '../../../../../conflict/weapons.js';
import type { SystemContext } from '../../../../../context.js';
import { soldierTraitsOf } from '../../../../../readviews/index.js';
import { HIT_DIRECTION_BIN, hitDirectionBinOf } from './damage.js';

const PERCENT = 100;

/**
 * The block that stops an arrow coming at person `victim` from `from`, if one does. Our rule: the
 * `arrowBlock` chance of the weapon he fights with is rolled first, then his nation's soldier trait,
 * each for an arrow from the front or a side, never one from behind. A roll is drawn only when its block
 * is possible, so a fight without one keeps its rng stream. The caller passes only arrows: a siege shot is
 * never blocked.
 */
export function rolledArrowBlock(
  world: World,
  ctx: SystemContext,
  victim: Entity,
  from: { readonly x: Fixed; readonly y: Fixed } | undefined,
): WeaponArrowBlock | undefined {
  if (!world.has(victim, Settler) || isWildlife(world, victim)) return undefined;
  const shield = armedWith(world, ctx, victim)?.weapon.arrowBlock;
  const natural = soldierTraitsOf(world, ctx.content, victim)?.arrowBlock;
  if (shield === undefined && natural === undefined) return undefined;
  if (hitDirectionBinOf(world, victim, from) === HIT_DIRECTION_BIN.BEHIND) return undefined;
  if (shield !== undefined && ctx.rng.int(PERCENT) < shield.chancePct) return shield;
  if (natural !== undefined && ctx.rng.int(PERCENT) < natural.chancePct) return natural;
  return undefined;
}

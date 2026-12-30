import type { ContentSet } from '@open-northland/data';
import { Equipment } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { type Fixed, fx, ONE } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import { applyEquipWear } from './wear.js';

const PERCENT = 100;

/** The live misc good that raises a bearer's experience: its slot, its percent, its rated uses, each one
 *  raw point of job experience it adds, and the percent of a piece it adds at full experience. */
export interface ExperienceRaise {
  readonly slot: number;
  readonly pct: number;
  readonly uses: number;
  readonly fullBonusPct: number;
}

/** What a raise that names no bonus at full experience adds there. */
const NO_FULL_BONUS_PCT = 0;

/** The first live misc slot of `e` whose good raises experience (`experienceGainPct`), so a second
 *  copy adds nothing; undefined when none is carried. */
export function carriedExperienceRaise(
  world: World,
  content: ContentSet,
  e: Entity,
): ExperienceRaise | undefined {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined) return undefined;
  for (let slot = 0; slot < misc.length; slot++) {
    const held = misc[slot];
    if (held == null || held.degreeOfUse >= ONE) continue;
    const equip = contentIndex(content).goods.get(held.goodType)?.equip;
    const pct = equip?.experienceGainPct;
    if (pct === undefined || equip?.uses === undefined) continue;
    const fullBonusPct = equip.fullExperienceBonusPct ?? NO_FULL_BONUS_PCT;
    return { slot, pct, uses: equip.uses, fullBonusPct };
  }
  return undefined;
}

/** A gain's raw experience `amount` at `pct` percent, truncating. */
export function raisedExperience(amount: number, pct: number): number {
  return Math.trunc((amount * pct) / PERCENT);
}

/** The wear of a raise that added `added` raw points of a good rated `uses`, rounded up so the good never
 *  outlasts its rating. */
function raiseWear(added: number, uses: number): Fixed {
  return fx.divCeil(fx.fromInt(added), fx.fromInt(uses));
}

/** Wear the raising good of `raise` by the `added` raw points of job experience it gave, or what a fight gain or
 *  a work at full experience counts as; it breaks once it has added its rated uses. */
export function spendExperienceRaise(world: World, e: Entity, raise: ExperienceRaise, added: number): void {
  if (added <= 0) return;
  applyEquipWear(world, e, 'misc', raise.slot, raiseWear(added, raise.uses));
}

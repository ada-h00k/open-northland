import type { MilitaryPlan } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { seatNation } from '../herd.js';

/** The armed classes of a field army, named as the recruit intents that fill them. */
export type FieldClass = 'trainSword' | 'trainBow' | 'trainSpear';

/**
 * What a nation makes its computer seat lean on in war (owner ruling: clear differences between the
 * nations). Targets, not promises: a class the seat cannot arm gives its part to the others, so the map's
 * resources and the workshops standing bend the mix. What a nation makes and nobody else does (its battle
 * draughts, thrown weapons and the like) is read off the content where it is made, never listed here.
 */
export interface NationLean {
  /** How often a match draws each military plan for the seat, against the others. */
  readonly plans: Readonly<Record<MilitaryPlan, number>>;
  /** The field army's parts per class while the seat can arm every one. */
  readonly field: Readonly<Record<FieldClass, number>>;
  /** Of the bows made for the army, the percent that are short. */
  readonly shortBowPct: number;
  /** Of the swords made for the army once the long one is earned, the percent that are short. */
  readonly shortSwordPct: number;
}

/** A seat whose nation has no lean of its own: a balanced mix. */
const COMMON: NationLean = {
  plans: { aggressive: 1, defensive: 1, harasser: 1, balanced: 1 },
  field: { trainSword: 3, trainBow: 4, trainSpear: 3 },
  shortBowPct: 50,
  shortSwordPct: 33,
};

/**
 * The lean per nation, by the tribe's stable content id. Owner ruling: the short bow serves as well as the
 * long one, half and half, the Saracens' stronger one more often; the shielded short sword is worth making
 * for the army, the Vikings' quicker one most. Owner ruling for the plans: Vikings and Saracens play the
 * more aggressive game and harass, Byzantines and Franks the more defensive one, about four matches in five;
 * no nation is barred from any plan, so a match still surprises. The figures are authored.
 */
const LEAN_BY_NATION: Readonly<Record<string, NationLean>> = {
  // The quicker short sword, the berserker's brew and the throwing axe all serve men in close combat.
  viking: {
    plans: { aggressive: 5, defensive: 1, harasser: 3, balanced: 1 },
    field: { trainSword: 5, trainBow: 3, trainSpear: 2 },
    shortBowPct: 50,
    shortSwordPct: 50,
  },
  // Smiths who forge more iron arms a batch, for men tougher in every armour.
  frank: {
    plans: { aggressive: 1, defensive: 5, harasser: 1, balanced: 3 },
    field: { trainSword: 4, trainBow: 3, trainSpear: 3 },
    shortBowPct: 50,
    shortSwordPct: 25,
  },
  // The better long sword, and archers for the Greek fire beside the catapults.
  byzantine: {
    plans: { aggressive: 1, defensive: 6, harasser: 1, balanced: 2 },
    field: { trainSword: 4, trainBow: 4, trainSpear: 2 },
    shortBowPct: 50,
    shortSwordPct: 25,
  },
  // The stronger short bow, and javelins for swordsmen and spearmen alike.
  saracen: {
    plans: { aggressive: 3, defensive: 1, harasser: 5, balanced: 1 },
    field: { trainSword: 2, trainBow: 5, trainSpear: 3 },
    shortBowPct: 67,
    shortSwordPct: 33,
  },
  // The quicker spear.
  egypt: {
    plans: { aggressive: 2, defensive: 3, harasser: 1, balanced: 4 },
    field: { trainSword: 2, trainBow: 3, trainSpear: 5 },
    shortBowPct: 50,
    shortSwordPct: 33,
  },
};

/** The lean of `player`'s seat, by the nation it places. */
export function seatNationLean(world: World, ctx: SystemContext, player: number): NationLean {
  const nation = seatNation(world, player);
  const id = nation === undefined ? undefined : contentIndex(ctx.content).tribes.get(nation)?.id;
  return (id === undefined ? undefined : LEAN_BY_NATION[id]) ?? COMMON;
}

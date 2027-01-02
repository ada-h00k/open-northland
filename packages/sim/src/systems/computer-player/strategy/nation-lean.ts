import type { MilitaryPlan } from '../../../components/index.js';
import { seatNation } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import type { Share } from '../difficulty.js';
import { minutesToTicks } from '../game-phase.js';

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
  /** Of the wait between raids its plan draws, the percent a seat of the nation waits. */
  readonly raidWaitPct: number;
  /** Whether a seat of the nation sends a raid out although it is lightly raided itself. */
  readonly raidsWhileRaided: boolean;
  readonly hold: HoldLean;
  /** How long past the end of its peace its army builds up at home before it marches out (`military.ts`). */
  readonly bidesTicks: number;
}

/** The tempo a nation keeps on a map won by standing in an area (owner ruling: Byzantines and Franks take it
 *  when they are strong and sit in it, Saracens press whoever holds it early and often, Vikings rest on
 *  fighting, Egypt plays the common game). The figures are authored. */
export interface HoldLean {
  /** Whether a band short of the strength to take the area sets out all the same, to camp before it and wait
   *  for its chance there; else it waits at home until it can take it. */
  readonly campsEarly: boolean;
  /** Once a rival has been paid there, the share of the usual edge over him a band goes in with. */
  readonly strikeEdge: Share;
  /** How much more of an enemy than usual it takes to make a band leave the area it stands in. */
  readonly sits: Share;
}

const WHOLE: Share = { num: 1, den: 1 };

/** How long a nation of the late game bides its time. Owner ruling: it would rather wait than attack early.
 *  Authored: in this while its army about doubles, so its first attack comes heavy. */
const LATE_GAME_BIDES_TICKS = minutesToTicks(25);

/** A seat whose nation has no lean of its own: a balanced mix. */
const COMMON: NationLean = {
  plans: { aggressive: 1, defensive: 1, harasser: 1, balanced: 1 },
  field: { trainSword: 3, trainBow: 4, trainSpear: 3 },
  shortBowPct: 50,
  shortSwordPct: 33,
  raidWaitPct: 100,
  raidsWhileRaided: false,
  hold: { campsEarly: true, strikeEdge: WHOLE, sits: WHOLE },
  bidesTicks: 0,
};

/**
 * The lean per nation, by the tribe's stable content id. Owner ruling: the short bow serves as well as the
 * long one, half and half, the Saracens' stronger one more often; the shielded short sword is worth making
 * for the army, the Vikings' most. Owner ruling for the plans: Vikings and Saracens play the
 * more aggressive game and harass, Byzantines and Franks the more defensive one, about four matches in five;
 * no nation is barred from any plan, so a match still surprises. Owner ruling for the raids: the Saracens,
 * whom a long walk costs little, raid most, even while raided themselves, the Vikings at their plan's own
 * pace, the Egyptians less, the Franks and Byzantines seldom. The figures are authored.
 */
const LEAN_BY_NATION: Readonly<Record<string, NationLean>> = {
  // The default nation, resting on its fighters: the berserker's brew and the throwing axe both serve men in
  // close combat.
  viking: {
    plans: { aggressive: 5, defensive: 1, harasser: 3, balanced: 1 },
    field: { trainSword: 5, trainBow: 3, trainSpear: 2 },
    shortBowPct: 50,
    shortSwordPct: 50,
    raidWaitPct: 100,
    raidsWhileRaided: false,
    hold: { campsEarly: true, strikeEdge: { num: 9, den: 10 }, sits: WHOLE },
    bidesTicks: 0,
  },
  // Smiths who forge more iron arms a batch, for men tougher in every armour. It waits for the late
  // game.
  frank: {
    plans: { aggressive: 1, defensive: 5, harasser: 1, balanced: 3 },
    field: { trainSword: 4, trainBow: 3, trainSpear: 3 },
    shortBowPct: 50,
    shortSwordPct: 25,
    raidWaitPct: 200,
    raidsWhileRaided: false,
    hold: { campsEarly: false, strikeEdge: WHOLE, sits: { num: 4, den: 3 } },
    bidesTicks: LATE_GAME_BIDES_TICKS,
  },
  // The better long sword, and archers for the Greek fire beside the catapults. It waits for the late game.
  byzantine: {
    plans: { aggressive: 1, defensive: 6, harasser: 1, balanced: 2 },
    field: { trainSword: 4, trainBow: 4, trainSpear: 2 },
    shortBowPct: 50,
    shortSwordPct: 25,
    raidWaitPct: 200,
    raidsWhileRaided: false,
    hold: { campsEarly: false, strikeEdge: WHOLE, sits: { num: 4, den: 3 } },
    bidesTicks: LATE_GAME_BIDES_TICKS,
  },
  // The stronger short bow, and javelins, which its swordsmen and spearmen throw alike.
  saracen: {
    plans: { aggressive: 3, defensive: 1, harasser: 5, balanced: 1 },
    field: { trainSword: 2, trainBow: 5, trainSpear: 3 },
    shortBowPct: 67,
    shortSwordPct: 33,
    raidWaitPct: 45,
    raidsWhileRaided: true,
    hold: { campsEarly: true, strikeEdge: { num: 3, den: 4 }, sits: WHOLE },
    bidesTicks: 0,
  },
  // The quicker spear, and otherwise a balanced hand: its druids' brews and its storm set it apart.
  egypt: {
    plans: { aggressive: 2, defensive: 3, harasser: 1, balanced: 4 },
    field: { trainSword: 2, trainBow: 3, trainSpear: 5 },
    shortBowPct: 50,
    shortSwordPct: 33,
    raidWaitPct: 140,
    raidsWhileRaided: false,
    hold: { campsEarly: true, strikeEdge: WHOLE, sits: WHOLE },
    bidesTicks: 0,
  },
};

/** The lean of `player`'s seat, by the nation it places. */
export function seatNationLean(world: World, ctx: SystemContext, player: number): NationLean {
  const nation = seatNation(world, player);
  const id = nation === undefined ? undefined : contentIndex(ctx.content).tribes.get(nation)?.id;
  return (id === undefined ? undefined : LEAN_BY_NATION[id]) ?? COMMON;
}

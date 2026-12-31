import type { PeaceMinutes, SessionRules } from '@open-northland/lockstep';

/** What every ranked match is played by, on a relay and in training against the computer player. */

/** The sim's `FOG_MODE.CLASSIC_FOG_OF_WAR`, the fog a fresh room starts with; a test pins it. */
export const RANKED_FOG = 2;

/** The colours a ranked player may pick, by id from 0: every one the game draws. The data package's
 *  `PLAYER_COLOR_NAMES`; a test pins it. */
export const RANKED_COLOR_COUNT = 24;
/** The first of them a random colour comes from: the original's ten, which are told apart at a glance where
 *  many of the later shades are not. A choice; a test pins the number. */
export const RANKED_RANDOM_COLORS = 10;

/** What a player of a ranked match asked to wear; null for a random colour. */
export type RankedColorChoice = number | null;

/** What everybody in a ranked match wears. */
export interface RankedColors {
  /** In the order of the choices. */
  readonly players: readonly number[];
  /** By the colour a camp of the map's own was made with, the one it wears instead: a camp in a player's
   *  colour would pass for that player's. */
  readonly camps: ReadonlyMap<number, number>;
}

/** The colours of a match between players who chose `choices`, no two alike, on a map whose own camps wear
 *  `camps`. `random` gives a whole number from 0 up to its argument, itself left out. */
export function rankedColors(
  choices: readonly RankedColorChoice[],
  camps: readonly number[],
  random: (below: number) => number,
): RankedColors {
  const worn = new Set([...camps, ...choices.filter((choice) => choice !== null)]);
  /** One of the colours nobody wears, of which `MAX_SEATS` always leave some. */
  const unworn = (pick: (below: number) => number): number => {
    const free = Array.from({ length: RANKED_COLOR_COUNT }, (_, color) => color).filter(
      (color) => !worn.has(color),
    );
    const plain = free.filter((color) => color < RANKED_RANDOM_COLORS);
    const from = plain.length > 0 ? plain : free;
    const color = from[pick(from.length)];
    if (color === undefined) throw new Error('no player colour is left');
    worn.add(color);
    return color;
  };
  const players = choices.map((choice) => choice ?? unworn(random));
  const moved = new Set(camps.filter((color) => players.includes(color)));
  return { players, camps: new Map([...moved].map((color) => [color, unworn(() => 0)])) };
}

/** The rules of a match with `peace`: those of a fresh room, null being the standard game, but without
 *  papers. */
export function rankedRules(peace: PeaceMinutes | null): SessionRules {
  return {
    fog: RANKED_FOG,
    progression: true,
    needs: true,
    weather: null,
    dayNight: null,
    alliedVision: true,
    peace,
    storageCapacity: null,
    basicYield: null,
    oreYield: null,
    papers: false,
    aiDamage: null,
    playerDamage: null,
    buildingCost: null,
    buildingHitpoints: null,
    aiHitpoints: null,
    playerHitpoints: null,
    needsRate: null,
    workSlowdown: null,
    populationLimit: null,
    learningSlowdown: null,
    productionCost: null,
    childGrowth: null,
    aiLoot: null,
    playerLoot: null,
  };
}

import type { PeaceMinutes, SessionRules } from '@open-northland/lockstep';

/** What every ranked match is played by, on a relay and in training against the computer player. */

/** The sim's `FOG_MODE.CLASSIC_FOG_OF_WAR`, the fog a fresh room starts with; a test pins it. */
export const RANKED_FOG = 2;

/** The colours of the first and the second seat of a pair, blue and green. Red, the usual second colour,
 *  is also worn by maps' own scripted camps, which would pass for the second player's. */
export const RANKED_COLORS = [0, 4] as const;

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

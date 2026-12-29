import type { HudSummaryDeps } from '../../src/hud/dom/system/summary.js';
import { NO_SHORTAGES } from '../../src/hud/summary/shortages.js';

/** The summary bar's reads of a seat that has nothing, wants nothing and makes no drink. */
export const emptySummaryDeps = (over: Partial<HudSummaryDeps> = {}): HudSummaryDeps => ({
  paintGood: () => {},
  goodIdOf: () => undefined,
  goodLabel: (goodId) => goodId,
  ownDrink: () => null,
  shortages: () => NO_SHORTAGES,
  civiliansOnCourse: () => 0,
  ...over,
});

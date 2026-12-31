import type { HudSummaryDeps } from '../../src/hud/dom/system/summary.js';
import { NO_SHORTAGES } from '../../src/hud/summary/shortages.js';

const NOTHING_MADE: ReadonlySet<string> = new Set();

/** The summary bar's reads of a seat that has nothing, wants nothing and makes nothing. */
export const emptySummaryDeps = (over: Partial<HudSummaryDeps> = {}): HudSummaryDeps => ({
  paintGood: () => {},
  goodIdOf: () => undefined,
  goodLabel: (goodId) => goodId,
  madeGoods: () => NOTHING_MADE,
  shortages: () => NO_SHORTAGES,
  civiliansOnCourse: () => 0,
  housing: () => ({ families: 0, places: 0 }),
  carriers: () => new Map(),
  ...over,
});

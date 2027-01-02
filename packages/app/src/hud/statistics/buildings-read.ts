import type { BuildingReport, BuildingStage, PlayerBuildingsView } from '@open-northland/sim';
import type { StatisticsRange } from './reads.js';

/** Where the range starts and which of the read's windows sums it; `at` is null for the whole game. Null
 *  for a range the read has no window of. */
export interface RangeRead {
  readonly fromTick: number;
  readonly at: number | null;
}

export function rangeRead(view: PlayerBuildingsView, range: StatisticsRange): RangeRead | null {
  if (range === null) return { fromTick: 0, at: null };
  const at = view.windows.findIndex((window) => window.minutes === range);
  const window = view.windows[at];
  return window === undefined ? null : { fromTick: window.fromTick, at };
}

const stageRank = (stage: BuildingStage): number => (stage === 'site' ? 1 : 0);

/** The order a type's buildings are numbered in: finished ones first, then sites, each ascending by id. */
export const byNumber = (a: BuildingReport, b: BuildingReport): number =>
  stageRank(a.stage) - stageRank(b.stage) || a.entity - b.entity;

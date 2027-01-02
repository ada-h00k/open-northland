import { diag } from '@open-northland/platform/log';
import type { BuildingReport, BuildingStage, PlayerBuildingsView } from '@open-northland/sim';
import type { StatisticsRange } from './reads.js';
import { liveReadDue, NEVER_READ, type StatisticsTabDeps } from './tab.js';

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

/** A tab's live read of the seat's buildings, answered a frame or more after it is asked for. */
export interface LiveBuildingsRead {
  /** Ask afresh when the last read is due again; true when it was. */
  readIfDue(): boolean;
  /** Make the next read due whatever the tick. */
  expire(): void;
  /** The seat changed: drop the answer on its way and make the next read due. */
  forget(): void;
}

export function createLiveBuildingsRead(
  deps: Pick<StatisticsTabDeps, 'tick' | 'buildingsReport'>,
  onRead: (view: PlayerBuildingsView | null) => void,
): LiveBuildingsRead {
  let readAt = NEVER_READ;
  let reading = false;
  let seatEpoch = 0;

  const read = (): void => {
    if (reading) return;
    reading = true;
    const epoch = seatEpoch;
    deps
      .buildingsReport()
      .then((view) => {
        if (epoch === seatEpoch) onRead(view);
      })
      .catch((error: unknown) => diag.warn('hud', `statistics buildings read: ${String(error)}`))
      .finally(() => {
        reading = false;
        // The new seat asked while the old one's answer was on its way, so it is still owed a read.
        if (epoch !== seatEpoch) readAt = NEVER_READ;
      });
  };

  return {
    readIfDue() {
      const tick = deps.tick();
      if (!liveReadDue(tick, readAt)) return false;
      readAt = tick;
      read();
      return true;
    },
    expire() {
      readAt = NEVER_READ;
    },
    forget() {
      seatEpoch += 1;
      readAt = NEVER_READ;
    },
  };
}

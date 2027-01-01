import { entitiesWith, type WorldSnapshot } from '@open-northland/sim';
import { hiddenFromSeat } from '@open-northland/world/game/snapshot/index';
import { pickableSeat, type ViewerSeat } from '@open-northland/world/game/viewer-seat';

const NOBODY: ReadonlySet<number> = new Set();

/** The people who hide from `viewer` (`Hiding`): none on the whole map. Answers the same set until somebody
 *  hides, shows himself or the viewer changes. Costs the people who carry a hiding good. */
export function createHiddenPeople(viewer: ViewerSeat): (snapshot: WorldSnapshot) => ReadonlySet<number> {
  let held = NOBODY;
  let read: WorldSnapshot | undefined;
  let viewed = -1;
  return (snapshot) => {
    if (snapshot === read && viewer.version() === viewed) return held;
    read = snapshot;
    viewed = viewer.version();
    const seat = pickableSeat(viewer);
    const hidden = entitiesWith(snapshot, 'Hiding').filter((e) => hiddenFromSeat(e, seat));
    if (hidden.length !== held.size || hidden.some((e) => !held.has(e.id)))
      held = hidden.length === 0 ? NOBODY : new Set(hidden.map((e) => e.id));
    return held;
  };
}

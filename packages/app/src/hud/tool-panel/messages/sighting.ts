import {
  entitiesWith,
  FOG_STATE,
  type FogView,
  type HalfCellNode,
  systems,
  type WorldSnapshot,
} from '@open-northland/sim';
import {
  actorsOf,
  isHiding,
  ownerPlayerOf,
  type SnapshotEntity,
} from '@open-northland/world/game/snapshot/index';
import { nodeOf } from './raise.js';

/** Where the viewer sees a seat, which its first-contact, stance and defeat notes jump to; null for
 *  nowhere in sight. */
export type SightingOf = (player: number) => HalfCellNode | null;

/**
 * Where the viewer sees `player`: a settler or building, then a vehicle, on a cell in sight, lowest id
 * first; failing those one of `departed`, the bodies this frame removed. A null `fog` takes any cell.
 * Explored ground does not count, as a RECON map reads its unexplored cells as explored.
 */
export function sightingOf(
  snapshot: WorldSnapshot,
  player: number,
  fog: Pick<FogView, 'stateAt'> | null,
  departed: readonly SnapshotEntity[] = [],
): HalfCellNode | null {
  const inSight = (e: SnapshotEntity): HalfCellNode | null => {
    if (ownerPlayerOf(e) !== player || isHiding(e)) return null;
    const at = nodeOf(e, snapshot.tick);
    if (at === null || fog === null) return at;
    const { cx, cy } = systems.cellOfNode(at.hx, at.hy);
    return fog.stateAt(cx, cy) === FOG_STATE.VISIBLE ? at : null;
  };
  for (const bodies of [actorsOf(snapshot), entitiesWith(snapshot, 'Vehicle'), departed]) {
    for (const e of bodies) {
      const seen = inSight(e);
      if (seen !== null) return seen;
    }
  }
  return null;
}

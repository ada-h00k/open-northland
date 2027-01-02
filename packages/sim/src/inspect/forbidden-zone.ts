import { isPlainRecord } from '../core/plain-value.js';
import type { WorldSnapshot } from './snapshot.js';
import { entitiesWith } from './snapshot-indexes.js';

const NO_RUNS: readonly number[] = [];

/** The cells of `player`'s forbidden zone as the `start, end` runs of `ForbiddenZone`: one list until he
 *  paints again, empty while he has painted none. */
export function forbiddenZoneView(snapshot: WorldSnapshot, player: number): readonly number[] {
  for (const entity of entitiesWith(snapshot, 'ForbiddenZone')) {
    const raw = entity.components.ForbiddenZone;
    if (isPlainRecord(raw) && raw.player === player && Array.isArray(raw.runs)) return raw.runs as number[];
  }
  return NO_RUNS;
}

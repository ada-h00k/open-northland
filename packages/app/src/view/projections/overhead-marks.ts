// The Pixi-free entry: the root barrel would drag Pixi into headless callers.
import { isIndoorSettler, ONE } from '@open-northland/render/data';
import {
  bucketsReach,
  entityById,
  indexesOf,
  type SnapshotIndexSpec,
  type TileBox,
  type TileBuckets,
  type WorldSnapshot,
} from '@open-northland/sim';
import { positionOf, type SnapshotEntity } from '@open-northland/world/game/snapshot/index';

/** Reused output of the box query; the slots past a query's count hold earlier frames' bodies. */
const boxed: SnapshotEntity[] = [];

/** Whom {@link overheadMarks} reads in a box. */
interface OverheadCandidates {
  /** Those that may wear a mark whatever the selection. */
  readonly wearers: SnapshotIndexSpec<TileBuckets<SnapshotEntity>>;
  readonly selected: ReadonlySet<number> | undefined;
}

/**
 * The marks `markOf` hangs over people and animals out of doors, each at the place its wearer stands,
 * ascending by id. Only the candidates standing in `box` are read; no box reads the whole map.
 */
export function overheadMarks<M extends { readonly id: number }>(
  snapshot: WorldSnapshot,
  candidates: OverheadCandidates,
  box: TileBox | undefined,
  markOf: (e: SnapshotEntity, at: { readonly x: number; readonly y: number }) => M | undefined,
): M[] {
  const out: M[] = [];
  const read = box === undefined ? snapshot.entities : boxed;
  const count = box === undefined ? read.length : collectCandidates(snapshot, box, candidates);
  for (let i = 0; i < count; i++) {
    const e = read[i] as SnapshotEntity;
    // The scene draws nobody indoors to hang a mark over.
    if (isIndoorSettler(snapshot, e.components)) continue;
    const at = positionOf(e, snapshot.tick);
    if (at === undefined) continue;
    // The buckets hold a walker by where its leg starts; the box keeps it where it stands now.
    if (box !== undefined && !bucketsReach(box, at.x / ONE, at.y / ONE)) continue;
    const mark = markOf(e, at);
    if (mark !== undefined) out.push(mark);
  }
  return box === undefined ? out : out.sort((a, b) => a.id - b.id);
}

/** The candidates in `box`'s position buckets, written over {@link boxed}: the indexed wearers, then the
 *  selected ones the index does not hold. Returns the count. */
function collectCandidates(
  snapshot: WorldSnapshot,
  box: TileBox,
  { wearers, selected }: OverheadCandidates,
): number {
  const indexed = indexesOf(snapshot).get(wearers);
  let count = indexed.collect(box, boxed);
  for (const id of selected ?? []) {
    if (indexed.has(id)) continue;
    const e = entityById(snapshot, id);
    const at = e === undefined ? undefined : positionOf(e, snapshot.tick);
    if (e !== undefined && at !== undefined && bucketsReach(box, at.x / ONE, at.y / ONE)) boxed[count++] = e;
  }
  return count;
}

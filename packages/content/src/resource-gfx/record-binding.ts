import type { LayeredBobRef, ResourceTypeBinding } from '@open-northland/render';
import type { GatheringNodeRef } from './refs.js';

/** The draw of one `[GfxLandscape]` record, which its entity names by the record's index. */
export interface RecordRef {
  readonly gfxIndex: number;
  readonly node: GatheringNodeRef;
}

export function recordAtlasStems(refs: readonly RecordRef[]): Set<string> {
  return new Set(refs.map((r) => r.node.stem));
}

/**
 * Reduce the refs to a binding keyed under each record's `gfxIndex`, one frame each. `default` is the first
 * loaded record's frame, what an entity with no record tag draws; `undefined` when no family of them loaded,
 * so it falls back to the placeholder.
 */
export function buildRecordBinding(
  refs: readonly RecordRef[],
  loaded: ReadonlySet<string>,
): ResourceTypeBinding | undefined {
  const byGfxIndex: Record<number, readonly LayeredBobRef[]> = {};
  let fallback: LayeredBobRef | undefined;
  for (const r of refs) {
    if (!loaded.has(r.node.stem)) continue;
    const ref: LayeredBobRef = { layer: r.node.stem, bob: r.node.bob };
    byGfxIndex[r.gfxIndex] = [ref];
    fallback ??= ref;
  }
  if (fallback === undefined) return undefined;
  return { byGood: {}, byGfxIndex, default: fallback };
}

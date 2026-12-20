import type { AtomicLookOf } from '@open-northland/render';
import type { ContentIr } from './rows.js';

/** The looks the IR's clips borrow from another class, by tribe, job and atomic. */
export function atomicLookLookup(ir: ContentIr | null): AtomicLookOf {
  const byAtomic = new Map<number, Map<number, Map<number, number>>>();
  for (const row of ir?.gfxAtomics ?? []) {
    if (row.lookJob === undefined) continue;
    let byTribe = byAtomic.get(row.action);
    if (byTribe === undefined) {
      byTribe = new Map();
      byAtomic.set(row.action, byTribe);
    }
    let byJob = byTribe.get(row.tribe);
    if (byJob === undefined) {
      byJob = new Map();
      byTribe.set(row.tribe, byJob);
    }
    byJob.set(row.job, row.lookJob);
  }
  return (tribe, jobType, atomicId) => byAtomic.get(atomicId)?.get(tribe)?.get(jobType);
}

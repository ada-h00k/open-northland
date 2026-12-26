import type { ContentIr } from '../ir/rows.js';
import type { RecordRef } from './record-binding.js';
import { nodeRefFrom } from './refs.js';

/** The draw of every record a hunters' house's signs lie on the map as, in record order. */
export function resolveGameSignRefs(ir: ContentIr | null): RecordRef[] {
  const types = new Set(
    (ir?.buildings ?? []).flatMap((b) => b.game?.signs.map((s) => s.landscapeType) ?? []),
  );
  return (ir?.landscapeGfx ?? []).flatMap((rec) => {
    const node = types.has(rec.logicType) ? nodeRefFrom(rec) : undefined;
    return node === undefined ? [] : [{ gfxIndex: rec.index, node }];
  });
}

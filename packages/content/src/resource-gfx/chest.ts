import type { ContentIr } from '../ir/rows.js';
import { chestKindByLogicType } from '../map/resources.js';
import type { RecordRef } from './record-binding.js';
import { nodeRefFrom } from './refs.js';

/** Every chest record's draw, keyed by record index, in record order. */
export function resolveChestRefs(ir: ContentIr | null): RecordRef[] {
  const out: RecordRef[] = [];
  if (ir === null) return out;
  const kindByLogicType = chestKindByLogicType(ir);
  const editNames = new Set<string>();
  for (const rec of ir.landscapeGfx ?? []) {
    if (!kindByLogicType.has(rec.logicType) || rec.editName === undefined) continue;
    editNames.add(rec.editName);
    editNames.add(`${rec.editName} open`);
  }
  for (const rec of ir.landscapeGfx ?? []) {
    if (!kindByLogicType.has(rec.logicType) && (rec.editName === undefined || !editNames.has(rec.editName))) {
      continue;
    }
    const node = nodeRefFrom(rec);
    if (node !== undefined) out.push({ gfxIndex: rec.index, node });
  }
  return out;
}

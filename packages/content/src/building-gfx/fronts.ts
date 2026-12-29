import { type BuildingFrontRef, bobKey } from '@open-northland/render';
import type { ContentIr } from '../ir/rows.js';
import { recordLevelKey } from './doors.js';
import { pageOf } from './look-art.js';

/** The parts standing in front of each finished body that has some, keyed by the body's `bobKey`: a front row
 *  belongs to the body its own `[GfxHouse]` record draws at the same level and palette. */
export function frontsByBody(ir: ContentIr | null): Record<string, readonly BuildingFrontRef[]> {
  const byRecord = new Map<string, BuildingFrontRef[]>();
  for (const row of ir?.buildingFronts ?? []) {
    const key = recordLevelKey(row);
    const parts = byRecord.get(key) ?? [];
    parts.push({ bob: row.bobId, y: row.y });
    byRecord.set(key, parts);
  }
  const out: Record<string, readonly BuildingFrontRef[]> = {};
  if (byRecord.size === 0) return out;
  for (const body of ir?.buildingBobs ?? []) {
    const parts = byRecord.get(recordLevelKey(body));
    if (parts === undefined) continue;
    const page = pageOf(body);
    out[bobKey(page === null ? { bob: body.bobId } : { bob: body.bobId, layer: page })] = parts;
  }
  return out;
}

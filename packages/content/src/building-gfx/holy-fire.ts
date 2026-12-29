import type { HolyFireBinding, HolyFireLookup, HolyFirePoint } from '@open-northland/render';
import { ETERNAL_FIRE_EFFECT_NAMES, HOLY_FIRE_EFFECT_NAME } from '../ir/joins.js';
import type { ContentIr } from '../ir/rows.js';
import type { LookSource } from './look-art.js';

/**
 * Each look's holy-fire points per stage, from its house record's rows at the stage's record level. A
 * prayer site's fire is perpetual, an eternal point burns on any house.
 */
export function holyFireLookup(
  ir: ContentIr | null,
  sources: readonly (LookSource | undefined)[],
): HolyFireLookup {
  const prayerSites = new Set<number>();
  for (const b of ir?.buildings ?? []) {
    if (b.prayerSite !== undefined && b.typeId !== undefined) prayerSites.add(b.typeId);
  }
  const byRecordLevel = new Map<string, HolyFireBinding & { points: HolyFirePoint[] }>();
  for (const row of ir?.buildingHolyFirePoints ?? []) {
    const key = `${row.tribeId}|${row.typeId}|${row.editName}|${row.level}`;
    const point: HolyFirePoint = {
      x: row.x,
      y: row.y,
      ...(row.eternal === undefined ? {} : { eternal: ETERNAL_FIRE_EFFECT_NAMES[row.eternal] }),
    };
    const binding = byRecordLevel.get(key);
    if (binding !== undefined) binding.points.push(point);
    else {
      byRecordLevel.set(key, {
        name: HOLY_FIRE_EFFECT_NAME,
        points: [point],
        perpetual: prayerSites.has(row.typeId),
      });
    }
  }
  const stages = sources.map((source) =>
    source?.stageLevels.map((level) =>
      byRecordLevel.get(`${source.record.tribeId}|${source.typeId}|${source.record.editName}|${level}`),
    ),
  );
  return (look, level) => {
    const source = sources[look];
    return source === undefined ? undefined : stages[look]?.[level - source.level];
  };
}

import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { contentIndex } from '../../../src/core/content-index.js';
import { buildingTypeByContentId, tierRow } from '../../../src/systems/ai-shared/content-lookup.js';
import { rowPlan } from '../../../src/systems/computer-player/workforce/staffing-rows.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { topTowerContent } from '../../fixtures/single-tower.js';
import { aiSim, ctxOf } from '../computer-player/support.js';

describe('tierRow', () => {
  const content = topTowerContent();
  const rowOf = (id: string, table: Readonly<Record<string, string>>): string | undefined => {
    const type = buildingTypeByContentId(content, id);
    if (type === undefined) throw new Error(`setup: no ${id}`);
    return tierRow(contentIndex(content), table, type);
  };

  it('plays a level without a row of its own by the nearest one below it that has one', () => {
    expect(rowOf('tower_02', { tower_00: 'low', tower_01: 'upper' })).toBe('upper');
    expect(rowOf('tower_02', { tower_00: 'low' })).toBe('low');
    expect(rowOf('tower_02', { tower_01: 'upper', tower_02: 'own' })).toBe('own');
  });

  it('takes no row from a level above or from another chain', () => {
    expect(rowOf('tower_00', { tower_01: 'upper', tower: 'single' })).toBeUndefined();
  });
});

it('staffs the level above a planned workshop as that workshop', () => {
  const renamed = new Map([
    ['tower_01', 'work_armory_01'],
    ['tower_02', 'work_armory_02'],
  ]);
  const base = topTowerContent();
  const content = parseContentSet(
    withLooks({
      ...base,
      buildings: base.buildings.map((b) =>
        renamed.has(b.id) ? { ...b, id: renamed.get(b.id) ?? b.id, kind: 'workplace' } : b,
      ),
    }),
  );
  const ctx = { ...ctxOf(aiSim(1, content)), content };
  const planOf = (id: string) => {
    const type = buildingTypeByContentId(content, id);
    if (type === undefined) throw new Error(`setup: no ${id}`);
    return rowPlan(ctx, type).plan;
  };
  expect(planOf('work_armory_01')).toMatchObject({ operatorMin: 2, carrierTarget: 1 });
  expect(planOf('work_armory_02')).toEqual(planOf('work_armory_01'));
});

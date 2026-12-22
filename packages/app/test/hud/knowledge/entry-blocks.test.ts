import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { describe, expect, it } from 'vitest';
import {
  FRANK,
  knowledgeContent,
  nationScopedContent,
  VIKING,
} from '../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import {
  animalBlocks,
  buildingBlocks,
  buildingCapacity,
  capacityShows,
  categoryRows,
  goodBlocks,
  jobBlocks,
  jobFamily,
  jobsLedTo,
  levelChain,
  missingTech,
  placeOf,
  rawCostAddsSteps,
  tribeWeapons,
  vehicleHolds,
} from '../../../src/hud/knowledge/entry-blocks.js';

const HERO_UNARMED = 42;
const SOLDIER = 31;
const TRADE = 8;

const base = (): KnowledgeBase => createKnowledgeBase(knowledgeContent());

describe('entry places', () => {
  it('files a weapon good under arms and bread under goods', () => {
    const b = base();
    expect(placeOf(b, { kind: 'good', id: 'spear_wooden' })).toMatchObject({
      category: 'arms',
      family: 'weapon',
    });
    expect(placeOf(b, { kind: 'good', id: 'armor_leather' }).family).toBe('armour');
    expect(placeOf(b, { kind: 'good', id: 'bread' }).category).toBe('goods');
  });

  it('lists a good and a vehicle only while a nation that may have them is picked', () => {
    const b = createKnowledgeBase(nationScopedContent());
    const ids = (category: 'goods' | 'vehicles', tribe: number) =>
      categoryRows(b, category, tribe).map((row) => row.entry.id);
    expect(ids('goods', VIKING)).not.toContain('bread');
    expect(ids('goods', FRANK)).toContain('bread');
    expect(ids('vehicles', VIKING)).toEqual([]);
    expect(ids('vehicles', FRANK)).toEqual(['handcart']);
  });
});

describe('block selection', () => {
  const good = (over: Partial<KnowledgeGood>): KnowledgeGood => {
    const row = base().goods[0];
    if (row === undefined) throw new Error('fixture has a good');
    return { ...row, equip: null, meal: null, ...over };
  };
});

describe('building facts', () => {
});

describe('raw cost', () => {
});

describe('vehicles', () => {
});

describe('tribes', () => {
});

describe('jobs', () => {
});

function rowOf(b: KnowledgeBase) {
  const row = b.weapons.get(VIKING)?.[0];
  if (row === undefined) throw new Error('fixture has a weapon');
  return { ...row, usable: true, goodType: 39 };
}

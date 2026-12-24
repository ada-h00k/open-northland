import { JOB_DRYER, JOB_HERO_UNARMED, JOB_SOLDIER_CROSSBOW } from '@open-northland/content/catalog/jobs';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { describe, expect, it } from 'vitest';
import {
  FRANK,
  knowledgeContent,
  nationScopedContent,
  VIKING,
} from '../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import { categoryRows, jobFamily, placeOf } from '../../../src/hud/knowledge/entry-blocks.js';

const base = (): KnowledgeBase => createKnowledgeBase(knowledgeContent());

describe('job families', () => {
  it('reads the crossbowman as a soldier and the dryer numbered beside him as a trade', () => {
    expect(jobFamily({ typeId: JOB_SOLDIER_CROSSBOW })).toBe('soldier');
    expect(jobFamily({ typeId: JOB_DRYER })).toBe('trade');
    expect(jobFamily({ typeId: JOB_HERO_UNARMED })).toBe('hero');
  });
});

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

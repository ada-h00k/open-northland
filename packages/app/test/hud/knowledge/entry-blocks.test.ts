import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { describe, expect, it } from 'vitest';
import { knowledgeContent } from '../../../../content/test/support/knowledge-content.js';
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
  tribeDifferences,
  tribeHeroes,
  tribeOwnGoods,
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
  it('lists the goods one nation alone makes', () => {
    const b = base();
    const [first, second] = b.goods;
    if (first === undefined || second === undefined) throw new Error('fixture has two goods');
    const goodMakers = new Map([
      [first.typeId, new Set([FRANK])],
      [second.typeId, new Set([FRANK, VIKING])],
    ]);
    const only = { ...b, goodMakers };
    expect(tribeOwnGoods(only, FRANK)).toEqual([first]);
    expect(tribeOwnGoods(only, VIKING)).toEqual([]);
  });
});

describe('jobs', () => {
});

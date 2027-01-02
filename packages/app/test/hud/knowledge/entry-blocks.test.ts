import { JOB_DRYER, JOB_HERO_UNARMED, JOB_SOLDIER_CROSSBOW } from '@open-northland/content/catalog/jobs';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { describe, expect, it } from 'vitest';
import {
  FRANK,
  GOOD,
  knowledgeContent,
  nationScopedContent,
  SMITH_JOB,
  VIKING,
} from '../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import {
  categoryRows,
  jobFamily,
  missingTech,
  placeOf,
  schoolCourses,
} from '../../../src/hud/knowledge/entry-blocks.js';

const base = (): KnowledgeBase => createKnowledgeBase(knowledgeContent());

describe('job families', () => {
  it('reads the crossbowman as a soldier and the dryer numbered beside him as a trade', () => {
    expect(jobFamily({ typeId: JOB_SOLDIER_CROSSBOW })).toBe('soldier');
    expect(jobFamily({ typeId: JOB_DRYER })).toBe('trade');
    expect(jobFamily({ typeId: JOB_HERO_UNARMED })).toBe('hero');
  });
});

describe('the discoveries a locked building waits for', () => {
  const named = (id: number) => ({ id, name: `row ${id}` });
  const opener = { house: 7, tribes: [named(FRANK)] };
  const practice = { route: 'need', amount: 5, experience: [], fromJobs: [] } as const;
  const tech = {
    jobs: [named(1), named(2)],
    goods: [named(3), named(4)],
    works: [practice],
    houses: [opener],
  };
  const locked = { kind: 'locked', missing: ['row 4 (row 1, 3/10)'], jobs: [2], goods: [4] } as const;

  it('keeps the missing rows, a good worded with its progress too, and the building open to the seat', () => {
    expect(missingTech(base(), tech, { ...locked, houses: [named(7)], lacksWorks: false })).toEqual({
      jobs: [named(2)],
      goods: [named(4)],
      works: [],
      houses: [opener],
    });
    expect(missingTech(base(), tech, { ...locked, houses: [], lacksWorks: false }).houses).toEqual([]);
  });

  it('keeps the works while nobody has done them', () => {
    const waits = { ...locked, houses: [] };
    expect(missingTech(base(), tech, { ...waits, lacksWorks: true }).works).toEqual([practice]);
    expect(missingTech(base(), tech, { ...waits, lacksWorks: false }).works).toEqual([]);
  });

  it('lists nothing for a building the seat may raise', () => {
    expect(missingTech(base(), tech, { kind: 'available' })).toEqual({
      jobs: [],
      goods: [],
      works: [],
      houses: [],
    });
  });
});

describe('the courses of a school', () => {
  it('are those of the picked nation, without the goods it may not have', () => {
    const content = nationScopedContent();
    const course = (good: number) => ({
      enables: { jobType: SMITH_JOB, kind: 'good' as const, targetId: good },
      row: {
        requirement: 'train' as const,
        target: 'good' as const,
        targetId: good,
        amount: 10,
        experienceTypes: [77],
      },
    });
    const held = new Map([
      [VIKING, [GOOD.spear_wooden, GOOD.bread].map(course)],
      [FRANK, [GOOD.armor_leather, GOOD.bread].map(course)],
    ]);
    const tribes = content.tribes.map((tribe) => {
      const courses = held.get(tribe.typeId) ?? [];
      return {
        ...tribe,
        jobEnables: [...tribe.jobEnables, ...courses.map(({ enables }) => enables)],
        jobRequirements: [...tribe.jobRequirements, ...courses.map(({ row }) => row)],
      };
    });
    const b = createKnowledgeBase({ ...content, tribes });
    const goods = (tribe: number) => schoolCourses(b, tribe).goods.map((good) => good.typeId);
    expect(goods(VIKING)).toEqual([GOOD.spear_wooden]);
    expect(new Set(goods(FRANK))).toEqual(new Set([GOOD.bread, GOOD.armor_leather]));
    expect(schoolCourses(b, FRANK).jobs.map((job) => job.typeId)).toEqual([SMITH_JOB]);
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

import { JOB_CIVILIST } from '@open-northland/content/catalog/jobs';
import { ContentSet } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import { describe, expect, it } from 'vitest';
import {
  COLLECTOR_JOB,
  FRANK,
  GOOD,
  HOUSE,
  knowledgeContent,
  nationScopedContent,
  SMITH_JOB,
  SPEAR_CLIP_TICKS,
  UNPERMITTED_JOB,
  VIKING,
} from '../../../../content/test/support/knowledge-content.js';
import { buildingTech, createKnowledgeBase, nationMakes } from '../../../src/hud/knowledge/base.js';
import { jobFamily } from '../../../src/hud/knowledge/entry-blocks.js';

const base = () => createKnowledgeBase(knowledgeContent());

describe('the nations that make a good', () => {
  it('names them for a house-made good the content forbids to one playable nation', () => {
    const content = knowledgeContent();
    const made = content.buildings.flatMap((b) => b.recipes.flatMap((r) => r.outputs))[0]?.goodType ?? -1;
    const forbidding = {
      ...content,
      tribes: content.tribes.map((tribe) => {
        const all = {
          job: content.jobs.map((j) => j.typeId),
          house: [],
          good: content.goods.map((g) => g.typeId),
        };
        const good = tribe.typeId === FRANK ? all.good.filter((id) => id !== made) : all.good;
        return { ...tribe, permissions: { ...all, good } };
      }),
    };
    const knowledge = createKnowledgeBase(forbidding);
    expect(nationMakes(knowledge, VIKING, made)).toBe(true);
    expect(nationMakes(knowledge, FRANK, made)).toBe(false);
    expect(new Set(knowledge.goodMakers.keys())).toEqual(
      new Set([made, knowledge.goodByType.get(made)?.typeId]),
    );
  });
});

it("reads the needs of another nation's own house, the works among them, from that nation", () => {
  const content = knowledgeContent();
  const works = [{ amount: 40, experienceTypes: [6] }];
  const technology = { houses: [{ house: HOUSE.bakery, jobs: [SMITH_JOB], goods: [], works }] };
  const knowledge = createKnowledgeBase({
    ...content,
    tribes: content.tribes.map((tribe) => (tribe.typeId === FRANK ? { ...tribe, technology } : tribe)),
  });
  const techOf = (house: number, tribe: number) => {
    const building = knowledge.buildingByType.get(house);
    return building === undefined ? null : buildingTech(building, tribe);
  };
  const bakery = techOf(HOUSE.bakery, VIKING);
  expect(bakery?.jobs.map((job) => job.id)).toEqual([SMITH_JOB]);
  expect(bakery?.works).toMatchObject([{ route: 'need', amount: 40, fromJobs: [COLLECTOR_JOB] }]);
  expect(techOf(HOUSE.druid, VIKING)?.works).toEqual([]);
  expect(techOf(HOUSE.well, VIKING)).toBeNull();
});

it('reads what a house waits for from the asking nation, where two ask for other things', () => {
  const content = knowledgeContent();
  const asks = (goods: number[]) => ({
    houses: [{ house: HOUSE.bakery, jobs: [], goods, works: [] }],
  });
  const goodsOf: Readonly<Record<number, number[]>> = { [VIKING]: [GOOD.iron], [FRANK]: [GOOD.wood] };
  const knowledge = createKnowledgeBase({
    ...content,
    tribes: content.tribes.map((tribe) => {
      const goods = goodsOf[tribe.typeId];
      return goods === undefined ? tribe : { ...tribe, technology: asks(goods) };
    }),
  });
  const bakery = knowledge.buildingByType.get(HOUSE.bakery);
  if (bakery === undefined) throw new Error('fixture lacks the bakery');
  const asked = [VIKING, FRANK].map((tribe) => buildingTech(bakery, tribe)?.goods.map((good) => good.id));
  expect(asked).toEqual([[GOOD.iron], [GOOD.wood]]);
});

describe('the knowledge base goods', () => {
  it('answers a meal type with its dish in the goods graph, and names it as itself where a recipe takes it', () => {
    const knowledge = base();
    expect(knowledge.goodByType.get(GOOD.food_simple)?.id).toBe('bread');
    expect(knowledge.goodByType.get(GOOD.food_extra)?.id).toBe('candy');
    const amulet = knowledge.buildingById.get('work_bakery_00')?.recipes[1];
    expect(amulet?.inputs[0]?.goodType).toBe(GOOD.bread);
    expect(amulet?.namedInputs[0]?.goodType).toBe(GOOD.food_simple);
    expect(knowledge.mealByType.get(GOOD.food_simple)?.name).toBe(messages().goods.food_simple);
    expect(knowledge.buildingById.get('work_druid_00')?.tech.get(VIKING)?.goods[0]?.id).toBe(GOOD.bread);
  });

  it('reads a dish meal off the eat clips, doubled at home, candy on its own clip', () => {
    const knowledge = base();
    expect(knowledge.goodById.get('bread')?.meal).toEqual({
      hungerPct: 40,
      homeHungerPct: 80,
      leisurePct: 0,
    });
    expect(knowledge.goodById.get('candy')?.meal).toEqual({
      hungerPct: 60,
      homeHungerPct: 120,
      leisurePct: 40,
    });
    expect(knowledge.goodById.get('wood')?.meal).toBeNull();
  });
});

describe('the knowledge base jobs', () => {
  it('keeps a civil trade school course, unnamed marker dropped, and refuses a fighter one', () => {
    const knowledge = base();
    expect(knowledge.jobById.get('smith')?.requirements.map((r) => [r.route, r.experience.length])).toEqual([
      ['need', 1],
      ['train', 0],
    ]);
    expect(knowledge.jobById.get('soldier_spear_wooden')?.requirements).toEqual([]);
  });

  it("reads a trade only another nation holds off that nation's rows", () => {
    // Numbered past the people's trades and the animals', as the dryer is.
    const FOREIGN_TRADE = 56;
    const content = knowledgeContent();
    const vehicleJob = content.vehicles[0]?.jobId;
    const foreign = {
      permissions: { job: [FOREIGN_TRADE, vehicleJob], house: [], good: [] },
      jobRequirements: [
        { requirement: 'need', target: 'job', targetId: FOREIGN_TRADE, amount: 10, experienceTypes: [6] },
      ],
      jobEnables: [{ jobType: FOREIGN_TRADE, kind: 'house', targetId: HOUSE.druid }],
    };
    const knowledge = createKnowledgeBase(
      ContentSet.parse({
        ...content,
        jobs: [
          ...content.jobs,
          { typeId: FOREIGN_TRADE, id: 'dryer' },
          { typeId: vehicleJob, id: 'vehicle_handcart' },
        ],
        tribes: content.tribes.map((tribe) => (tribe.typeId === FRANK ? { ...tribe, ...foreign } : tribe)),
      }),
    );
    const trade = knowledge.jobByType.get(FOREIGN_TRADE);
    expect(trade?.requirements.map((r) => [r.route, r.amount, r.fromJobs])).toEqual([
      ['need', 10, [COLLECTOR_JOB]],
    ]);
    expect(Object.keys(trade?.enables ?? {})).toEqual(['house']);
    // A trade no nation allows stays out, and so does the job a vehicle itself holds.
    expect(knowledge.jobById.has('vehicle_handcart')).toBe(false);
    expect(knowledge.jobByType.has(UNPERMITTED_JOB)).toBe(false);
  });

  it('lists a trade our pack adds past the vehicles, its school course included', () => {
    const ADDED_TRADE = 59;
    const content = knowledgeContent();
    const row = { target: 'job', targetId: ADDED_TRADE, amount: 5, experienceTypes: [6] };
    const knowledge = createKnowledgeBase(
      ContentSet.parse({
        ...content,
        jobs: [...content.jobs, { typeId: ADDED_TRADE, id: 'priest', baseJob: JOB_CIVILIST }],
        tribes: content.tribes.map((tribe) => ({
          ...tribe,
          permissions: {
            house: [],
            good: [],
            ...tribe.permissions,
            job: [...(tribe.permissions?.job ?? content.jobs.map((j) => j.typeId)), ADDED_TRADE],
          },
          jobRequirements: [
            ...tribe.jobRequirements,
            { ...row, requirement: 'need' },
            { ...row, requirement: 'train' },
          ],
        })),
      }),
    );
    const trade = knowledge.jobByType.get(ADDED_TRADE);
    expect(trade?.requirements.map((r) => [r.route, r.amount])).toEqual([
      ['need', 5],
      ['train', 5],
    ]);
    expect(trade && jobFamily(trade)).toBe('trade');
  });

  it('files tech edges by kind, skipping vehicles, and collects the gatherers', () => {
    const knowledge = base();
    expect(Object.keys(knowledge.jobById.get('smith')?.enables ?? {})).toEqual(['house']);
    expect(knowledge.goodTrades.get(GOOD.wood)?.map((w) => w.jobType)).toEqual([COLLECTOR_JOB]);
    expect(knowledge.goodRequirements.get(GOOD.iron)?.[0]?.amount).toBe(5);
  });

  it("reads a good only another nation makes off that nation's rows", () => {
    const FRANKISH_NEED = 20;
    const need = (amount: number) => ({
      requirement: 'need' as const,
      target: 'good' as const,
      targetId: GOOD.bread,
      amount,
      experienceTypes: [6],
    });
    const enables = { jobType: SMITH_JOB, kind: 'good' as const, targetId: GOOD.bread };
    const content = nationScopedContent();
    const knowledge = createKnowledgeBase({
      ...content,
      tribes: content.tribes.map((tribe) => {
        if (tribe.typeId === VIKING) return { ...tribe, jobRequirements: [need(1)] };
        if (tribe.typeId !== FRANK) return tribe;
        const permissions = { job: [], house: [], good: [GOOD.bread] };
        return { ...tribe, permissions, jobRequirements: [need(FRANKISH_NEED)], jobEnables: [enables] };
      }),
    });
    expect(knowledge.goodRequirements.get(GOOD.bread)?.map((row) => row.amount)).toEqual([FRANKISH_NEED]);
    expect(knowledge.goodTrades.get(GOOD.bread)?.map((trade) => trade.jobType)).toEqual([SMITH_JOB]);
  });
});

describe('the knowledge base fighters', () => {
  it('counts a weapon clip and its blows, and marks a row no tribe may field', () => {
    const rows = base().weapons.get(VIKING) ?? [];
    expect(rows.find((w) => w.id === 'wooden_spear')).toMatchObject({
      clipTicks: SPEAR_CLIP_TICKS,
      blows: 2,
      usable: true,
    });
    expect(rows.find((w) => w.id === 'unpermitted_blade')).toMatchObject({
      clipTicks: null,
      blows: 1,
      usable: false,
    });
  });

  it("gives a vehicle a tribe's own numbers where its type departs for that tribe", () => {
    const content = knowledgeContent();
    const tribes = { [String(VIKING)]: { hitpointsPct: 150, speedPct: 125, passengerSlots: 2 } };
    const vehicles = content.vehicles.map((v) => (v.id === 'handcart' ? { ...v, tribes } : v));
    const handcart = createKnowledgeBase({ ...content, vehicles }).vehicles.find((v) => v.id === 'handcart');
    // A point of default ground takes eight ticks, a quarter faster 6.4 on average.
    expect(handcart?.moveTicks).toBe(8);
    expect(handcart?.tribes).toEqual({
      [String(VIKING)]: { passengerSlots: 2, hitpoints: 1200, moveTicks: 6.4 },
    });
  });
});

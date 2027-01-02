import { ContentSet } from '@open-northland/data';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { describe, expect, it } from 'vitest';
import { GOOD, knowledgeContent, VIKING } from '../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import {
  billOf,
  downstreamOf,
  edges,
  inputsOf,
  outputsOf,
  rawCost,
  recipeForTribe,
  recipesOf,
  upstreamOf,
  usesOf,
} from '../../../src/hud/knowledge/chains.js';

const base = (): KnowledgeBase => createKnowledgeBase(knowledgeContent());

function good(knowledge: KnowledgeBase, id: string) {
  const row = knowledge.goodById.get(id);
  if (row === undefined) throw new Error(`no good ${id}`);
  return row;
}

describe('goods chains', () => {
  it("shows a nation's own recipe in its houses and counts its inputs among the uses", () => {
    const NATION = 4;
    const OTHER_NATION = 1;
    const content = knowledgeContent();
    const ownFlour = {
      nations: [NATION],
      recipe: {
        inputs: [{ goodType: GOOD.water, amount: 1 }],
        outputs: [{ goodType: GOOD.flour, amount: 1 }],
      },
    };
    const knowledge = createKnowledgeBase(
      ContentSet.parse({
        ...content,
        buildings: content.buildings.map((b) =>
          b.id === 'work_mill_00' ? { ...b, nationRecipes: [ownFlour] } : b,
        ),
      }),
    );
    const [source] = recipesOf(knowledge, GOOD.flour);
    if (source === undefined) throw new Error('no flour recipe');
    expect(recipeForTribe(source, NATION).inputs).toEqual([{ goodType: GOOD.water, amount: 1 }]);
    expect(recipeForTribe(source, OTHER_NATION)).toBe(source.recipe);
    expect(rawCost(knowledge, GOOD.flour, NATION)).toEqual(new Map([[GOOD.water, 1]]));
    expect(rawCost(knowledge, GOOD.flour, OTHER_NATION)).toEqual(new Map([[GOOD.wheat, 2]]));
    expect(billOf(knowledge, good(knowledge, 'flour'), NATION).map((i) => i.good.id)).toEqual(['water']);
    expect(usesOf(knowledge, GOOD.water).map((s) => s.building.id)).toContain('work_mill_00');
    expect(inputsOf(knowledge, GOOD.flour).map((edge) => edge.from)).toContain(GOOD.water);
  });

  it('draws recipe, slaughter, vehicle and hunt edges once each', () => {
    const graph = edges(base());
    const has = (from: number, to: number) => graph.filter((e) => e.from === from && e.to === to);
    expect(has(GOOD.wheat, GOOD.flour).map((e) => e.kind)).toEqual(['recipe']);
    expect(has(GOOD.cattle, GOOD.leather).map((e) => e.kind)).toEqual(['slaughter']);
    expect(has(GOOD.wood, GOOD.handcart).map((e) => e.kind)).toEqual(['recipe']);
    expect(has(GOOD.prey, GOOD.meat).map((e) => e.kind)).toEqual(['hunt']);
    expect(has(GOOD.prey, GOOD.leather).map((e) => e.kind)).toEqual(['hunt']);
    expect(has(GOOD.sheep, GOOD.meat).map((e) => e.kind)).toEqual(['slaughter']);
  });

  it('reads a good on both sides of the graph', () => {
    const knowledge = base();
    expect(inputsOf(knowledge, GOOD.flour).map((e) => e.from)).toEqual([GOOD.wheat]);
    expect(outputsOf(knowledge, GOOD.flour).map((e) => e.to)).toEqual([GOOD.bread]);
    expect([...upstreamOf(knowledge, GOOD.bread)].sort()).toEqual([GOOD.wheat, GOOD.flour].sort());
    expect(downstreamOf(knowledge, GOOD.wheat)).toEqual(new Set([GOOD.flour, GOOD.bread, GOOD.amulet_food]));
  });

  it('multiplies amounts down to the raw goods, a vehicle through its yard', () => {
    const knowledge = base();
    expect(rawCost(knowledge, GOOD.bread, VIKING)).toEqual(new Map([[GOOD.wheat, 6]]));
    expect(rawCost(knowledge, GOOD.handcart, VIKING)).toEqual(new Map([[GOOD.wood, 7]]));
    expect(rawCost(knowledge, GOOD.wood, VIKING)).toEqual(new Map([[GOOD.wood, 1]]));
  });

  it('bills a card from its recipe, a meal as itself, or lists alternatives where only edges feed it', () => {
    const knowledge = base();
    expect(billOf(knowledge, good(knowledge, 'bread'), VIKING)).toEqual([
      { good: good(knowledge, 'flour'), amount: 3, alternative: false },
    ]);
    expect(billOf(knowledge, good(knowledge, 'amulet_food'), VIKING).map((i) => i.good.id)).toEqual([
      'food_simple',
      'iron',
    ]);
    expect(billOf(knowledge, good(knowledge, 'meat'), VIKING).map((i) => [i.good.id, i.alternative])).toEqual(
      [
        ['prey', false],
        ['sheep', true],
        ['cattle', true],
      ],
    );
  });
});

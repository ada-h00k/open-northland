import { PRIMARY_TRIBE } from '@open-northland/world/game/rules';
import { describe, expect, it } from 'vitest';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import { edges, rawCost } from '../../../src/hud/knowledge/chains.js';
import { COMBAT_TARGETS } from '../../../src/hud/knowledge/combat.js';
import { BUILDING_LANES, GOOD_LANES, type Lane, type LaneNode } from '../../../src/hud/knowledge/lanes.js';
import { entryNations } from '../../../src/hud/knowledge/nations.js';
import { hasRealIr, loadContentUnderTest } from '../helpers.js';

const withKids = (node: LaneNode): readonly LaneNode[] => [node, ...node.kids.flatMap(withKids)];
const laneNodes = (lanes: readonly Lane[]): readonly LaneNode[] =>
  lanes.flatMap((lane) => lane.roots.flatMap(withKids));

describe.runIf(hasRealIr())('the knowledge base over the decoded content', () => {
  it('holds every good and building the authored lanes name', async () => {
    const { merge } = await loadContentUnderTest();
    const base = createKnowledgeBase(merge.content);
    expect(laneNodes(GOOD_LANES).filter(({ id }) => !base.goodById.has(id))).toEqual([]);
    expect(laneNodes(BUILDING_LANES).filter(({ id }) => !base.buildingById.has(id))).toEqual([]);
  });

  it('makes every good of an authored lane from its parent', async () => {
    const { merge } = await loadContentUnderTest();
    const base = createKnowledgeBase(merge.content);
    const made = new Set(edges(base).map(({ from, to }) => `${from}>${to}`));
    const typeOf = (node: LaneNode) => base.goodById.get(node.id)?.typeId;
    const unmade = laneNodes(GOOD_LANES).flatMap((node) =>
      node.kids
        .filter((kid) => !made.has(`${typeOf(node)}>${typeOf(kid)}`))
        .map((kid) => `${node.id} > ${kid.id}`),
    );
    expect(unmade).toEqual([]);
  });

  // Game never leaves the hut that dresses it, so its tree would hold a card with nothing to make of it.
  const KEPT_IN_ITS_HOUSE = 'game';

  it('grows a tree for every good only some nations have', async () => {
    const { merge } = await loadContentUnderTest();
    const base = createKnowledgeBase(merge.content);
    const grown = new Set(laneNodes(GOOD_LANES).map(({ id }) => id));
    const missing = base.goods.filter(
      ({ id }) =>
        id !== KEPT_IN_ITS_HOUSE && entryNations(base, { kind: 'good', id }) !== null && !grown.has(id),
    );
    expect(missing.map(({ id }) => id)).toEqual([]);
  });

  it('reads the same off the decoded rows as off the merged ones', async () => {
    const { real, merge } = await loadContentUnderTest();
    const decoded = createKnowledgeBase(real);
    const merged = createKnowledgeBase(merge.content);
    expect(decoded.goods.map((g) => g.equip)).toEqual(merged.goods.map((g) => g.equip));
    expect(decoded.goods.map((g) => g.gathering)).toEqual(merged.goods.map((g) => g.gathering));
    expect(decoded.buildings.map((b) => b.shelterCapacity)).toEqual(
      merged.buildings.map((b) => b.shelterCapacity),
    );
    expect(decoded.weapons).toEqual(merged.weapons);
  });

  it('leaves no recipe or cost naming a good the reference cannot show', async () => {
    const { merge } = await loadContentUnderTest();
    const base = createKnowledgeBase(merge.content);
    const unshown = base.buildings
      .flatMap((b) => [...b.cost, ...b.recipes.flatMap((r) => [...r.inputs, ...r.outputs])])
      .filter((row) => !base.goodByType.has(row.goodType));
    expect(unshown).toEqual([]);
  });

  it('resolves every good down to raw goods the reference shows', async () => {
    const { merge } = await loadContentUnderTest();
    const base = createKnowledgeBase(merge.content);
    for (const good of base.goods) {
      for (const type of rawCost(base, good.typeId, PRIMARY_TRIBE).keys())
        expect(base.goodByType.has(type)).toBe(true);
    }
  });

  it('fields a column for every armour of the content', async () => {
    const { merge } = await loadContentUnderTest();
    const base = createKnowledgeBase(merge.content);
    const armoured = COMBAT_TARGETS.filter((t) => t.good !== null);
    expect(armoured).toHaveLength(base.armor.length);
  });
});

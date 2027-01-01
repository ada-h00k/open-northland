import { BYZANTINE } from '@open-northland/content/catalog/civilizations';
import { type BuildingType, PRAYER_SITE } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { FRANK, HOUSE, VIKING } from '../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import { houseMechanic, mechanicsOf } from '../../../src/hud/knowledge/nation-mechanics.js';
import { nationContent } from '../../support/nation-content.js';

const content = nationContent();

/** The base with the smithy's row changed, and that smithy. */
function withSmithy(change: Partial<BuildingType>) {
  const base = createKnowledgeBase({
    ...content,
    buildings: content.buildings.map((row) => (row.typeId === HOUSE.smithy ? { ...row, ...change } : row)),
  });
  const smithy = base.buildingByType.get(HOUSE.smithy);
  if (smithy === undefined) throw new Error('fixture lacks the smithy');
  return { base, smithy };
}

describe('the article on how a house works', () => {
  it('tells of the rites at a temple of the one nation that holds them', () => {
    const { base, smithy } = withSmithy({ prayerSite: PRAYER_SITE.temple });
    expect(houseMechanic(base, smithy, BYZANTINE)).toBe('rites');
    expect(houseMechanic(base, smithy, VIKING)).toBeNull();
    expect(mechanicsOf(base, base.buildings, BYZANTINE)).toEqual(['rites']);
  });

  it('tells of the trade at a market, whoever is picked', () => {
    const { base, smithy } = withSmithy({
      market: {
        purse: 100,
        pursePerPerson: 0,
        buyPct: 300,
        sellFloorPct: 40,
        buyCeilingPct: 250,
        recoverySeconds: 60,
        talkValue: 10,
        dealSeconds: 2,
        goods: [],
      },
    });
    expect(houseMechanic(base, smithy, FRANK)).toBe('bazaar');
  });

  it('is missing for a house every nation runs alike', () => {
    const { base } = withSmithy({});
    expect(mechanicsOf(base, base.buildings, BYZANTINE)).toEqual([]);
  });
});

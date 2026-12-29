import { BYZANTINE } from '@open-northland/content/catalog/civilizations';
import { type BuildingType, HouseGame, SandstormPower } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  FRANK,
  GOOD,
  HOUSE,
  knowledgeContent,
  nationScopedContent,
  VIKING,
} from '../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import {
  entryNations,
  nationGoods,
  nationHas,
  nationHoldings,
  scopedWorks,
} from '../../../src/hud/knowledge/nations.js';

const STORM = SandstormPower.parse({
  chargeGood: GOOD.bread,
  chargeFull: 1,
  radius: 1,
  coreRadius: 1,
  callRadius: 1,
  gatherSeconds: 1,
  seconds: 1,
  walkPacePct: 50,
  attackPacePct: 50,
  shotLossPct: 50,
  kin: { walkPacePct: 50, attackPacePct: 50, shotLossPct: 50 },
  wanderRadius: 0,
  wanderPace: 60,
});
const GAME = HouseGame.parse({
  good: GOOD.bread,
  signsPerAnimal: 1,
  skillPct: 0,
  signs: [{ landscapeType: 1, atomic: 1, times: 1 }],
  tribes: [1],
  hunterSharePct: [100],
});

describe('nation-only entries', () => {
  it('keeps a refused good, and a vehicle by its good or its yard, to the nations that admit it', () => {
    const base = createKnowledgeBase(nationScopedContent());
    const names = (kind: 'building' | 'good' | 'vehicle', id: string) =>
      entryNations(base, { kind, id })?.map((nation) => nation.typeId) ?? null;
    expect(names('good', 'bread')).toEqual([FRANK]);
    expect(names('vehicle', 'handcart')).toEqual([FRANK]);
    expect(names('building', 'handcart')).toEqual([FRANK]);
    expect(names('good', 'wood')).toBeNull();
    expect(nationHas(base, { kind: 'good', id: 'bread' }, VIKING)).toBe(false);
    expect(nationHas(base, { kind: 'job', id: 'smith' }, VIKING)).toBe(true);
  });

  it('keeps a permitted trade from a nation without a house that employs it', () => {
    const content = nationScopedContent();
    const noSmithy = {
      ...content,
      tribes: content.tribes.map((tribe) =>
        tribe.typeId === VIKING && tribe.permissions !== undefined
          ? {
              ...tribe,
              permissions: {
                ...tribe.permissions,
                house: tribe.permissions.house.filter((type) => type !== HOUSE.smithy),
              },
            }
          : tribe,
      ),
    };
    const base = createKnowledgeBase(noSmithy);
    expect(nationHas(base, { kind: 'job', id: 'smith' }, VIKING)).toBe(false);
    expect(nationHas(base, { kind: 'job', id: 'smith' }, FRANK)).toBe(true);
    // A trade that also works outside a house, as a trader's, stays every nation's.
    const travelling = createKnowledgeBase({
      ...noSmithy,
      jobs: noSmithy.jobs.map((job) => ({ ...job, needsWorkHouse: false })),
    });
    expect(nationHas(travelling, { kind: 'job', id: 'smith' }, VIKING)).toBe(true);
    // The house leads the trade it employs, ahead of what belongs to no house.
    expect(scopedWorks(base).map(({ ref }) => `${ref.kind}:${ref.id}`)).toEqual([
      'building:work_smithy_00',
      'job:smith',
      'vehicle:handcart',
    ]);
  });

  it('names no good that only counts in the work of one house', () => {
    const content = nationScopedContent();
    const goodsWith = (work: Partial<BuildingType>) => {
      const buildings = content.buildings.map((house) =>
        house.typeId === HOUSE.smithy ? { ...house, ...work } : house,
      );
      return nationGoods(createKnowledgeBase({ ...content, buildings })).map(({ ref }) => ref.id);
    };
    expect(goodsWith({})).toEqual(['bread']);
    expect(goodsWith({ sandstorm: STORM })).toEqual([]);
    expect(goodsWith({ game: GAME })).toEqual([]);
  });

  it('scopes nothing no nation admits', () => {
    const content = nationScopedContent();
    const none = {
      ...content,
      tribes: content.tribes.map((tribe) =>
        tribe.typeId === FRANK ? { ...tribe, permissions: { job: [], house: [], good: [] } } : tribe,
      ),
    };
    expect(entryNations(createKnowledgeBase(none), { kind: 'good', id: 'bread' })).toBeNull();
    expect(entryNations(createKnowledgeBase(knowledgeContent()), { kind: 'good', id: 'wood' })).toEqual([
      expect.objectContaining({ typeId: FRANK }),
    ]);
  });

  it('lists every good not all have, as own else what few have, and as lacking what most do', () => {
    const content = nationScopedContent();
    const third = content.tribes
      .filter((tribe) => tribe.typeId === FRANK)
      .map((tribe) => ({ ...tribe, typeId: BYZANTINE, id: 'byzantine' }));
    const ids = (tribes: typeof content.tribes, tribe: number) => {
      const { goods, own, lacks } = nationHoldings(createKnowledgeBase({ ...content, tribes }), tribe);
      return {
        own: [...goods, ...own].map(({ ref }) => ref.id),
        lacks: lacks.map(({ ref }) => ref.id),
      };
    };
    const most = [...content.tribes, ...third];
    expect(ids(most, VIKING)).toEqual({ own: [], lacks: ['bread', 'handcart'] });
    expect(ids(most, FRANK)).toEqual({ own: ['bread'], lacks: [] });
    expect(ids(content.tribes, FRANK)).toEqual({ own: ['bread', 'handcart'], lacks: [] });
  });
});

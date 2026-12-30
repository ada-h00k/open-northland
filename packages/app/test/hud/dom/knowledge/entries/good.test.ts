// @vitest-environment jsdom

import { ContentSet } from '@open-northland/data';
import { systems } from '@open-northland/sim';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import { describe, expect, it } from 'vitest';
import {
  CARRIER_JOB,
  COLLECTOR_JOB,
  GOOD,
  HOUSE,
  knowledgeContent,
  SMITH_JOB,
  VIKING,
} from '../../../../../../content/test/support/knowledge-content.js';
import { makingFacts, obtainBlock, renderGood } from '../../../../../src/hud/dom/knowledge/entries/good.js';
import { createKnowledgeBase } from '../../../../../src/hud/knowledge/base.js';

function contextOf(content: ContentSet): KnowledgeContext {
  return {
    base: createKnowledgeBase(content),
    art: { goodIcon: () => undefined, buildingThumb: () => false, animalPicture: () => false, motion: null },
    settlement: null,
    tribe: () => VIKING,
    go: () => undefined,
    onPageLeft: () => undefined,
    leavePage: () => undefined,
  };
}

const SPEAR_PRACTICE = 20;
const COLLECTOR_TRACK = 6;
const BIG_SMITHY = 32;

/** The test content with two smithies whose smith makes the spear, and a well only a carrier works. */
function smithyContent(): ContentSet {
  const content = knowledgeContent();
  const SPEAR = {
    inputs: [{ goodType: GOOD.wood, amount: 1 }],
    outputs: [{ goodType: GOOD.spear_wooden, amount: 1 }],
  };
  const smithy = content.buildings.find((house) => house.typeId === HOUSE.smithy);
  const buildings = content.buildings.map((house) => {
    if (house.typeId === HOUSE.well) return { ...house, workers: [{ jobType: CARRIER_JOB, count: 1 }] };
    if (house.typeId !== HOUSE.smithy) return house;
    return { ...house, recipes: [SPEAR], produces: [GOOD.spear_wooden, GOOD.leather] };
  });
  const tribes = content.tribes.map((tribe) =>
    tribe.typeId === VIKING
      ? {
          ...tribe,
          jobEnables: [
            ...tribe.jobEnables,
            { jobType: SMITH_JOB, kind: 'good', targetId: GOOD.spear_wooden },
            { jobType: COLLECTOR_JOB, kind: 'good', targetId: GOOD.leather },
          ],
          jobRequirements: [
            ...tribe.jobRequirements,
            {
              requirement: 'need',
              target: 'good',
              targetId: GOOD.spear_wooden,
              amount: SPEAR_PRACTICE,
              experienceTypes: [COLLECTOR_TRACK],
            },
          ],
        }
      : tribe,
  );
  const big = { ...smithy, typeId: BIG_SMITHY, id: 'work_smithy_01', recipes: [SPEAR], produces: [] };
  return ContentSet.parse({ ...content, tribes, buildings: [...buildings, big] });
}

describe('the making facts of a good', () => {
  const context = contextOf(smithyContent());
  /** Each fact's value as the ids it links to, or its words when it links nowhere. */
  const factsOf = (id: string): readonly (readonly string[])[] => {
    const good = context.base.goodById.get(id);
    const facts = good === undefined ? null : makingFacts(context, good);
    return [...(facts?.querySelectorAll('dd') ?? [])].map((value) => {
      const targets = [...value.querySelectorAll<HTMLElement>('[data-go]')].map((l) => l.dataset.go ?? '');
      return targets.length > 0 ? targets : [value.textContent ?? ''];
    });
  };

  it('name every house, its craftsman and the practice asked', () => {
    const [houses, trades, practice] = factsOf('spear_wooden');
    expect(houses).toEqual(['building:work_smithy_00', 'building:work_smithy_01']);
    expect(trades).toEqual(['job:smith']);
    expect(practice?.join()).toContain(`${SPEAR_PRACTICE}`);
  });

  it('leave out a house the nation lacks while it has one of its own', () => {
    const content = smithyContent();
    const refuse = (refused: readonly number[]) =>
      contextOf(
        ContentSet.parse({
          ...content,
          tribes: content.tribes.map((tribe) => {
            if (tribe.typeId !== VIKING) return tribe;
            const house = content.buildings
              .map((row) => row.typeId)
              .filter((type) => !refused.includes(type));
            return { ...tribe, permissions: { ...tribe.permissions, house } };
          }),
        }),
      );
    const housesOf = (from: KnowledgeContext) => {
      const good = from.base.goodById.get('spear_wooden');
      const facts = good === undefined ? null : makingFacts(from, good);
      const [houses] = facts?.querySelectorAll('dd') ?? [];
      return [...(houses?.querySelectorAll<HTMLElement>('[data-go]') ?? [])].map((link) => link.dataset.go);
    };
    expect(housesOf(refuse([BIG_SMITHY]))).toEqual(['building:work_smithy_00']);
    // Where it has none, the others' houses answer.
    expect(housesOf(refuse([HOUSE.smithy, BIG_SMITHY]))).toEqual([
      'building:work_smithy_00',
      'building:work_smithy_01',
    ]);
  });

  it('name the carrier only where he works alone, and a gatherer beside the craftsman', () => {
    expect(factsOf('water')[1]).toEqual(['job:carrier']);
    expect(factsOf('leather')[1]).toEqual(['job:smith', 'job:collector']);
  });

  it('are left out for a good nobody makes', () => {
    expect(factsOf('fruit')).toEqual([]);
  });

  it('stand over one table row when both houses work the good alike', () => {
    const good = context.base.goodById.get('spear_wooden');
    const block = good === undefined ? null : obtainBlock(context, good, '');
    expect(block?.node.querySelectorAll('.kn-recipes tbody tr')).toHaveLength(1);
  });
});

describe('the card of a thrown good', () => {
  const DAMAGE = { bare: 3000, plate: 750, building: 400 };
  const content = knowledgeContent();
  const thrown = {
    clip: 'spear',
    speed: 20,
    munitionType: 1,
    minRange: 3,
    maxRange: 7,
    cooldownSeconds: 10,
    damage: {
      [systems.ARMOR_MATERIAL.NONE]: DAMAGE.bare,
      [systems.ARMOR_MATERIAL.PLATE]: DAMAGE.plate,
      [systems.ARMOR_MATERIAL.HOUSE]: DAMAGE.building,
    },
    hitSounds: {},
    missSounds: {},
  };
  const context = contextOf(
    ContentSet.parse({
      ...content,
      goods: content.goods.map((good) =>
        good.typeId === GOOD.wood
          ? { ...good, equip: { category: 'misc', wears: true, uses: 3, thrown } }
          : good,
      ),
    }),
  );

  it('tells its range and what a throw does to people, not to the houses nobody throws at', () => {
    const good = context.base.goodById.get('wood');
    const card = good === undefined ? null : renderGood(context, good);
    const facts = [...(card?.querySelectorAll('dd') ?? [])].map((value) => value.textContent);
    expect(facts.join()).toContain('3-7');
    const dealt = [...(card?.querySelectorAll('.kn-table td') ?? [])].map((cell) =>
      Number(cell.textContent?.replace(/\D/g, '')),
    );
    expect(dealt).toEqual([DAMAGE.bare, DAMAGE.plate]);
  });
});

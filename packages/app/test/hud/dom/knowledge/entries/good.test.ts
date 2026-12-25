// @vitest-environment jsdom

import { ContentSet } from '@open-northland/data';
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
import { makingFacts, obtainBlock } from '../../../../../src/hud/dom/knowledge/entries/good.js';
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

/** The test content with two smithies whose smith makes the spear, and a well only a carrier works. */
function smithyContent(): ContentSet {
  const BIG_SMITHY = 32;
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

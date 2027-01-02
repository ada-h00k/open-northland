// @vitest-environment jsdom

import { BURNING_STONE_FIRE } from '@open-northland/content/catalog/ids/economy/goods';
import { ContentSet, type EquipFire } from '@open-northland/data';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import { describe, expect, it } from 'vitest';
import {
  knowledgeContent,
  SOLDIER_JOB,
  VIKING,
} from '../../../../../../content/test/support/knowledge-content.js';
import { renderVehicle } from '../../../../../src/hud/dom/knowledge/entries/vehicle.js';
import { createKnowledgeBase } from '../../../../../src/hud/knowledge/base.js';

const CATAPULT = { typeId: 5, id: 'catapult', jobId: 54, hitpoints: 3600, commanderJob: SOLDIER_JOB };

function purposeOf(change: { passengerSlots: number; burningShots?: EquipFire }): string {
  const content = knowledgeContent();
  const base = createKnowledgeBase(
    ContentSet.parse({ ...content, vehicles: [...content.vehicles, { ...CATAPULT, ...change }] }),
  );
  const catapult = base.vehicles.find(({ id }) => id === 'catapult');
  if (catapult === undefined) throw new Error('the base leaves the catapult out');
  const context = {
    base,
    art: { goodIcon: () => undefined, buildingThumb: () => false, animalPicture: () => false, motion: null },
    settlement: null,
    tribe: () => VIKING,
  } as unknown as KnowledgeContext;
  return renderVehicle(context, catapult).textContent ?? '';
}

describe("a catapult's card", () => {
  it('counts the commander into the crew', () => {
    expect(purposeOf({ passengerSlots: 1 })).toMatch(/\b2\b/);
  });

  it('tells of the fire only where the stones burn', () => {
    const plain = purposeOf({ passengerSlots: 1 });
    expect(purposeOf({ passengerSlots: 1, burningShots: BURNING_STONE_FIRE }).length).toBeGreaterThan(
      plain.length,
    );
  });
});

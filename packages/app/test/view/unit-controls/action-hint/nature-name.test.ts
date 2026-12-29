import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { components, type Fixed, fx, ONE } from '@open-northland/sim';
import { sandboxContent } from '@open-northland/world/game/sandbox/index';
import { describe, expect, it } from 'vitest';
import { createSceneSim } from '../../../../src/scenes/index.js';
import { natureName, natureTargetOf } from '../../../../src/view/unit-controls/action-hint/nature-name.js';
import type { PointHits } from '../../../../src/view/unit-controls/unit-targets.js';

const CONTENT = sandboxContent();
const IRON = CONTENT.goods.find((good) => good.id === 'iron')?.typeId ?? -1;
const DEER = 10;
const RABBIT = 11;
const WOLF = 12;
const WARRIOR = 13;
const ORE = 20;

const NOTHING: PointHits = {
  ownSettler: null,
  ownVehicle: null,
  ownBuilding: null,
  site: null,
  building: null,
  enemy: null,
  enemySettler: null,
  wildlife: null,
  claimableLivestock: null,
  creature: null,
  chest: null,
  pile: null,
  resource: null,
};

describe('the nature name', () => {
  it("names what the order aims at, else the frontmost animal, and nothing over a card's target", () => {
    const hit: PointHits = {
      ...NOTHING,
      creature: RABBIT,
      wildlife: DEER,
      resource: { ref: ORE, goodType: IRON },
    };
    const hunt = {
      tone: 'action',
      action: 'hunt',
      job: null,
      target: { kind: 'creature', ref: DEER },
    } as const;
    expect(natureTargetOf(hit, hunt)).toEqual({ kind: 'creature', ref: DEER });
    expect(natureTargetOf(hit, null)).toEqual({ kind: 'creature', ref: RABBIT });
    expect(natureTargetOf({ ...NOTHING, resource: { ref: ORE, goodType: IRON } }, null)).toEqual({
      kind: 'resource',
      ref: ORE,
    });
    expect(natureTargetOf({ ...hit, building: 1 }, null)).toBeNull();
  });

  it('counts a heap, its part-used unit by the percent left of it', () => {
    const SHOES = CONTENT.goods.find((good) => good.id === 'shoes')?.typeId ?? -1;
    const QUARTER_USED = ONE / 4;
    const nameOf = (amount: number, opened: boolean): string | null => {
      const sim = createSceneSim({ seed: 1, terrain: grassTerrain(8, 8), build: () => {} });
      const heap = sim.world.create();
      sim.world.add(heap, components.Position, { x: fx.fromInt(3), y: fx.fromInt(3) });
      sim.world.add(heap, components.Stockpile, { amounts: new Map([[SHOES, amount]]) });
      if (opened) components.setOpenedDegree(sim.world, heap, SHOES, QUARTER_USED as Fixed);
      const pile = { ref: heap, goodType: SHOES, amount };
      const ctx = {
        snapshot: sim.snapshot(),
        content: CONTENT,
        uiString: (_table: string, _id: number, text: string) => text,
      };
      return natureName(ctx, { kind: 'pile', ref: heap }, { ...NOTHING, pile });
    };
    const name = nameOf(1, false);
    expect(nameOf(5, false)).toBe(`${name} ×5`);
    expect(nameOf(1, true)).toBe(`${name} (75%)`);
    expect(nameOf(5, true)).toBe(`${name} (4 + 75%)`);
  });

  it('names an animal a seat owns, but not one behind a person', () => {
    const wolf = { kind: 'creature', ref: WOLF } as const;
    const hostile = { ...NOTHING, creature: WOLF, enemy: WOLF, enemySettler: WOLF };
    const attack = { tone: 'action', action: 'attack', job: null, target: null } as const;
    expect(natureTargetOf(hostile, null)).toEqual(wolf);
    expect(natureTargetOf(hostile, attack)).toEqual(wolf);
    expect(natureTargetOf({ ...NOTHING, creature: WOLF, ownSettler: WOLF }, null)).toEqual(wolf);
    expect(natureTargetOf({ ...hostile, enemy: WARRIOR, enemySettler: WARRIOR }, null)).toBeNull();
  });
});

import { expect, it } from 'vitest';
import type {
  BuildOrder,
  BuildOrderEntry,
} from '../../../../src/systems/computer-player/build-order/order/entries.js';
import { supplyLines } from '../../../../src/systems/computer-player/workforce/index.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { BARRACKS_TYPE, STONE } from '../support.js';

it('sizes no supply line by a one-off building', () => {
  const base = aiContent();
  const content = {
    ...base,
    buildings: base.buildings.map((type) =>
      type.typeId === BARRACKS_TYPE ? { ...type, construction: [{ goodType: STONE, amount: 30 }] } : type,
    ),
  };
  const orderOf = (...steps: BuildOrderEntry[]): BuildOrder => ({
    lines: [{ id: 'opening', steps }],
    priority: [],
  });
  const linesOf = (order: BuildOrder) => [...supplyLines(content, order, 'mid')];
  const home: BuildOrderEntry = { kind: 'place', building: 'home_level_00', count: 1 };
  const barracks: BuildOrderEntry = { kind: 'place', building: 'barracks', count: 1 };
  expect(linesOf(orderOf(home, barracks))).not.toEqual(linesOf(orderOf(home)));
  expect(linesOf(orderOf(home, { ...barracks, oneOff: true }))).toEqual(linesOf(orderOf(home)));
});

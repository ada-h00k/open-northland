import { expect, it } from 'vitest';
import { houseRises } from '../../../src/systems/readviews/house.js';
import { placing } from '../../fixtures/buildings.js';
import {
  LOWER_TOWER_TYPE,
  SINGLE_TOWER_TYPE,
  TOP_TOWER_TYPE,
  topTowerContent,
  UPPER_TOWER_TYPE,
} from '../../fixtures/single-tower.js';

it('tells a house that rises to another level from one its own set takes no further', () => {
  const VIKING = 1;
  const content = topTowerContent();
  const rises = (source: typeof content) =>
    [LOWER_TOWER_TYPE, UPPER_TOWER_TYPE, SINGLE_TOWER_TYPE].map((type) =>
      houseRises(source, placing(source, type, VIKING)),
    );
  expect(rises(content)).toEqual([true, true, false]);
  const withoutTop = {
    ...content,
    buildingLooks: content.buildingLooks.filter((look) => look.typeId !== TOP_TOWER_TYPE),
  };
  expect(rises(withoutTop)).toEqual([true, false, false]);
});

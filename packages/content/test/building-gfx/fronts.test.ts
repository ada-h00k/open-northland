import { expect, it } from 'vitest';
import { frontsByBody } from '../../src/building-gfx/fronts.js';
import type { BuildingBobRow, BuildingFrontRow } from '../../src/ir/rows.js';

const SARACEN = 4;
const BAZAAR = 62;

function row(bobId: number, over: Partial<BuildingBobRow> = {}): BuildingBobRow {
  return {
    tribeId: SARACEN,
    typeId: BAZAAR,
    level: 0,
    bmd: 'data/x/ls_houses_bazaar.bmd',
    paletteName: 'house_bazaar',
    editName: 'bazaar',
    bobId,
    ...over,
  };
}
const front = (bobId: number, y: number): BuildingFrontRow => ({ ...row(bobId), y });

it('keys the parts in front of a house by the body its own record draws', () => {
  const buildingBobs = [row(0), row(9, { editName: 'another house' })];
  expect(frontsByBody({ buildingBobs, buildingFronts: [front(4, 127), front(5, 150)] })).toEqual({
    '0:ls_houses_bazaar.house_bazaar': [
      { bob: 4, y: 127 },
      { bob: 5, y: 150 },
    ],
  });
});

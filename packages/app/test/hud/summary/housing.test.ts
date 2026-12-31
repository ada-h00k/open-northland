import { BUILDING_HOME_00, BUILDING_HOME_02, BUILDING_MILL } from '@open-northland/content/catalog/ids/index';
import type { EntitySnapshot } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { sandboxContent } from '@open-northland/world/game/sandbox/index';
import { expect, it } from 'vitest';
import { snapshotOf } from '../../../../world/test/support/snapshot.js';
import { housingOf } from '../../../src/hud/summary/housing.js';
import { buildingEntity } from '../../support/sandbox.js';

const { buildings, goods } = sandboxContent();
const familiesOf = (type: number): number => buildings.find((b) => b.typeId === type)?.homeSize ?? 0;

const resident = (id: number, home: number): EntitySnapshot => ({
  id,
  components: { Settler: { jobType: 0, tribe: 1 }, Owner: { player: HUMAN_PLAYER }, Residence: { home } },
});

it("counts the families in a seat's homes, one being upgraded too, beside their places", () => {
  const foreign = { components: { Owner: { player: ENEMY_PLAYER } } };
  const snapshot = snapshotOf([
    buildingEntity(1, BUILDING_HOME_00),
    buildingEntity(2, BUILDING_HOME_02, { components: { UnderConstruction: {}, Upgrading: {} } }),
    buildingEntity(3, BUILDING_HOME_00, { built: 0 }),
    buildingEntity(4, BUILDING_HOME_00, foreign),
    buildingEntity(5, BUILDING_MILL),
    resident(10, 2),
    resident(11, 2),
  ]);
  expect(housingOf(snapshot, HUMAN_PLAYER, buildings, goods)).toEqual({
    families: 2,
    places: familiesOf(BUILDING_HOME_00) + familiesOf(BUILDING_HOME_02),
  });
});

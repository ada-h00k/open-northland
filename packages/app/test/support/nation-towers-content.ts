import { type BuildingLook, ContentSet } from '@open-northland/data';
import {
  CARRIER_JOB,
  FRANK,
  GOOD,
  nationScopedContent,
  SOLDIER_JOB,
  VIKING,
} from '../../../content/test/support/knowledge-content.js';

export const TOWER = { lower: 40, upper: 41, single: 68 } as const;
/** The archers each house posts: the type's own number where a nation's look counts none. */
export const ARCHERS = { vikingLower: 3, frankSingle: 5, upper: 8 } as const;
const LOWER_TYPE_ARCHERS = 4;
export const TOWER_HITPOINTS = { vikingLower: 500, vikingUpper: 700, frankSingle: 900 } as const;
export const TOWER_WOOD = { vikingLower: 2, frankSingle: 6 } as const;
/** The place of the look the Vikings build the lower tower as. */
export const VIKING_LOWER_LOOK = 0;

const posts = (archers: number) => [
  { jobType: SOLDIER_JOB, count: archers },
  { jobType: CARRIER_JOB, count: 1 },
];
const wood = (amount: number) => [{ goodType: GOOD.wood, amount }];

/** Two nations with towers of their own: the Vikings two levels, the lower with its look's own archers, the Franks
 *  one tower without levels. The Vikings' looks stand first, the lower tower's at {@link VIKING_LOWER_LOOK}. */
export function nationTowersContent(): ContentSet {
  const content = nationScopedContent();
  const tower = (typeId: number, id: string, archers: number) => ({
    typeId,
    id,
    kind: 'tower',
    canEnableDefenceMode: true,
    workers: posts(archers),
    construction: wood(1),
  });
  const look = (nation: number, typeId: number, own: Partial<BuildingLook>) => ({
    set: nation === VIKING ? 'viking' : 'frank',
    typeId,
    record: { tribeId: nation, editName: `tower ${typeId}` },
    stageLevels: [0],
    ...own,
  });
  const houses = content.buildings.map((house) => house.typeId);
  const mayBuild: Readonly<Record<number, readonly number[]>> = {
    [VIKING]: [...houses, TOWER.lower, TOWER.upper],
    [FRANK]: [...houses, TOWER.single],
  };
  return ContentSet.parse({
    ...content,
    buildings: [
      ...content.buildings,
      { ...tower(TOWER.lower, 'tower_00', LOWER_TYPE_ARCHERS), upgradeTarget: TOWER.upper },
      tower(TOWER.upper, 'tower_01', ARCHERS.upper),
      tower(TOWER.single, 'tower', ARCHERS.frankSingle),
    ],
    buildingLooks: [
      look(VIKING, TOWER.lower, {
        hitpoints: TOWER_HITPOINTS.vikingLower,
        workers: posts(ARCHERS.vikingLower),
        construction: wood(TOWER_WOOD.vikingLower),
      }),
      look(VIKING, TOWER.upper, { hitpoints: TOWER_HITPOINTS.vikingUpper }),
      look(FRANK, TOWER.single, {
        hitpoints: TOWER_HITPOINTS.frankSingle,
        construction: wood(TOWER_WOOD.frankSingle),
      }),
      ...content.buildingLooks,
    ],
    tribes: content.tribes.map((tribe) => {
      const house = mayBuild[tribe.typeId];
      if (house === undefined) return tribe;
      const all = { job: content.jobs.map((job) => job.typeId), good: content.goods.map((g) => g.typeId) };
      return { ...tribe, permissions: { ...all, ...tribe.permissions, house: [...house] } };
    }),
  });
}

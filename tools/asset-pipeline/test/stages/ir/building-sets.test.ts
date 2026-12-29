import type {
  BuildingFootprint,
  BuildingType,
  FootprintCell,
  GoodQuantity,
  TribeRecord,
} from '@open-northland/data';
import type { HouseRecordLevels } from '@open-northland/formats/ini';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BUILDING_SETS_FILE } from '../../../src/data-layout.js';
import {
  type BuildingSetSources,
  loadBuildingSets,
  parseBuildingSets,
  twinEditName,
} from '../../../src/stages/ir/building-sets.js';
import { type GameOutTemp, makeGameOutTemp } from '../../support/game-tree.js';

const VIKING = 1;
const WERESNAKE = 5;
const HOME_0 = 2;
const HOME_1 = 3;
const TEMPLE = 30;
const WALL = 56;
const HOME_0_HP = 10_000;
const HOME_1_HP = 20_000;
const TEMPLE_HP = 30_000;
const TEMPLE_TOP_HP = 35_000;
const HALL_HP = 5_000;
const WALL_HP = 100_000;
const WORKER_JOB = 7;
const FIRST_LEVEL = 0;
const SECOND_LEVEL = 1;

function tribe(typeId: number, id: string, house: number[]): TribeRecord {
  return {
    typeId,
    id,
    atomicBindings: [],
    jobEnables: [],
    jobRequirements: [],
    practiceHouses: [],
    permissions: { job: [], house, good: [] },
  };
}

function cell(dx: number, dy: number): FootprintCell {
  return { dx, dy };
}

/** A footprint whose body, family body and reserved zone are `cells`. */
function ground(...cells: FootprintCell[]): BuildingFootprint {
  return { blocked: cells, familyBody: cells, reserved: cells, workArea: [] };
}

const HOME_0_GROUND = ground(cell(0, 0));
const HOME_1_GROUND = ground(cell(0, 1));
const TEMPLE_GROUND = ground(cell(2, 2));
const TEMPLE_TOP_GROUND = ground(cell(3, 3));
const HALL_GROUND = ground(cell(4, 4));
const WALL_GROUND = ground(cell(5, 5));
const TOWER_GROUND = ground(cell(6, 6));

function record(
  editName: string,
  typeId: number,
  levels: readonly (readonly [
    level: number,
    footprint: BuildingFootprint,
    hitpoints: number,
    construction?: readonly GoodQuantity[],
  ])[],
): HouseRecordLevels {
  return {
    tribe: VIKING,
    editName,
    typeId,
    footprints: new Map(levels.map(([level, footprint]) => [level, footprint])),
    hitpoints: new Map(levels.map(([level, , hitpoints]) => [level, hitpoints])),
    construction: new Map(levels.flatMap(([level, , , cost]) => (cost === undefined ? [] : [[level, cost]]))),
    posts: new Map(),
  };
}

/** A building that keeps nobody and nothing. */
function house(typeId: number, id: string, upgradeTarget?: number): BuildingSetSources['buildings'][number] {
  return {
    typeId,
    id,
    kind: 'workplace',
    workers: [],
    recipes: [],
    stock: [],
    construction: [],
    shelterCapacity: 0,
    canEnableDefenceMode: false,
    ...(upgradeTarget === undefined ? {} : { upgradeTarget }),
  };
}

const SOURCES: BuildingSetSources = {
  buildings: [
    house(HOME_0, 'home_level_00', HOME_1),
    house(HOME_1, 'home_level_01'),
    house(TEMPLE, 'work_temple'),
    house(WALL, 'defence_wall'),
  ],
  // The viking may build both homes, the temple and the wall.
  tribes: [tribe(VIKING, 'viking', [HOME_0, HOME_1, TEMPLE, WALL]), tribe(WERESNAKE, 'weresnake', [])],
  buildingBobs: [
    { tribeId: VIKING, editName: 'viking home', level: 0, typeId: HOME_0 },
    { tribeId: VIKING, editName: 'viking home', level: 1, typeId: HOME_1 },
    { tribeId: VIKING, editName: 'viking temple', level: 1, typeId: TEMPLE },
    { tribeId: VIKING, editName: 'viking temple', level: 0, typeId: TEMPLE },
    { tribeId: VIKING, editName: 'viking temple', level: 0, typeId: TEMPLE },
    { tribeId: VIKING, editName: 'viking hall', level: 0, typeId: TEMPLE },
    { tribeId: VIKING, editName: 'Mur h', level: 0, typeId: WALL },
  ],
  houseRecords: [
    record('viking home', HOME_0, [[FIRST_LEVEL, HOME_0_GROUND, HOME_0_HP]]),
    record('viking home', HOME_1, [[SECOND_LEVEL, HOME_1_GROUND, HOME_1_HP]]),
    record('viking temple', TEMPLE, [
      [FIRST_LEVEL, TEMPLE_GROUND, TEMPLE_HP],
      [SECOND_LEVEL, TEMPLE_TOP_GROUND, TEMPLE_TOP_HP],
    ]),
    record('viking hall', TEMPLE, [[FIRST_LEVEL, HALL_GROUND, HALL_HP]]),
    record('Mur h', WALL, [[FIRST_LEVEL, WALL_GROUND, WALL_HP]]),
  ],
};

interface Look {
  houseType: string;
  variant?: string;
  record: { tribe: string; house: string };
  mapOnly?: true;
}
interface Doc {
  version: number;
  sets: { id: string; nation?: string; looks: Look[] }[];
  tribes: { tribe: string; set: string }[];
}

function viking(house: string, houseType: string, extra: Partial<Look> = {}): Look {
  return { houseType, record: { tribe: 'viking', house }, ...extra };
}

function doc(): Doc {
  return {
    version: 1,
    sets: [
      {
        id: 'viking',
        nation: 'viking',
        looks: [
          viking('viking home', 'home_level_00'),
          viking('viking home', 'home_level_01'),
          viking('viking temple', 'work_temple', { variant: 'stone' }),
          viking('viking hall', 'work_temple', { variant: 'hall', mapOnly: true }),
        ],
      },
      { id: 'walls', looks: [viking('Mur h', 'defence_wall')] },
    ],
    tribes: [{ tribe: 'viking', set: 'viking' }],
  };
}

function refusal(edit: (d: Doc) => void): string {
  const d = doc();
  edit(d);
  try {
    parseBuildingSets(d, SOURCES);
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
  return 'accepted';
}

function vikingLooks(d: Doc): Look[] {
  const set = d.sets[0];
  if (set === undefined) throw new Error('fixture lost its viking set');
  return set.looks;
}

describe('building sets', () => {
  it('turns the sets into lanes in file order, with the record levels drawing each type as stages', () => {
    const lanes = parseBuildingSets(doc(), SOURCES);

    expect(lanes.buildingSets).toEqual([{ id: 'viking', nation: VIKING }, { id: 'walls' }]);
    expect(lanes.buildingLooks.map(({ footprint, hitpoints, ...look }) => look)).toEqual([
      {
        set: 'viking',
        typeId: HOME_0,
        record: { tribeId: VIKING, editName: 'viking home' },
        stageLevels: [0],
      },
      {
        set: 'viking',
        typeId: HOME_1,
        record: { tribeId: VIKING, editName: 'viking home' },
        stageLevels: [1],
      },
      {
        set: 'viking',
        typeId: TEMPLE,
        variant: 'stone',
        record: { tribeId: VIKING, editName: 'viking temple' },
        stageLevels: [0, 1],
      },
      {
        set: 'viking',
        typeId: TEMPLE,
        variant: 'hall',
        record: { tribeId: VIKING, editName: 'viking hall' },
        stageLevels: [0],
        mapOnly: true,
      },
      { set: 'walls', typeId: WALL, record: { tribeId: VIKING, editName: 'Mur h' }, stageLevels: [0] },
    ]);
    expect(lanes.tribes.map((t) => [t.id, t.buildingSet])).toEqual([
      ['viking', 'viking'],
      ['weresnake', undefined],
    ]);
  });

  it("stands each look on its record's first stage, widened over the looks of its chain in the set", () => {
    const [home0, home1, stone, hall, wall] = parseBuildingSets(doc(), SOURCES).buildingLooks;

    const chainBody = [cell(0, 0), cell(0, 1)];
    expect(home0?.footprint).toEqual({ ...HOME_0_GROUND, familyBody: chainBody, reserved: chainBody });
    expect(home1?.footprint).toEqual({ ...HOME_1_GROUND, familyBody: chainBody, reserved: chainBody });
    expect([home0?.hitpoints, home1?.hitpoints]).toEqual([HOME_0_HP, HOME_1_HP]);
    expect([stone?.footprint, stone?.hitpoints]).toEqual([TEMPLE_GROUND, TEMPLE_HP]);
    expect([wall?.footprint, wall?.hitpoints]).toEqual([WALL_GROUND, WALL_HP]);
    expect([hall?.footprint, hall?.hitpoints]).toEqual([HALL_GROUND, HALL_HP]);
  });

  it("widens a map-only look of a chained pair over the line it rises along, not its pair's default", () => {
    const withTower = doc();
    vikingLooks(withTower).push(viking('viking tower', 'home_level_00', { variant: 'tower', mapOnly: true }));
    const sources = {
      ...SOURCES,
      buildingBobs: [
        ...SOURCES.buildingBobs,
        { tribeId: VIKING, editName: 'viking tower', level: 0, typeId: HOME_0 },
      ],
      houseRecords: [
        ...SOURCES.houseRecords,
        record('viking tower', HOME_0, [[FIRST_LEVEL, TOWER_GROUND, HALL_HP]]),
      ],
    };

    const tower = parseBuildingSets(withTower, sources).buildingLooks.find(
      (look) => look.variant === 'tower',
    );

    // The tower rises to the home's second level, the default it reaches; its own pair's default stays out.
    const towerBody = [cell(0, 1), cell(6, 6)];
    expect(tower?.footprint).toEqual({ ...TOWER_GROUND, familyBody: towerBody, reserved: towerBody });
    expect(tower?.hitpoints).toBe(HALL_HP);
  });

  it("draws an added house with its nation's looks of the house it stands in for", () => {
    const TWIN = 31;
    const temple = twinEditName('viking temple', 'work_temple_twin');
    const hall = twinEditName('viking hall', 'work_temple_twin');
    const sources: BuildingSetSources = {
      ...SOURCES,
      buildings: [...SOURCES.buildings, house(TWIN, 'work_temple_twin')],
      tribes: [tribe(VIKING, 'viking', [HOME_0, TWIN, WALL]), tribe(WERESNAKE, 'weresnake', [])],
      buildingBobs: [
        ...SOURCES.buildingBobs,
        { tribeId: VIKING, editName: temple, level: 0, typeId: TWIN },
        { tribeId: VIKING, editName: hall, level: 0, typeId: TWIN },
      ],
      houseRecords: [
        ...SOURCES.houseRecords,
        record(temple, TWIN, [[FIRST_LEVEL, TEMPLE_GROUND, TEMPLE_HP]]),
        record(hall, TWIN, [[FIRST_LEVEL, HALL_GROUND, HALL_HP]]),
      ],
      twinLooks: [{ house: 'work_temple_twin', like: 'work_temple', nations: ['viking'] }],
    };

    const twins = parseBuildingSets(doc(), sources).buildingLooks.filter((look) => look.typeId === TWIN);

    expect(twins.map(({ set, variant, record, hitpoints }) => ({ set, variant, record, hitpoints }))).toEqual(
      [
        {
          set: 'viking',
          variant: 'stone',
          record: { tribeId: VIKING, editName: temple },
          hitpoints: TEMPLE_HP,
        },
        {
          set: 'viking',
          variant: 'hall',
          record: { tribeId: VIKING, editName: hall },
          hitpoints: HALL_HP,
        },
      ],
    );
  });

  describe('the cost and hit points of a look', () => {
    const WOOD = 5;
    const STONE = 3;
    const cost = (wood: number, stone = 0): GoodQuantity[] => [
      { goodType: WOOD, amount: wood },
      ...(stone === 0 ? [] : [{ goodType: STONE, amount: stone }]),
    ];
    const HOME_0_COST = cost(2);
    const HOME_1_COST = cost(1, 3);
    const NEW_HP = 45_000;
    const priced = (records: readonly HouseRecordLevels[]): BuildingSetSources => ({
      ...SOURCES,
      buildings: SOURCES.buildings.map((b) =>
        b.typeId === HOME_0
          ? { ...b, construction: HOME_0_COST }
          : b.typeId === HOME_1
            ? { ...b, construction: HOME_1_COST }
            : b,
      ),
      buildingBobs: [
        ...SOURCES.buildingBobs,
        ...records.flatMap(({ editName, typeId, footprints }) =>
          [...footprints.keys()].map((level) => ({ tribeId: VIKING, editName, level, typeId })),
        ),
      ],
      houseRecords: [...records, ...SOURCES.houseRecords],
    });
    const lookNamed = (document: Doc, sources: BuildingSetSources, house: string, typeId: number) =>
      parseBuildingSets(document, sources).buildingLooks.find(
        (look) => look.record.editName === house && look.typeId === typeId,
      );

    it("are the record's own, stated only where they differ from what the type costs", () => {
      const sources = priced([
        record('new home', HOME_0, [[FIRST_LEVEL, HOME_0_GROUND, NEW_HP, cost(4)]]),
        record('new home', HOME_1, [[SECOND_LEVEL, HOME_1_GROUND, NEW_HP, [...HOME_1_COST].reverse()]]),
      ]);
      const document = doc();
      vikingLooks(document).push(
        viking('new home', 'home_level_00', { variant: 'new' }),
        viking('new home', 'home_level_01', { variant: 'new' }),
      );
      const fresh = lookNamed(document, sources, 'new home', HOME_0);
      expect([fresh?.construction, fresh?.hitpoints]).toEqual([cost(4), NEW_HP]);
      expect(lookNamed(document, sources, 'new home', HOME_1)).not.toHaveProperty('construction');
      expect(lookNamed(document, sources, 'viking home', HOME_0)).not.toHaveProperty('construction');
    });

    it('count the posts of a tower where the record does, and of no other house or trade', () => {
      const staff = [
        { jobType: WORKER_JOB, count: 4 },
        { jobType: WORKER_JOB + 1, count: 1 },
      ];
      const counting = (
        jobType: number,
        count: number,
        kind: BuildingType['kind'] = 'tower',
      ): BuildingSetSources => ({
        ...SOURCES,
        buildings: SOURCES.buildings.map((b) => (b.typeId === HOME_0 ? { ...b, kind, workers: staff } : b)),
        houseRecords: SOURCES.houseRecords.map((r) =>
          r.editName === 'viking home' && r.typeId === HOME_0
            ? { ...r, posts: new Map([[FIRST_LEVEL, new Map([[jobType, count]])]]) }
            : r,
        ),
      });
      const workersOf = (sources: BuildingSetSources) =>
        lookNamed(doc(), sources, 'viking home', HOME_0)?.workers;
      expect(workersOf(counting(WORKER_JOB, 3))).toEqual([{ jobType: WORKER_JOB, count: 3 }, staff[1]]);
      expect(workersOf(counting(WORKER_JOB, 4))).toBeUndefined();
      expect(() => workersOf(counting(WORKER_JOB + 2, 1))).toThrow(/counts posts of job 9, which type/);
      expect(() => workersOf(counting(WORKER_JOB, 3, 'workplace'))).toThrow(/is no tower/);
    });

    it('leave an old house its own once a new one takes its place and it stands only on maps', () => {
      const document = doc();
      const looks = vikingLooks(document);
      const at = looks.findIndex((look) => look.houseType === 'work_temple');
      looks.splice(at, 0, viking('new temple', 'work_temple', { variant: 'new' }));
      const stone = looks[at + 1];
      if (stone === undefined) throw new Error('fixture has a stone temple');
      stone.mapOnly = true;
      const sources = priced([record('new temple', TEMPLE, [[FIRST_LEVEL, TEMPLE_GROUND, NEW_HP, cost(9)]])]);
      const valuesOf = (house: string) => {
        const look = lookNamed(document, sources, house, TEMPLE);
        return [look?.hitpoints, look?.construction];
      };
      expect(valuesOf('new temple')).toEqual([NEW_HP, cost(9)]);
      expect(valuesOf('viking temple')).toEqual([TEMPLE_HP, undefined]);
    });
  });

  it('refuses a look without the footprint or hit points another look of its type has', () => {
    const withoutHall = {
      ...SOURCES,
      houseRecords: SOURCES.houseRecords.filter((r) => r.editName !== 'viking hall'),
    };
    expect(() => parseBuildingSets(doc(), withoutHall)).toThrow(
      /look "viking\/work_temple#hall" lacks the footprint or hit points another look of its type has/,
    );
    // A type no record gives values to stands bare everywhere.
    const bareWall = { ...SOURCES, houseRecords: SOURCES.houseRecords.filter((r) => r.editName !== 'Mur h') };
    const wall = parseBuildingSets(doc(), bareWall).buildingLooks.at(-1);
    expect([wall?.footprint, wall?.hitpoints]).toEqual([undefined, undefined]);
  });

  it("keeps a map's unnamed look behind the variant its nation now builds, on its own hit points", () => {
    const d = doc();
    const hall = vikingLooks(d)[3];
    const stone = vikingLooks(d)[2];
    if (hall === undefined || stone === undefined) throw new Error('fixture lost its temples');
    delete hall.variant;
    vikingLooks(d).splice(2, 2, hall, stone);
    hall.mapOnly = true;
    const temples = parseBuildingSets(d, SOURCES).buildingLooks.filter((look) => look.typeId === TEMPLE);
    expect(temples.map((look) => [look.variant, look.mapOnly, look.hitpoints])).toEqual([
      [undefined, true, HALL_HP],
      ['stone', undefined, TEMPLE_HP],
    ]);
  });

  it('refuses a staged look of a type on an upgrade chain', () => {
    const staged = {
      ...SOURCES,
      buildingBobs: [
        ...SOURCES.buildingBobs,
        { tribeId: VIKING, editName: 'viking home', level: 2, typeId: HOME_1 },
      ],
    };
    expect(() => parseBuildingSets(doc(), staged)).toThrow(
      /"viking\/home_level_01" has stages, but its type is on an upgrade chain/,
    );
  });

  it('refuses a type of a set without a nation that keeps people or goods', () => {
    const staffedWall = {
      ...SOURCES,
      buildings: SOURCES.buildings.map((b) =>
        b.typeId === WALL
          ? { ...b, workers: [{ jobType: WORKER_JOB, count: 1 }], canEnableDefenceMode: true }
          : b,
      ),
    };
    expect(() => parseBuildingSets(doc(), staffedWall)).toThrow(
      /set "walls" has no nation, but "defence_wall" has workers, shelter/,
    );
  });

  it('refuses a look whose type, tribe or record is unknown, or whose record does not draw the type', () => {
    expect(refusal((d) => vikingLooks(d).push(viking('viking home', 'work_castle')))).toMatch(
      /names unknown houseType "work_castle"/,
    );
    expect(
      refusal((d) =>
        vikingLooks(d).push({ houseType: 'work_temple', record: { tribe: 'gnome', house: 'x' } }),
      ),
    ).toMatch(/names unknown tribe "gnome"/);
    expect(refusal((d) => vikingLooks(d).push(viking('viking palace', 'work_temple')))).toMatch(
      /names unknown record "viking palace" of tribe "viking"/,
    );
    expect(
      refusal((d) => vikingLooks(d).push(viking('viking hall', 'home_level_00', { variant: 'x' }))),
    ).toMatch(/record "viking hall" of tribe "viking" does not draw "home_level_00"/);
    expect(refusal((d) => (d.sets[1] = { id: 'walls', nation: 'gnome', looks: [] }))).toMatch(
      /nation names unknown tribe "gnome"/,
    );
  });

  it('refuses a set whose type upgrades to one the set lacks', () => {
    expect(refusal((d) => vikingLooks(d).splice(1, 1))).toMatch(
      /set "viking": "home_level_00" upgrades to "home_level_01", which the set lacks/,
    );
  });

  it("lets a set lack a tier its nation may not build, so another nation's chain may reach higher", () => {
    const lowerChain = {
      ...SOURCES,
      tribes: [tribe(VIKING, 'viking', [HOME_0, TEMPLE, WALL]), tribe(WERESNAKE, 'weresnake', [])],
      buildingBobs: SOURCES.buildingBobs.filter((row) => row.typeId !== HOME_1),
    };
    const d = doc();
    vikingLooks(d).splice(1, 1);
    expect(parseBuildingSets(d, lowerChain).buildingLooks.map((look) => look.typeId)).not.toContain(HOME_1);
  });

  it('keeps the stages of a look whose set ends below the upgrade of its type', () => {
    const staged = {
      ...SOURCES,
      tribes: [tribe(VIKING, 'viking', [HOME_0, TEMPLE, WALL]), tribe(WERESNAKE, 'weresnake', [])],
      buildingBobs: [
        ...SOURCES.buildingBobs.filter((row) => row.typeId !== HOME_1),
        { tribeId: VIKING, editName: 'viking home', level: 1, typeId: HOME_0 },
      ],
    };
    const d = doc();
    vikingLooks(d).splice(1, 1);
    const home = parseBuildingSets(d, staged).buildingLooks.find((look) => look.typeId === HOME_0);
    expect(home?.stageLevels).toEqual([0, 1]);
  });

  it('refuses a tribe whose sets offer a type it may build only on maps, or not at all', () => {
    // The wall comes from the set every nation shares; moving it into a nation's set breaks that.
    expect(
      refusal((d) => {
        if (d.sets[1] !== undefined) d.sets[1].nation = 'weresnake';
      }),
    ).toMatch(/tribe "viking" builds with set "viking", which offers no look outside maps for defence_wall/);
    expect(
      refusal((d) => {
        const [, , stone, hall] = vikingLooks(d);
        if (stone !== undefined && hall !== undefined) vikingLooks(d).splice(2, 2, hall);
      }),
    ).toMatch(/offers no look outside maps for work_temple/);
  });

  it('gives every tribe that may build exactly one set of its own nation', () => {
    expect(refusal((d) => (d.tribes = []))).toMatch(
      /tribe "viking" may build houses but tribes\[\] gives it no set/,
    );
    expect(refusal((d) => d.tribes.push({ tribe: 'viking', set: 'viking' }))).toMatch(
      /tribe "viking" is listed twice/,
    );
    expect(refusal((d) => (d.tribes = [{ tribe: 'viking', set: 'walls' }]))).toMatch(
      /set "walls" is not of nation "viking"/,
    );
    expect(refusal((d) => (d.tribes = [{ tribe: 'viking', set: 'atlantis' }]))).toMatch(
      /names unknown set "atlantis"/,
    );
  });

  describe('in a data pack', () => {
    let temp: GameOutTemp;
    beforeEach(async () => {
      temp = await makeGameOutTemp('building-sets');
    });
    afterEach(() => temp.cleanup());

    it('stops the build when the pack lacks the file', async () => {
      await expect(loadBuildingSets({ data: temp.game }, SOURCES)).rejects.toThrow(
        `${BUILDING_SETS_FILE}: missing from the data pack`,
      );
    });
  });
});

import {
  BuildingType,
  GoodType,
  HumanJobExperienceType,
  TribeRecord,
  VehicleGraphics,
  VehicleType,
} from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { twinEditName } from '../../../src/stages/ir/building-sets.js';
import { type EngineVehicleTables, withEngineVehicles } from '../../../src/stages/ir/engine-vehicles.js';

const VIKING = 1;
const BYZANTINE = 3;
const WOOD = 5;
const IRON = 6;
const CATAPULT_GOOD = 63;
const GREEK_FIRE = 68;
const JOINERY = 26;
const CATAPULT_YARD = 46;
const STORE = 56;
const CATAPULT = 5;
const CART = 6;
const CATAPULT_JOB = 54;
const CARPENTER = 9;
const MECHANIC = 10;
const BUILDER = 8;
const YARD_WOOD = 9;
const YARD_IRON = 1;
const CATAPULT_HP = 3600;
const LEARNED = 30;
const SHELF = 20;
const CARPENTER_TRACK = 20;
const FASTER_PCT = 115;
const GREEK_FIRE_COST = 2;
const ADDED_VEHICLE = 10;
const ADDED_YARD = 70;
const ADDED_GOOD = 93;

const tribe = (typeId: number, id: string) =>
  TribeRecord.parse({
    typeId,
    id,
    jobEnables: [
      { jobType: BUILDER, kind: 'house', targetId: CATAPULT_YARD },
      { jobType: CARPENTER, kind: 'good', targetId: CATAPULT_GOOD },
      { jobType: MECHANIC, kind: 'vehicle', targetId: CATAPULT },
    ],
    jobRequirements: [
      { requirement: 'need', target: 'good', targetId: CATAPULT_GOOD, amount: LEARNED, experienceTypes: [] },
    ],
    permissions: { job: [CATAPULT_JOB], house: [JOINERY, CATAPULT_YARD], good: [WOOD, CATAPULT_GOOD] },
    technology: { houses: [{ house: CATAPULT_YARD, jobs: [CARPENTER], goods: [WOOD, CATAPULT_GOOD] }] },
  });

const yardRecord = (tribeId: number) => ({ tribeId, typeId: CATAPULT_YARD, level: 0, editName: 'yard' });
const yardBob = (tribeId: number) => ({
  ...yardRecord(tribeId),
  bmd: 'ls_houses.bmd',
  paletteName: 'house01',
  bobId: 0,
});

/** The Byzantines' catapult has a body of its own. */
const catapultBody = (tribeId: number) =>
  `data/engine2d/bin/bobs/${tribeId === BYZANTINE ? 'cr_veh_body_byzantine' : 'cr_veh_body_00'}.bmd`;

const TABLES: EngineVehicleTables = {
  goods: [
    GoodType.parse({ typeId: WOOD, id: 'wood' }),
    GoodType.parse({ typeId: CATAPULT_GOOD, id: 'catapult', vehicleHouse: CATAPULT_YARD }),
    GoodType.parse({ typeId: GREEK_FIRE, id: 'greek_fire' }),
  ],
  buildings: [
    BuildingType.parse({
      typeId: JOINERY,
      id: 'work_joinery_03',
      kind: 'workplace',
      produces: [CATAPULT_GOOD],
      stock: [{ goodType: CATAPULT_GOOD, capacity: SHELF }],
    }),
    BuildingType.parse({
      typeId: CATAPULT_YARD,
      id: 'catapult',
      kind: 'vehicle',
      vehicleType: CATAPULT,
      construction: [
        { goodType: WOOD, amount: YARD_WOOD },
        { goodType: IRON, amount: YARD_IRON },
      ],
    }),
    BuildingType.parse({ typeId: STORE, id: 'store', kind: 'storage' }),
  ],
  vehicles: [
    VehicleType.parse({
      typeId: CATAPULT,
      id: 'catapult',
      jobId: CATAPULT_JOB,
      logicSize: 1,
      hitpoints: CATAPULT_HP,
    }),
    VehicleType.parse({ typeId: CART, id: 'cart_no_ox', jobId: CATAPULT_JOB + 1, hitpoints: CATAPULT_HP }),
  ],
  tribes: [tribe(VIKING, 'viking'), tribe(BYZANTINE, 'byzantine')],
  jobExperience: [
    HumanJobExperienceType.parse({
      typeId: CARPENTER_TRACK,
      id: 'carpenter_catapult',
      jobType: CARPENTER,
      goodTypes: [CATAPULT_GOOD],
    }),
  ],
  vehicleGraphics: [VIKING, BYZANTINE].map((tribeId) =>
    VehicleGraphics.parse({
      tribe: tribeId,
      vehicleType: CATAPULT,
      job: CATAPULT_JOB,
      body: catapultBody(tribeId),
      bodyPalette: 'goods_bow',
    }),
  ),
  houseRecords: [VIKING, BYZANTINE].map((tribeId) => ({
    tribe: tribeId,
    editName: 'yard',
    typeId: CATAPULT_YARD,
    footprints: new Map(),
    hitpoints: new Map(),
    construction: new Map([[0, [{ goodType: WOOD, amount: YARD_WOOD }]]]),
    posts: new Map(),
  })),
  buildingBobs: [VIKING, BYZANTINE].map(yardBob),
  constructionLayers: [],
  buildingOverlays: [],
  buildingDoors: [VIKING, BYZANTINE].map(yardBob),
  buildingFronts: [],
  buildingLandscapeOverlays: [],
  buildingFlagPoints: [VIKING, BYZANTINE].map((tribeId) => ({ ...yardRecord(tribeId), x: 0, y: 0 })),
  buildingSoldierFlagPoints: [],
  buildingHolyFirePoints: [],
};

describe('an engine vehicle', () => {
  const out = withEngineVehicles(TABLES);
  const vehicle = out.vehicles.find((v) => v.id === 'catapult_byzantine');
  const yard = out.buildings.find((b) => b.id === 'catapult_byzantine');
  const good = out.goods.find((g) => g.id === 'catapult_byzantine');

  it('takes its pinned vehicle, house and good ids, on the job of the vehicle it is made like', () => {
    expect([vehicle?.typeId, yard?.typeId, good?.typeId]).toEqual([ADDED_VEHICLE, ADDED_YARD, ADDED_GOOD]);
    expect(vehicle).toMatchObject({ jobId: CATAPULT_JOB, hitpoints: CATAPULT_HP, logicSize: 1 });
    expect(vehicle).toMatchObject({ burningShots: true, drivePct: FASTER_PCT });
    expect(yard).toMatchObject({ kind: 'vehicle', vehicleType: vehicle?.typeId });
    expect(good?.vehicleHouse).toBe(yard?.typeId);
  });

  it("costs the like yard's bill plus its extra goods", () => {
    expect(yard?.construction).toEqual([
      { goodType: WOOD, amount: YARD_WOOD },
      { goodType: IRON, amount: YARD_IRON },
      { goodType: GREEK_FIRE, amount: GREEK_FIRE_COST },
    ]);
  });

  it('is made wherever the like good is made, and trains the same track', () => {
    const joinery = out.buildings.find((b) => b.typeId === JOINERY);
    expect(joinery?.produces).toEqual([CATAPULT_GOOD, good?.typeId]);
    expect(joinery?.stock).toContainEqual({ goodType: good?.typeId, capacity: SHELF, input: false });
    expect(out.jobExperience[0]?.goodTypes).toEqual([CATAPULT_GOOD, good?.typeId]);
  });

  it("takes the like vehicle's place in its nations' allow and discovery tables", () => {
    const byzantine = out.tribes.find((t) => t.typeId === BYZANTINE);
    expect(byzantine?.permissions).toEqual({
      job: [CATAPULT_JOB],
      house: [JOINERY, yard?.typeId],
      good: [WOOD, good?.typeId],
    });
    expect(byzantine?.technology?.houses).toEqual([
      { house: yard?.typeId, jobs: [CARPENTER], goods: [WOOD, good?.typeId], works: [] },
    ]);
    expect(byzantine?.jobEnables).toEqual(
      expect.arrayContaining([
        { jobType: BUILDER, kind: 'house', targetId: yard?.typeId },
        { jobType: CARPENTER, kind: 'good', targetId: good?.typeId },
        { jobType: MECHANIC, kind: 'vehicle', targetId: vehicle?.typeId },
      ]),
    );
    expect(byzantine?.jobRequirements.map((need) => need.targetId)).toEqual([CATAPULT_GOOD, good?.typeId]);
    expect(out.tribes.find((t) => t.typeId === VIKING)).toEqual(TABLES.tribes[0]);
  });

  it("copies its nations' yard records and vehicle row", () => {
    const own = (rows: readonly { readonly tribeId: number; readonly typeId: number }[]) =>
      rows.filter((row) => row.typeId === yard?.typeId).map((row) => row.tribeId);
    expect([own(out.buildingBobs), own(out.buildingDoors), own(out.buildingFlagPoints)]).toEqual([
      [BYZANTINE],
      [BYZANTINE],
      [BYZANTINE],
    ]);
    // Under an edit name of their own, so a map's name for the shipped yard keeps meaning that yard.
    const copyName = twinEditName('yard', 'catapult_byzantine');
    expect(
      out.houseRecords.filter((r) => r.typeId === yard?.typeId).map((r) => [r.tribe, r.editName]),
    ).toEqual([[BYZANTINE, copyName]]);
    // The copied record costs the extra goods too, so the look it draws charges what the yard does.
    expect(out.houseRecords.find((r) => r.typeId === yard?.typeId)?.construction.get(0)).toEqual([
      { goodType: WOOD, amount: YARD_WOOD },
      { goodType: GREEK_FIRE, amount: GREEK_FIRE_COST },
    ]);
    expect(out.buildingBobs.filter((r) => r.typeId === yard?.typeId).map((r) => r.editName)).toEqual([
      copyName,
    ]);
    expect(out.vehicleGraphics.filter((row) => row.vehicleType === vehicle?.typeId)).toEqual([
      expect.objectContaining({
        tribe: BYZANTINE,
        job: CATAPULT_JOB,
        body: catapultBody(BYZANTINE),
      }),
    ]);
    expect(out.twinLooks).toEqual([
      { house: 'catapult_byzantine', like: 'catapult', nations: ['byzantine'] },
    ]);
  });
});

describe('an engine vehicle the pack cannot make', () => {
  it('refuses a pack whose own row holds one of its ids', () => {
    const cart = VehicleType.parse({ typeId: ADDED_VEHICLE, id: 'sled', jobId: 1, hitpoints: 1 });
    const house = BuildingType.parse({ typeId: ADDED_YARD, id: 'mill', kind: 'workplace' });
    const good = GoodType.parse({ typeId: ADDED_GOOD, id: 'flour' });
    const refusals: readonly [EngineVehicleTables, RegExp][] = [
      [{ ...TABLES, vehicles: [...TABLES.vehicles, cart] }, /vehicle sled takes the id 10/],
      [{ ...TABLES, buildings: [...TABLES.buildings, house] }, /building mill takes the id 70/],
      [{ ...TABLES, goods: [...TABLES.goods, good] }, /good flour takes the id 93/],
    ];
    for (const [tables, problem] of refusals) expect(() => withEngineVehicles(tables)).toThrow(problem);
  });

  it('leaves the tables unchanged without the like vehicle or an extra cost good', () => {
    const withoutCatapult = { ...TABLES, vehicles: TABLES.vehicles.filter((v) => v.id !== 'catapult') };
    const withoutFire = { ...TABLES, goods: TABLES.goods.filter((g) => g.id !== 'greek_fire') };
    for (const tables of [withoutCatapult, withoutFire]) {
      expect(withEngineVehicles(tables)).toEqual({ ...tables, twinLooks: [] });
    }
  });
});

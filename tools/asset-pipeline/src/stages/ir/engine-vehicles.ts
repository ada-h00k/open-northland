import type {
  BuildingBob,
  BuildingConstructionLayer,
  BuildingDoor,
  BuildingFlagPoint,
  BuildingHolyFirePoint,
  BuildingLandscapeOverlay,
  BuildingOverlay,
  BuildingType,
  GoodType,
  HumanJobExperienceType,
  TribeRecord,
  VehicleGraphics,
  VehicleType,
} from '@open-northland/data';
import type { BmdPaletteBinding, HouseRecordLevels } from '@open-northland/formats/ini';
import type { SynthesizedPalette } from '../bmd/convert.js';
import { type TwinLook, twinEditName } from './building-sets.js';

/**
 * A vehicle Open Northland adds for some nations in place of a shipped one, `like`: it is `like` on its own
 * job, with its weapon, hit points and animations, built on a yard of its own that costs `like`'s yard's
 * bill plus `extraCost`, drawn through a palette of its own.
 */
export interface EngineVehicle {
  /** The vehicle's id, which its good and its yard share. */
  readonly id: string;
  /** The shipped vehicle it is made like. */
  readonly like: string;
  /** The nations that build it instead of `like`, by tribe slug. */
  readonly tribes: readonly string[];
  readonly extraCost: readonly { readonly good: string; readonly amount: number }[];
  readonly burningShots?: true;
  /** Its drive pace in percent of `like`'s. */
  readonly drivePct?: number;
  /** Its shot's damage in percent of `like`'s. */
  readonly shotDamagePct?: number;
  /** The body palette synthesized for it, and the shipped palette that one recolours. */
  readonly palette: string;
  readonly sourcePalette: string;
  readonly recolour: (rgb: Uint8Array) => Uint8Array;
}

/** Owner rulings: the Byzantine catapult drives and strikes a little better and its yard takes 2 Greek
 *  fire more; the two percentages are our reading of "a little". */
const BYZANTINE_CATAPULT_DRIVE_PCT = 115;
const BYZANTINE_CATAPULT_SHOT_DAMAGE_PCT = 115;
const BYZANTINE_CATAPULT_GREEK_FIRE = 2;

export const ENGINE_VEHICLES: readonly EngineVehicle[] = [
  {
    id: 'catapult_byzantine',
    like: 'catapult',
    tribes: ['byzantine'],
    extraCost: [{ good: 'greek_fire', amount: BYZANTINE_CATAPULT_GREEK_FIRE }],
    burningShots: true,
    drivePct: BYZANTINE_CATAPULT_DRIVE_PCT,
    shotDamagePct: BYZANTINE_CATAPULT_SHOT_DAMAGE_PCT,
    palette: 'vehicle_catapult_byzantine',
    sourcePalette: 'goods_bow',
    recolour: ashPalette,
  },
];

export interface EngineVehicleTables {
  readonly goods: readonly GoodType[];
  readonly buildings: readonly BuildingType[];
  readonly vehicles: readonly VehicleType[];
  readonly tribes: readonly TribeRecord[];
  readonly jobExperience: readonly HumanJobExperienceType[];
  readonly vehicleGraphics: readonly VehicleGraphics[];
  readonly houseRecords: readonly HouseRecordLevels[];
  readonly buildingBobs: readonly BuildingBob[];
  readonly constructionLayers: readonly BuildingConstructionLayer[];
  readonly buildingOverlays: readonly BuildingOverlay[];
  readonly buildingDoors: readonly BuildingDoor[];
  readonly buildingLandscapeOverlays: readonly BuildingLandscapeOverlay[];
  readonly buildingFlagPoints: readonly BuildingFlagPoint[];
  readonly buildingSoldierFlagPoints: readonly BuildingFlagPoint[];
  readonly buildingHolyFirePoints: readonly BuildingHolyFirePoint[];
}

export type EngineVehicleLanes = { -readonly [K in keyof EngineVehicleTables]: EngineVehicleTables[K] } & {
  /** The looks the building sets give each added yard: its nations' looks of `like`'s yard. */
  readonly twinLooks: readonly TwinLook[];
};

/** Add every {@link ENGINE_VEHICLES} entry whose `like` vehicle, yard and good and whose extra cost goods
 *  the pack carries; any other entry leaves the tables as they are. */
export function withEngineVehicles(tables: EngineVehicleTables): EngineVehicleLanes {
  let out: EngineVehicleLanes = { ...tables, twinLooks: [] };
  for (const vehicle of ENGINE_VEHICLES) out = withEngineVehicle(out, vehicle);
  return out;
}

/** The shipped rows an entry is made like, or undefined when the pack lacks one. */
function resolveLike(tables: EngineVehicleTables, added: EngineVehicle) {
  const vehicle = tables.vehicles.find((v) => v.id === added.like);
  const house =
    vehicle === undefined ? undefined : tables.buildings.find((b) => b.vehicleType === vehicle.typeId);
  const good = house === undefined ? undefined : tables.goods.find((g) => g.vehicleHouse === house.typeId);
  const extraCost = added.extraCost.map(({ good: id, amount }) => {
    const extra = tables.goods.find((g) => g.id === id);
    return extra === undefined ? undefined : { goodType: extra.typeId, amount };
  });
  if (vehicle === undefined || house === undefined || good === undefined) return undefined;
  if (!extraCost.every((line) => line !== undefined)) return undefined;
  return { vehicle, house, good, extraCost };
}

const nextId = (rows: readonly { readonly typeId: number }[]): number =>
  Math.max(0, ...rows.map((row) => row.typeId)) + 1;

/** `ids` with `from` swapped for `to` where it stands. */
const swapped = (ids: readonly number[], from: number, to: number): number[] =>
  ids.map((id) => (id === from ? to : id));

function withEngineVehicle(tables: EngineVehicleLanes, added: EngineVehicle): EngineVehicleLanes {
  const like = resolveLike(tables, added);
  const taken = [tables.vehicles, tables.buildings, tables.goods].some((rows) =>
    rows.some((row) => row.id === added.id),
  );
  if (like === undefined || taken) return tables;
  const vehicleType = nextId(tables.vehicles);
  const houseType = nextId(tables.buildings);
  const goodType = nextId(tables.goods);
  const tribeIds = new Set(
    tables.tribes.filter((tribe) => added.tribes.includes(tribe.id)).map((tribe) => tribe.typeId),
  );

  const { source: _vehicleSource, ...likeVehicle } = like.vehicle;
  const vehicle: VehicleType = {
    ...likeVehicle,
    typeId: vehicleType,
    id: added.id,
    name: added.id,
    ...(added.burningShots === true ? { burningShots: true } : {}),
    ...(added.drivePct !== undefined ? { drivePct: added.drivePct } : {}),
    ...(added.shotDamagePct !== undefined ? { shotDamagePct: added.shotDamagePct } : {}),
  };
  const { source: _houseSource, ...likeHouse } = like.house;
  const house: BuildingType = {
    ...likeHouse,
    typeId: houseType,
    id: added.id,
    vehicleType,
    construction: [...like.house.construction, ...like.extraCost],
  };
  const { source: _goodSource, ...likeGood } = like.good;
  const good: GoodType = {
    ...likeGood,
    typeId: goodType,
    id: added.id,
    name: added.id,
    vehicleHouse: houseType,
  };

  const buildings = tables.buildings.map((building) =>
    building.produces.includes(like.good.typeId)
      ? withMadeLike(building, like.good.typeId, goodType)
      : building,
  );

  const withTwins = <
    T extends { readonly tribeId: number; readonly typeId: number; readonly editName?: string | undefined },
  >(
    rows: readonly T[],
  ): T[] => [
    ...rows,
    ...rows
      .filter((row) => tribeIds.has(row.tribeId) && row.typeId === like.house.typeId)
      .map((row) => ({
        ...row,
        typeId: houseType,
        ...(row.editName === undefined ? {} : { editName: twinEditName(row.editName, added.id) }),
      })),
  ];

  // The per-(tribe, house type) record lanes the yard's look, site, doors and flags draw from.
  return {
    buildingBobs: withTwins(tables.buildingBobs),
    constructionLayers: withTwins(tables.constructionLayers),
    buildingOverlays: withTwins(tables.buildingOverlays),
    buildingDoors: withTwins(tables.buildingDoors),
    buildingLandscapeOverlays: withTwins(tables.buildingLandscapeOverlays),
    buildingFlagPoints: withTwins(tables.buildingFlagPoints),
    buildingSoldierFlagPoints: withTwins(tables.buildingSoldierFlagPoints),
    buildingHolyFirePoints: withTwins(tables.buildingHolyFirePoints),
    goods: [...tables.goods, good],
    buildings: [...buildings, house],
    vehicles: [...tables.vehicles, vehicle],
    tribes: tables.tribes.map((tribe) =>
      tribeIds.has(tribe.typeId) ? withTwinPermits(tribe, like, { vehicleType, houseType, goodType }) : tribe,
    ),
    jobExperience: tables.jobExperience.map((track) =>
      track.goodTypes.includes(like.good.typeId)
        ? { ...track, goodTypes: [...track.goodTypes, goodType] }
        : track,
    ),
    vehicleGraphics: [
      ...tables.vehicleGraphics,
      ...tables.vehicleGraphics
        .filter((row) => tribeIds.has(row.tribe) && row.vehicleType === like.vehicle.typeId)
        .map(({ playerPalettes: _family, source: _source, ...row }) => ({
          ...row,
          vehicleType,
          bodyPalette: added.palette,
        })),
    ],
    houseRecords: [
      ...tables.houseRecords,
      ...tables.houseRecords
        .filter((record) => tribeIds.has(record.tribe) && record.typeId === like.house.typeId)
        .map((record) => ({
          ...record,
          typeId: houseType,
          editName: twinEditName(record.editName, added.id),
        })),
    ],
    twinLooks: [...tables.twinLooks, { house: added.id, like: like.house.id, nations: added.tribes }],
  };
}

/** `building`, which makes good `like`, making `made` beside it: a shelf and any recipe of `like`'s. */
function withMadeLike(building: BuildingType, like: number, made: number): BuildingType {
  const slot = building.stock.find((s) => s.goodType === like);
  return {
    ...building,
    produces: [...building.produces, made],
    stock: slot === undefined ? building.stock : [...building.stock, { ...slot, goodType: made }],
    recipes: [
      ...building.recipes,
      ...building.recipes
        .filter((recipe) => recipe.outputs.some((output) => output.goodType === like))
        .map((recipe) => ({
          ...recipe,
          outputs: recipe.outputs.map((output) =>
            output.goodType === like ? { ...output, goodType: made } : output,
          ),
        })),
    ],
  };
}

/** `tribe` building the added vehicle in its `like`'s place: every job edge and experience requirement of
 *  `like`'s vehicle, yard and good repeated for the added ones, which take their place in its allow and
 *  discovery tables. */
function withTwinPermits(
  tribe: TribeRecord,
  like: NonNullable<ReturnType<typeof resolveLike>>,
  added: { readonly vehicleType: number; readonly houseType: number; readonly goodType: number },
): TribeRecord {
  const twinOf = { vehicle: added.vehicleType, house: added.houseType, good: added.goodType } as const;
  const likeOf = { vehicle: like.vehicle.typeId, house: like.house.typeId, good: like.good.typeId } as const;
  const twinEdges = tribe.jobEnables.flatMap((edge) =>
    edge.kind !== 'job' && edge.targetId === likeOf[edge.kind]
      ? [{ ...edge, targetId: twinOf[edge.kind] }]
      : [],
  );
  const twinNeeds = tribe.jobRequirements
    .filter((need) => need.target === 'good' && need.targetId === like.good.typeId)
    .map((need) => ({ ...need, targetId: added.goodType }));
  const { permissions, technology } = tribe;
  return {
    ...tribe,
    jobEnables: [...tribe.jobEnables, ...twinEdges],
    jobRequirements: [...tribe.jobRequirements, ...twinNeeds],
    ...(permissions !== undefined
      ? {
          permissions: {
            ...permissions,
            house: swapped(permissions.house, like.house.typeId, added.houseType),
            good: swapped(permissions.good, like.good.typeId, added.goodType),
          },
        }
      : {}),
    ...(technology !== undefined
      ? {
          technology: {
            houses: technology.houses.map((row) => ({
              ...row,
              house: row.house === like.house.typeId ? added.houseType : row.house,
              goods: swapped(row.goods, like.good.typeId, added.goodType),
            })),
          },
        }
      : {}),
  };
}

const RGB = 3;
/** The share of its colourfulness an ash colour keeps, and of its brightness; authored. */
const ASH_SATURATION = 0.55;
const ASH_BRIGHTNESS = 0.9;
/** The luma weights of a colour's channels (ITU-R BT.601). */
const LUMA = [0.299, 0.587, 0.114] as const;

/** A 768-byte RGB palette turned toward ash grey: each colour keeps about half of its colourfulness around
 *  its own luminance, a little darkened. */
export function ashPalette(source: Uint8Array): Uint8Array {
  const out = new Uint8Array(source.length);
  for (let i = 0; i + 2 < source.length; i += RGB) {
    const rgb = [source[i] ?? 0, source[i + 1] ?? 0, source[i + 2] ?? 0] as const;
    const luma = rgb[0] * LUMA[0] + rgb[1] * LUMA[1] + rgb[2] * LUMA[2];
    for (let c = 0; c < RGB; c++) {
      out[i + c] = Math.round((luma + ((rgb[c] ?? 0) - luma) * ASH_SATURATION) * ASH_BRIGHTNESS);
    }
  }
  return out;
}

/** The synthesized body palettes of {@link ENGINE_VEHICLES}, by palette name. */
export function engineVehiclePalettes(): ReadonlyMap<string, SynthesizedPalette> {
  return new Map(ENGINE_VEHICLES.map((v) => [v.palette, v]));
}

/** The body bindings of the `vehicleGraphics` rows that draw through a synthesized palette, which no pack
 *  graphics file lists. */
export function engineVehicleBindings(rows: readonly VehicleGraphics[]): BmdPaletteBinding[] {
  const palettes = engineVehiclePalettes();
  return rows
    .filter((row) => palettes.has(row.bodyPalette))
    .map((row) => ({
      bmd: row.body,
      shadowBmd: row.shadowBody,
      paletteName: row.bodyPalette,
      tribeId: row.tribe,
      jobId: row.job,
    }));
}

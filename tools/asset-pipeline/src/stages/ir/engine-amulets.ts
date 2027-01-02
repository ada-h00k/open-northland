import type {
  BuildingType,
  GoodRecord,
  LandscapeGfx,
  LandscapeGroup,
  LandscapeType,
  VehicleType,
} from '@open-northland/data';
import { ENGINE_AMULET_PALETTES } from '../goods/amulet-palettes.js';

/** An amulet Open Northland adds to the pack's. What it does is the runtime's (`EQUIP_GOODS`); nobody makes
 *  it, so it reaches a game from its map alone. */
interface EngineAmulet {
  readonly id: keyof typeof ENGINE_AMULET_PALETTES;
  /** Pinned good id and pile landscape type, which the data pack keeps free. */
  readonly goodType: number;
  readonly landscapeType: number;
  readonly editName: string;
}

export const ENGINE_AMULETS: readonly EngineAmulet[] = [
  { id: 'amulet_frost', goodType: 66, landscapeType: 103, editName: 'amulett frost' },
  { id: 'amulet_fire', goodType: 90, landscapeType: 110, editName: 'amulett fire' },
  { id: 'amulet_thunder', goodType: 91, landscapeType: 111, editName: 'amulett thunder' },
];

/** The pack's amulet whose stores, cargo room and pile the added ones copy. */
const REFERENCE_AMULET_ID = 'amulet_speed';

/** The columns of a pile's transition row that name its own landscape type and its good. */
const TRANSITION_LANDSCAPE_COLUMN = 1;
const TRANSITION_GOOD_COLUMN = 4;

export interface EngineAmuletTables {
  readonly goods: readonly GoodRecord[];
  readonly buildings: readonly BuildingType[];
  readonly vehicles: readonly VehicleType[];
  readonly landscape: readonly LandscapeType[];
  readonly landscapeGfx: readonly LandscapeGfx[];
  readonly landscapeGroups: readonly LandscapeGroup[];
}

/**
 * Add every {@link ENGINE_AMULETS} entry at its pinned ids when the source pack carries amulets and omits it:
 * the good row, storage slots in non-producing stores and barracks, vehicle cargo admission, and the
 * ground pile's landscape, graphics and group entries, so it can be stored, hauled and placed in the editor.
 */
export function withEngineAmulets(tables: EngineAmuletTables): EngineAmuletTables {
  return ENGINE_AMULETS.reduce(withEngineAmulet, tables);
}

function withEngineAmulet(tables: EngineAmuletTables, amulet: EngineAmulet): EngineAmuletTables {
  const { id, goodType, landscapeType } = amulet;
  const ref = tables.goods.find((g) => g.id === REFERENCE_AMULET_ID);
  if (ref === undefined || tables.goods.some((g) => g.id === id)) return tables;
  const taken = tables.goods.find((g) => g.typeId === goodType);
  if (taken !== undefined) throw new Error(`good ${taken.id} takes the id ${goodType} of ${id}`);
  const refLandscape = tables.landscape.find((l) => l.typeId === ref.landscapeType);
  if (refLandscape !== undefined) {
    const takenLandscape = tables.landscape.find((l) => l.typeId === landscapeType);
    if (takenLandscape !== undefined) {
      throw new Error(`landscape ${takenLandscape.id} takes the type ${landscapeType} of ${id}`);
    }
  }

  const good: GoodRecord = {
    typeId: goodType,
    id,
    name: id,
    weight: 0,
    atomics: {},
    ...(refLandscape === undefined ? {} : { landscapeType }),
    productionInputs: [],
    classification: { producedOnMap: false, producedInHouse: false, inputGood: false },
  };

  const buildings = tables.buildings.map((building) => {
    if (building.produces.includes(ref.typeId)) return building;
    const refSlot = building.stock.find((slot) => slot.goodType === ref.typeId);
    if (refSlot === undefined || building.stock.some((slot) => slot.goodType === goodType)) return building;
    return { ...building, stock: [...building.stock, { ...refSlot, goodType }] };
  });

  const vehicles = tables.vehicles.map((vehicle) => {
    if (!vehicle.cargoGoods.includes(ref.typeId) || vehicle.cargoGoods.includes(goodType)) return vehicle;
    return { ...vehicle, cargoGoods: [...vehicle.cargoGoods, goodType] };
  });

  return {
    ...tables,
    ...(refLandscape === undefined ? {} : withAmuletPile(tables, { ...amulet, ref, refLandscape })),
    goods: [...tables.goods, good].sort((a, b) => a.typeId - b.typeId),
    buildings,
    vehicles,
  };
}

interface AmuletPile extends EngineAmulet {
  readonly ref: GoodRecord;
  readonly refLandscape: LandscapeType;
}

/** The landscape tables with the amulet's ground pile, the reference amulet's in its own colours. */
function withAmuletPile(
  tables: EngineAmuletTables,
  { ref, refLandscape, goodType, landscapeType, id, editName }: AmuletPile,
): Pick<EngineAmuletTables, 'landscape' | 'landscapeGfx' | 'landscapeGroups'> {
  const landscape = [
    ...tables.landscape,
    {
      ...refLandscape,
      typeId: landscapeType,
      id,
      name: id,
      transitions: refLandscape.transitions.map((row) =>
        row.map((value, column) => {
          if (column === TRANSITION_LANDSCAPE_COLUMN && value === refLandscape.typeId) return landscapeType;
          if (column === TRANSITION_GOOD_COLUMN && value === ref.typeId) return goodType;
          return value;
        }),
      ),
    },
  ];
  const refGfx = tables.landscapeGfx.find((g) => g.logicType === refLandscape.typeId);
  if (refGfx === undefined) {
    return { landscape, landscapeGfx: tables.landscapeGfx, landscapeGroups: tables.landscapeGroups };
  }
  const landscapeGfx = [
    ...tables.landscapeGfx,
    {
      ...refGfx,
      index: Math.max(...tables.landscapeGfx.map((g) => g.index)) + 1,
      editName,
      logicType: landscapeType,
      paletteName: ENGINE_AMULET_PALETTES[id].name,
    },
  ];
  const refGroup = tables.landscapeGroups.find((g) => g.name === refGfx.editName);
  if (refGroup === undefined || tables.landscapeGroups.some((g) => g.name === editName)) {
    return { landscape, landscapeGfx, landscapeGroups: tables.landscapeGroups };
  }
  const group = {
    ...refGroup,
    name: editName,
    items: refGroup.items.map((item) => ({ ...item, graphic: editName })),
  };
  return { landscape, landscapeGfx, landscapeGroups: [...tables.landscapeGroups, group] };
}

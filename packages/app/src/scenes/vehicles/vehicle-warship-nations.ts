import { CIVILIZATIONS } from '@open-northland/content/catalog/civilizations';
import { VEHICLE_SHIP_SMALL } from '@open-northland/content/catalog/ids/index';
import { TERRAIN_IMPASSABLE, TERRAIN_OPEN } from '@open-northland/content/catalog/terrain';
import { type CellTerrainMap, components, type Simulation } from '@open-northland/sim';
import { spawnVehicleDirect } from '@open-northland/world/game/sandbox/index';
import type { SceneDefinition } from '../types.js';

/**
 * Every nation's warship moored at one shore, top to bottom viking, frank, byzantine, saracen, egyptian.
 * The browser view is the check that the vikings sail the drakkar and the other four the lateen-sailed
 * warship, Egypt's drawn as the saracen one (docs/DATA-PACK.md); the ships seat what their nation's
 * departures from the type give, the drakkar 29 passengers where the served pack says so.
 */

const MAP_W = 24;
const MAP_H = 25;
/** Cells from here east are water. */
const SEA_FROM = 9;
/** One cell off the shore: two nodes of water around the hull and the door ring on the land. */
const SHIP_X = SEA_FROM + 1;
/** Five cells between hulls, so one ship's sail stays clear of the hull above it. */
const SHIP_ROW_STEP = 5;
const FIRST_SHIP_ROW = 2;
const RUN_TICKS = 20;

const { Vehicle } = components;

function shoreTerrain(): CellTerrainMap {
  const typeIds = new Array<number>(MAP_W * MAP_H);
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++)
      typeIds[y * MAP_W + x] = x >= SEA_FROM ? TERRAIN_IMPASSABLE : TERRAIN_OPEN;
  }
  return { width: MAP_W, height: MAP_H, typeIds };
}

function build(sim: Simulation): void {
  CIVILIZATIONS.forEach((tribe, index) => {
    spawnVehicleDirect(sim, VEHICLE_SHIP_SMALL, SHIP_X, FIRST_SHIP_ROW + index * SHIP_ROW_STEP, {
      tribe,
      facing: components.WALK_DIRECTION.E,
    });
  });
}

/** Whether each nation's warship lies moored with the seats the content's type row gives that nation,
 *  read off the row itself, its commander's beside them. */
function seatedByNation(sim: Simulation): boolean {
  const type = sim.content.vehicles.find((row) => row.typeId === VEHICLE_SHIP_SMALL);
  if (type === undefined) return false;
  const seatsOf = (tribe: number): number =>
    type.tribes[String(tribe)]?.passengerSlots ?? type.passengerSlots;
  const ships = [...sim.world.query(Vehicle)].map((e) => sim.world.get(e, Vehicle));
  return (
    ships.length === CIVILIZATIONS.length &&
    ships.every((ship) => ship.moored && ship.passengers.length === seatsOf(ship.tribe) + 1)
  );
}

export const vehicleWarshipNationsScene: SceneDefinition = {
  id: 'vehicle-warship-nations',
  seed: 3,
  terrain: shoreTerrain(),
  build,
  runTicks: RUN_TICKS,
  initialZoom: 0.7,
  checks: [{ label: "each nation's warship lies moored with its nation's seats", predicate: seatedByNation }],
};

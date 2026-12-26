import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { BUILDING_WAREHOUSE_00, VEHICLE_CATAPULT } from '@open-northland/content/catalog/ids/index';
import { JOB_SOLDIER } from '@open-northland/content/catalog/jobs';
import { components, type Entity, playerCommand, type Simulation, systems } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  placeBuiltSandboxBuilding,
  spawnSandboxSettlerDirect,
  spawnVehicleDirect,
} from '@open-northland/world/game/sandbox/index';
import { goodBySlug, ownVehicles } from '../sandbox-queries.js';
import { openingCamera } from '../setting.js';
import type { SceneDefinition } from '../types.js';
import { ORDER_SEQUENCE } from './fleet.js';

/**
 * Two catapults set out east side by side, a hungry man in the commander's seat of each
 * (docs/formats/VEHICLES.md "Crew"). The one with two men drives on under the second while the first eats at
 * the warehouse and catches up with it; the lone driver leaves his standing until he is back.
 */

const MAP_W = 44;
const MAP_H = 20;
const PAIR_AT = { x: 5, y: 6 } as const;
const LONE_AT = { x: 5, y: 13 } as const;
const WAREHOUSE_AT = { x: 9, y: 9 } as const;
const WAREHOUSE_FOOD = 40;
/** How many half-cell nodes east the catapults are sent. */
const DRIVE_NODES = 60;
/** The pair has arrived with both men aboard, and the lone driver is back but not there yet. Measured: both
 *  hold from about tick 890 to 1200. */
const RUN_TICKS = 1000;
const CAMERA_AT = { hx: 26, hy: 19 } as const;

const { Building, SettlerNeeds, Stockpile, WALK_DIRECTION, seatPassenger } = components;

function manned(
  sim: Simulation,
  at: { readonly x: number; readonly y: number },
  men: number,
  order: number,
): void {
  const catapult = spawnVehicleDirect(sim, VEHICLE_CATAPULT, at.x, at.y, { facing: WALK_DIRECTION.E });
  for (let i = 0; i < men; i++) {
    const soldier = spawnSandboxSettlerDirect(sim, JOB_SOLDIER, at.x, at.y, HUMAN_PLAYER);
    if (!seatPassenger(sim.world, catapult, soldier)) throw new Error('vehicle-catapult-crew: no seat');
    systems.boardRider(sim.world, soldier, catapult);
    if (i === 0) systems.mutNeeds(sim.world, soldier, sim.tick).hunger = systems.NEED_CRITICAL_THRESHOLD;
  }
  const [start] = ownVehicles(sim, VEHICLE_CATAPULT).filter((vehicle) => vehicle.entity === catapult);
  if (start?.at == null) throw new Error('vehicle-catapult-crew: the catapult is off the map');
  const { hx, hy } = start.at;
  sim.enqueueAt(
    playerCommand(HUMAN_PLAYER, { kind: 'moveVehicle', vehicle: catapult, x: hx + DRIVE_NODES, y: hy }),
    1,
    ORDER_SEQUENCE + order,
  );
}

function build(sim: Simulation): void {
  const warehouse = placeBuiltSandboxBuilding(sim, BUILDING_WAREHOUSE_00, WAREHOUSE_AT.x, WAREHOUSE_AT.y);
  sim.world.mut(warehouse, Stockpile).amounts.set(goodBySlug(sim, 'food_simple'), WAREHOUSE_FOOD);
  manned(sim, PAIR_AT, 2, 0);
  manned(sim, LONE_AT, 1, 1);
}

/** The catapult with two men, then the one with a lone driver. */
function catapults(sim: Simulation) {
  const [pair, lone] = ownVehicles(sim, VEHICLE_CATAPULT);
  return { pair, lone };
}

const fed = (sim: Simulation, e: Entity): boolean =>
  systems.needLevel(sim.world.get(e, SettlerNeeds), 'hunger', sim.tick) < systems.NEED_CRITICAL_THRESHOLD;

export const vehicleCatapultCrewScene: SceneDefinition = {
  id: 'vehicle-catapult-crew',
  seed: 31,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  missions: openingCamera(CAMERA_AT),
  needs: true,
  runTicks: RUN_TICKS,
  progression: false,
  initialZoom: 1,
  checks: [
    {
      label: 'the catapult with two men has arrived, both back aboard',
      predicate: (sim) => {
        const { pair } = catapults(sim);
        return pair?.goal === null && pair.passengers.filter((seat) => seat.inside).length === 2;
      },
    },
    {
      label: 'the man who sat in the lead of each ate at the warehouse',
      predicate: (sim) => {
        const food = goodBySlug(sim, 'food_simple');
        const eaten = [...sim.world.query(Building, Stockpile)].some(
          (e) => (sim.world.get(e, Stockpile).amounts.get(food) ?? 0) < WAREHOUSE_FOOD,
        );
        const crews = ownVehicles(sim, VEHICLE_CATAPULT).flatMap((vehicle) => vehicle.passengers);
        return eaten && crews.length === 3 && crews.every((seat) => fed(sim, seat.entity));
      },
    },
    {
      label: 'the lone driver, back from his meal, is driving on with the order he left',
      predicate: (sim) => {
        const { lone } = catapults(sim);
        return lone?.goal != null && lone.passengers[0]?.inside === true;
      },
    },
  ],
};

import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { BYZANTINE } from '@open-northland/content/catalog/civilizations';
import {
  BUILDING_BAKERY,
  BUILDING_SCHOOL,
  BUILDING_SMITHY,
  canonicalJobType,
} from '@open-northland/content/catalog/ids/index';
import { JOB_COLLECTOR } from '@open-northland/content/catalog/jobs';
import { components, type Entity, type Simulation, systems } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  placeBuiltSandboxBuilding,
  spawnSettlerDirect,
  spawnWorkersAtDoor,
} from '@open-northland/world/game/sandbox/index';
import type { SceneDefinition } from '../types.js';

/**
 * A Byzantine settlement with a standing school, a baker at work with full input shelves, a smith at a
 * smithy with nothing to forge and an idle collector, so the player can send any of them to hone his
 * craft at once. The fallback catalog gives only the collector's trade an experience track, so the
 * headless twin checks his.
 */

const MAP_W = 34;
const MAP_H = 24;
const SCHOOL_AT = { x: 17, y: 7 } as const;
const BAKERY_AT = { x: 9, y: 16 } as const;
const SMITHY_AT = { x: 25, y: 16 } as const;
const COLLECTOR_AT = { x: 17, y: 15 } as const;
/** Long enough for the baker to walk in and bake a first loaf. */
const RUN_TICKS = 600;
const INITIAL_ZOOM = 0.9;
/** The data pack's Byzantine `houseSchoolSize`, which the fallback catalog repeats. */
const BYZANTINE_SCHOOL_SEATS = 3;

const { Building, Settler, Stockpile } = components;

/** A finished, manned Byzantine `buildingType`, its input shelves full when `stocked`. */
function workshop(
  sim: Simulation,
  buildingType: number,
  at: { x: number; y: number },
  stocked: boolean,
): void {
  const building = placeBuiltSandboxBuilding(sim, buildingType, at.x, at.y, HUMAN_PLAYER, {
    tribe: BYZANTINE,
  });
  const amounts = sim.world.mut(building, Stockpile).amounts;
  amounts.clear();
  const definition = sim.content.buildings.find((row) => row.typeId === buildingType);
  for (const slot of definition?.stock ?? [])
    if (stocked && slot.input) amounts.set(slot.goodType, slot.capacity);
  spawnWorkersAtDoor(sim, building, 1, { tribe: BYZANTINE });
}

/** The scene's settlers of the raw `jobtypes.ini` trade `jobType`. */
function settlersOfTrade(sim: Simulation, jobType: number): Entity[] {
  return [...sim.world.query(Settler)].filter(
    (e) => canonicalJobType(sim.world.get(e, Settler).jobType ?? -1) === jobType,
  );
}

/** The units the bakery holds of what it makes. */
function bakeryOutput(sim: Simulation): number {
  const outputs = sim.content.buildings
    .find((row) => row.typeId === BUILDING_BAKERY)
    ?.stock.filter((slot) => !slot.input);
  let units = 0;
  for (const e of sim.world.query(Building, Stockpile)) {
    if (sim.world.get(e, Building).buildingType !== BUILDING_BAKERY) continue;
    const amounts = sim.world.get(e, Stockpile).amounts;
    for (const slot of outputs ?? []) units += amounts.get(slot.goodType) ?? 0;
  }
  return units;
}

/** Whether the scene's collector may start a practice session at the school now. */
function collectorMayPractise(sim: Simulation): boolean {
  const [collector] = settlersOfTrade(sim, JOB_COLLECTOR);
  if (collector === undefined) return false;
  const refusal = systems.practiceRefusal(
    sim.content,
    sim.world.get(collector, Settler),
    sim.world.get(collector, components.SettlerProgress),
    BUILDING_SCHOOL,
    components.learningSlowdownFactor(sim.world),
    sim.tick,
  );
  return refusal === undefined;
}

export const byzantinePracticeScene: SceneDefinition = {
  id: 'byzantine-practice',
  seed: 71,
  terrain: grassTerrain(MAP_W, MAP_H),
  graphicTribes: [BYZANTINE],
  initialZoom: INITIAL_ZOOM,
  progression: false,
  build: (sim) => {
    sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: HUMAN_PLAYER, tribes: [BYZANTINE] });
    placeBuiltSandboxBuilding(sim, BUILDING_SCHOOL, SCHOOL_AT.x, SCHOOL_AT.y, HUMAN_PLAYER, {
      tribe: BYZANTINE,
    });
    workshop(sim, BUILDING_BAKERY, BAKERY_AT, true);
    workshop(sim, BUILDING_SMITHY, SMITHY_AT, false);
    spawnSettlerDirect(sim, JOB_COLLECTOR, COLLECTOR_AT.x, COLLECTOR_AT.y, HUMAN_PLAYER, BYZANTINE);
  },
  runTicks: RUN_TICKS,
  checks: [
    {
      label: 'the baker bakes while nobody practises',
      predicate: (sim) => bakeryOutput(sim) > 0,
    },
    {
      label: 'the Byzantine school seats three',
      predicate: (sim) => {
        const owner = components.playerPlacementTribes(sim.world, HUMAN_PLAYER)?.[0];
        return systems.schoolSeats(sim.content, BUILDING_SCHOOL, owner) === BYZANTINE_SCHOOL_SEATS;
      },
    },
    {
      label: 'the idle collector may hone his craft there',
      predicate: collectorMayPractise,
    },
  ],
};

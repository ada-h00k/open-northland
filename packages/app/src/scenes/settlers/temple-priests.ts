import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { CIVILIZATIONS } from '@open-northland/content/catalog/civilizations';
import { BUILDING_TEMPLE, BUILDING_WAREHOUSE_00 } from '@open-northland/content/catalog/ids/index';
import { JOB_CARRIER, JOB_PRIEST } from '@open-northland/content/catalog/jobs';
import { components, type Entity, type Simulation } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  placeBuiltSandboxBuilding,
  spawnSandboxSettlerDirect,
  spawnWorkersAtDoor,
} from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

const { Health, Owner, setStockAmount, Settler } = components;

const MAP_W = 120;
const MAP_H = 44;
/** One column per civilization: a store of oil above its temple, and its soldiers below. */
const FIRST_COLUMN_X = 12;
const COLUMN_STEP = 24;
const STORE_Y = 5;
const TEMPLE_Y = 16;
const SQUAD_Y = 25;
const SQUAD_ROWS = 4;
const SQUAD_COLUMNS = 8;
const PRIESTS = 3;
const STORED_OIL = 5;
/** Neutral both ways, so no priest blesses its people. */
const NEUTRAL_PLAYER = 1;
/** Long enough for a priest to fetch his oil and bless the whole squad. */
const RUN_TICKS = 1500;
const INITIAL_ZOOM = 0.6;

function build(sim: Simulation): void {
  const oil = goodBySlug(sim, 'holy_oil');
  CIVILIZATIONS.forEach((tribe, column) => {
    const x = FIRST_COLUMN_X + column * COLUMN_STEP;
    const store = placeBuiltSandboxBuilding(sim, BUILDING_WAREHOUSE_00, x, STORE_Y, HUMAN_PLAYER, { tribe });
    setStockAmount(sim.world, store, oil, STORED_OIL);
    const temple = placeBuiltSandboxBuilding(sim, BUILDING_TEMPLE, x, TEMPLE_Y, HUMAN_PLAYER, { tribe });
    setStockAmount(sim.world, temple, oil, 1);
    spawnWorkersAtDoor(sim, temple, PRIESTS, { jobType: JOB_PRIEST, tribe });
    spawnWorkersAtDoor(sim, temple, 1, { jobType: JOB_CARRIER, tribe });
    for (let row = 0; row < SQUAD_ROWS; row++) {
      for (let i = 0; i < SQUAD_COLUMNS; i++) {
        spawnSandboxSettlerDirect(sim, ARMED.shortSword, x - 4 + i, SQUAD_Y + row, HUMAN_PLAYER, { tribe });
      }
    }
    spawnSandboxSettlerDirect(sim, ARMED.shortSword, x + 5, SQUAD_Y + 1, NEUTRAL_PLAYER, { tribe });
  });
  sim.enqueueSetup({ kind: 'setDiplomacy', from: HUMAN_PLAYER, to: NEUTRAL_PLAYER, state: 'neutral' });
  sim.enqueueSetup({ kind: 'setDiplomacy', from: NEUTRAL_PLAYER, to: HUMAN_PLAYER, state: 'neutral' });
}

const blessed = (sim: Simulation, e: Entity): boolean => {
  const health = sim.world.get(e, Health);
  return health.hitpoints > health.max;
};

/** The soldiers of `player`, by tribe. */
function soldiers(sim: Simulation, player: number): Map<number, Entity[]> {
  const byTribe = new Map<number, Entity[]>();
  for (const e of sim.world.query(Settler, Owner, Health)) {
    const { jobType, tribe } = sim.world.get(e, Settler);
    if (sim.world.get(e, Owner).player !== player || jobType === JOB_PRIEST || jobType === JOB_CARRIER)
      continue;
    const held = byTribe.get(tribe);
    if (held === undefined) byTribe.set(tribe, [e]);
    else held.push(e);
  }
  return byTribe;
}

/** Every civilization's temple with its three priests and porter, beside a squad to bless. */
export const templePriestsScene: SceneDefinition = {
  id: 'temple-priests',
  seed: 43,
  terrain: grassTerrain(MAP_W, MAP_H),
  graphicTribes: CIVILIZATIONS,
  build,
  runTicks: RUN_TICKS,
  initialZoom: INITIAL_ZOOM,
  progression: false,
  checks: [
    {
      label: "every civilization's priests blessed its whole squad past full health",
      predicate: (sim) => {
        const squads = soldiers(sim, HUMAN_PLAYER);
        return (
          squads.size === CIVILIZATIONS.length &&
          [...squads.values()].every((squad) => squad.every((e) => blessed(sim, e)))
        );
      },
    },
    {
      label: 'no neutral soldier beside them was blessed',
      predicate: (sim) =>
        [...soldiers(sim, NEUTRAL_PLAYER).values()].every((squad) => squad.every((e) => !blessed(sim, e))),
    },
  ],
};

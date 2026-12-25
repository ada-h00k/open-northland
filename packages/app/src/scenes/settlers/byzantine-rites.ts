import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { BYZANTINE } from '@open-northland/content/catalog/civilizations';
import {
  BUILDING_BAKERY,
  BUILDING_POTTERY,
  BUILDING_TEMPLE,
  BUILDING_WAREHOUSE_00,
} from '@open-northland/content/catalog/ids/index';
import { JOB_CARRIER, JOB_PRIEST } from '@open-northland/content/catalog/jobs';
import { components, type Simulation } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  placeBuiltSandboxBuilding,
  spawnSandboxSettlerDirect,
  spawnWorkersAtDoor,
} from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

/**
 * A Byzantine temple with oil to bless the squad and coins to burn for grace, enough of it for one rite
 * already, a bakery and a pottery the age speeds up, and two squads facing each other out of sight, so the
 * player can set what the priests do, call either rite and see it work.
 */

const MAP_W = 60;
const MAP_H = 30;
const STORE_AT = { x: 42, y: 8 } as const;
const TEMPLE_AT = { x: 35, y: 10 } as const;
/** The potter also walks out with his wares, where the age's light on him shows. */
const WORKSHOPS = [
  { type: BUILDING_BAKERY, x: 26, y: 8 },
  { type: BUILDING_POTTERY, x: 38, y: 22 },
] as const;
const SQUAD_AT = { x: 26, y: 18 } as const;
/** Out of sight of the squad and the houses, so the fight waits for the player. */
const ENEMY_AT = { x: 54, y: 18 } as const;
/** Between the temple and the squads. */
const VIEW_AT = { x: 38, y: 14 } as const;
const SQUAD_ROWS = 6;
const SQUAD_COLUMNS = 4;
const PRIESTS = 3;
const STORED_COINS = 60;
const TEMPLE_OIL = 5;
/** Enough for one rite at once, and for the other after a few coins. */
const GRACE_AT_START = 300;
/** Long enough for the porter to bring the coins and the priests to burn them. */
const RUN_TICKS = 1800;
const INITIAL_ZOOM = 0.6;

const { seatGraceOf, setSeatGrace, setStockAmount } = components;

function squad(sim: Simulation, at: { x: number; y: number }, player: number, facing: 1 | -1): void {
  for (let row = 0; row < SQUAD_ROWS; row++) {
    for (let column = 0; column < SQUAD_COLUMNS; column++) {
      spawnSandboxSettlerDirect(sim, ARMED.longSword, at.x - facing * column, at.y + row, player, {
        tribe: BYZANTINE,
      });
    }
  }
}

function build(sim: Simulation): void {
  sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: HUMAN_PLAYER, tribes: [BYZANTINE] });
  const own = { tribe: BYZANTINE };
  const store = placeBuiltSandboxBuilding(
    sim,
    BUILDING_WAREHOUSE_00,
    STORE_AT.x,
    STORE_AT.y,
    HUMAN_PLAYER,
    own,
  );
  setStockAmount(sim.world, store, goodBySlug(sim, 'coin'), STORED_COINS);
  const temple = placeBuiltSandboxBuilding(sim, BUILDING_TEMPLE, TEMPLE_AT.x, TEMPLE_AT.y, HUMAN_PLAYER, own);
  setStockAmount(sim.world, temple, goodBySlug(sim, 'holy_oil'), TEMPLE_OIL);
  spawnWorkersAtDoor(sim, temple, PRIESTS, { jobType: JOB_PRIEST, ...own });
  spawnWorkersAtDoor(sim, temple, 1, { jobType: JOB_CARRIER, ...own });
  setSeatGrace(sim.world, {
    player: HUMAN_PLAYER,
    amount: GRACE_AT_START,
    costs: { divineCare: 0, goldenAge: 0 },
  });
  for (const { type, x, y } of WORKSHOPS) {
    const workshop = placeBuiltSandboxBuilding(sim, type, x, y, HUMAN_PLAYER, own);
    const definition = sim.content.buildings.find((row) => row.typeId === type);
    for (const slot of definition?.stock ?? [])
      setStockAmount(sim.world, workshop, slot.goodType, slot.input ? slot.capacity : 0);
    spawnWorkersAtDoor(sim, workshop, 1, own);
  }
  squad(sim, SQUAD_AT, HUMAN_PLAYER, 1);
  squad(sim, ENEMY_AT, ENEMY_PLAYER, -1);
}

export const byzantineRitesScene: SceneDefinition = {
  id: 'byzantine-rites',
  seed: 72,
  terrain: grassTerrain(MAP_W, MAP_H),
  graphicTribes: [BYZANTINE],
  initialZoom: INITIAL_ZOOM,
  progression: false,
  build,
  runTicks: RUN_TICKS,
  stages: [{ id: 'temple', focus: VIEW_AT, zoom: INITIAL_ZOOM, actions: [] }],
  checks: [
    {
      label: 'the priests burnt coins for grace',
      predicate: (sim) => (seatGraceOf(sim.world, HUMAN_PLAYER)?.amount ?? 0) > GRACE_AT_START,
    },
  ],
};

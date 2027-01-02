import { grassTerrain, VIKING } from '@open-northland/content/catalog/buildings';
import { SARACEN } from '@open-northland/content/catalog/civilizations';
import { BUILDING_WAREHOUSE_01 } from '@open-northland/content/catalog/ids/index';
import { JOB_CARRIER, JOB_TAILOR } from '@open-northland/content/catalog/jobs';
import { components, type Entity, playerCommand, type Simulation, systems } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  placeBuiltSandboxBuilding,
  type SoldierSpawn,
  spawnSettlerDirect,
} from '@open-northland/world/game/sandbox/index';
import { goodBySlug, settlersOfTribe } from '../sandbox-queries.js';
import { staffRow } from '../setting.js';
import type { SceneDefinition } from '../types.js';

/**
 * A Saracen tailor's third workshop sews desert cloaks of wool, and the assistant hands them to soldiers: the
 * bowmen, though they stand farther off, before the swordsmen. Only the extracted content has the workshop;
 * the committed catalogue shows the soldiers alone.
 */

const CLOAK = 'desert_cloak';
const WOOL = 'wool';
const WORKSHOP = 'work_tailor_02';
const STORE_AT = { x: 9, y: 12 } as const;
const WORKSHOP_AT = { x: 19, y: 12 } as const;
const WOOL_UNITS = 40;
/** Cells below the workshop's anchor its crew starts on. */
const CREW_BELOW = 4;
const CREW = [JOB_TAILOR, JOB_TAILOR, JOB_TAILOR, JOB_CARRIER] as const;
const SWORDSMEN_AT = [
  { x: 11, y: 17 },
  { x: 13, y: 17 },
] as const;
const BOWMEN_AT = [
  { x: 27, y: 18 },
  { x: 29, y: 18 },
] as const;
/** The works each tailor has behind him, past what the cloak asks. */
const WORKS_DONE = 40;
/** Enough to carry out the set-up orders: the run proves the setting alone, the hand-out is for the browser. */
const RUN_TICKS = 20;

const { setStockAmount, Settler, SettlerProgress } = components;

const workshopTypeOf = (sim: Simulation): number | undefined =>
  sim.content.buildings.find(({ id }) => id === WORKSHOP)?.typeId;

/** Put {@link WORKS_DONE} works on every track of `jobType` behind `e`. */
function teach(sim: Simulation, e: Entity, jobType: number): void {
  const { experience } = sim.world.mut(e, SettlerProgress);
  for (const track of sim.content.jobExperience)
    if (track.jobType === jobType) experience.set(track.typeId, WORKS_DONE * systems.EXPERIENCE_XP_PER_WORK);
}

function build(sim: Simulation): void {
  const cloak = goodBySlug(sim, CLOAK);
  sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: HUMAN_PLAYER, tribes: [SARACEN] });
  const store = placeBuiltSandboxBuilding(sim, BUILDING_WAREHOUSE_01, STORE_AT.x, STORE_AT.y, HUMAN_PLAYER, {
    tribe: SARACEN,
  });
  setStockAmount(sim.world, store, goodBySlug(sim, WOOL), WOOL_UNITS);
  const type = workshopTypeOf(sim);
  if (type !== undefined) {
    const building = placeBuiltSandboxBuilding(sim, type, WORKSHOP_AT.x, WORKSHOP_AT.y, HUMAN_PLAYER, {
      tribe: SARACEN,
    });
    const crewAt = { x: WORKSHOP_AT.x, y: WORKSHOP_AT.y + CREW_BELOW };
    for (const entity of staffRow(sim, building, CREW, crewAt, SARACEN)) {
      if (sim.world.get(entity, Settler).jobType !== JOB_TAILOR) continue;
      teach(sim, entity, JOB_TAILOR);
      sim.enqueue(playerCommand(HUMAN_PLAYER, { kind: 'setProductionGoods', entity, goods: [cloak] }));
    }
  }
  const spawn =
    (soldier: SoldierSpawn) =>
    ({ x, y }: { readonly x: number; readonly y: number }) =>
      spawnSettlerDirect(sim, soldier, x, y, HUMAN_PLAYER, SARACEN);
  SWORDSMEN_AT.forEach(spawn(ARMED.shortSword));
  BOWMEN_AT.forEach(spawn(ARMED.shortBow));
  sim.enqueueSetup({ kind: 'setAssistantGrant', player: HUMAN_PLAYER, goodType: cloak, enabled: true });
}

export const cloakTailorScene: SceneDefinition = {
  id: 'cloak-tailor',
  seed: 43,
  terrain: grassTerrain(40, 26),
  build,
  graphicTribes: [VIKING, SARACEN],
  initialZoom: 0.9,
  runTicks: RUN_TICKS,
  checks: [
    {
      label: 'the soldiers stand in wait of their cloaks',
      predicate: (sim) => settlersOfTribe(sim, SARACEN).length >= SWORDSMEN_AT.length + BOWMEN_AT.length,
    },
  ],
};

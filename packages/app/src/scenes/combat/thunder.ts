import { ANIMAL_TRIBE_CATTLE } from '@open-northland/content/catalog/animal-tribes';
import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { JOB_BUILDER, JOB_CIVILIST } from '@open-northland/content/catalog/jobs';
import { MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  cellAnchorNode,
  components,
  type Entity,
  type Simulation,
  systems,
  TICKS_PER_SECOND,
  type WorldSnapshot,
} from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  CIVILIAN,
  type SandboxPerson,
  spawnAnimalHerdDirect,
  spawnSettlerAtNode,
} from '@open-northland/world/game/sandbox/index';
import type { SceneDefinition, StageOrder } from '../types.js';
import { equipFighter, spawnAmuletSkirmishes } from './amulet-skirmishes.js';

const { Health, Stance, isHeldFast } = components;
const ROW_PEOPLE: readonly SandboxPerson[] = [
  JOB_CIVILIST,
  CIVILIAN.woman,
  JOB_BUILDER,
  ARMED.shortSword,
  ARMED.longBow,
];
const ROW = { x: 4, y: 6, step: 2 } as const;
/** An animal shows no bones when lightning holds it. */
const COW = { x: 7, y: 8 } as const;
/** Bearers of the amulet who strike men in plate that never fall, for the sparks and the bolts to come on. */
const ANVILS = [
  { x: 4, y: 10, striker: ARMED.longSword },
  { x: 9, y: 10, striker: ARMED.shortSword },
] as const;
const ENDURANCE = 1_000_000;
/** The first skirmish, near enough to tell a bolt's victim; the others lie right of it and below. */
const VIEW = { focus: { x: 31, y: 11 }, zoom: 1.1 };
const BODIES_VIEW = { focus: { x: 8, y: 8 }, zoom: 1.5 };
const HOLD_TICKS = TICKS_PER_SECOND;
/** Within the hold that the row takes on the first tick. */
const RUN_TICKS = HOLD_TICKS - 2;

const rows = new WeakMap<Simulation, readonly Entity[]>();

function build(sim: Simulation): void {
  const row = ROW_PEOPLE.map((person, i) =>
    spawnSettlerAtNode(sim, person, cellAnchorNode(ROW.x + i * ROW.step, ROW.y), HUMAN_PLAYER),
  );
  rows.set(sim, row);
  spawnAnimalHerdDirect(sim, ANIMAL_TRIBE_CATTLE, COW.x, COW.y, { count: 1 });
  for (const target of row) sim.enqueueSetup({ kind: 'debugShock', target, ticks: HOLD_TICKS });
  for (const { x, y, striker } of ANVILS) {
    const node = cellAnchorNode(x, y);
    const bearer = spawnSettlerAtNode(sim, striker, node, HUMAN_PLAYER);
    equipFighter(sim, bearer, 'armor_chain', 'amulet_thunder');
    const beside = { hx: node.hx + 1, hy: node.hy };
    const anvil = spawnSettlerAtNode(sim, ARMED.longSword, beside, ENEMY_PLAYER);
    equipFighter(sim, anvil, 'armor_plate', undefined);
    Object.assign(sim.world.mut(anvil, Health), { hitpoints: ENDURANCE, max: ENDURANCE });
    sim.world.mut(anvil, Stance).mode = systems.MILITARY_MODE.IGNORE;
    components.setMissionBehaviour(sim.world, anvil, MISSION_BEHAVIOUR.PASSIVE, true);
    sim.enqueueSetup({ kind: 'attackUnit', entity: bearer, target: anvil });
  }
  spawnAmuletSkirmishes(sim, 'amulet_thunder');
}

const STAGE_ACTIONS = [
  {
    label: 'strike',
    kind: 'orders' as const,
    orders: (snapshot: WorldSnapshot): StageOrder[] =>
      snapshot.entities
        .filter((entity) => 'Settler' in entity.components && 'Position' in entity.components)
        .map(({ id }) => ({
          by: 'admin',
          command: { kind: 'debugShock', target: id as Entity, ticks: HOLD_TICKS },
        })),
  },
];

export const thunderScene: SceneDefinition = {
  id: 'thunder',
  seed: 41,
  terrain: grassTerrain(76, 48),
  build,
  initialZoom: BODIES_VIEW.zoom,
  runTicks: RUN_TICKS,
  stages: [
    { id: 'bodies', focus: BODIES_VIEW.focus, zoom: BODIES_VIEW.zoom, actions: STAGE_ACTIONS },
    { id: 'skirmishes', focus: VIEW.focus, zoom: VIEW.zoom, actions: STAGE_ACTIONS },
  ],
  checks: [
    {
      label: 'lightning holds everyone in the row',
      predicate: (sim) => rows.get(sim)?.every((e) => isHeldFast(sim.world, e)) === true,
    },
  ],
};

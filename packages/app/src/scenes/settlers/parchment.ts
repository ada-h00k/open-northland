import { grassTerrain, VIKING } from '@open-northland/content/catalog/buildings';
import { GATHERERS, GOOD_WOOD } from '@open-northland/content/catalog/ids/index';
import type { Entity, Simulation } from '@open-northland/sim';
import { cellAnchorNode, components, fx, systems } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { dropSandboxGood, placeFlag, placeResourceNode } from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

const { Equipment, MISC_EQUIP_SLOTS, SettlerProgress, WorkFlag } = components;

const WIDTH = 22;
const HEIGHT = 20;
const WOOD = GATHERERS.find((gatherer) => gatherer.good === GOOD_WOOD);
/** The north row carries a parchment each, the south row nothing; both chop the same trees. */
const PARCHMENT_ROW_Y = 4;
const BARE_ROW_Y = 10;
const FLAG_X = 9;
const CUTTERS_PER_ROW = 3;
const FLAG_RADIUS_NODES = 8;
/** Trees around each flag, enough that no woodcutter waits for one during the run. */
const TREE_OFFSETS = [
  { dx: -4, dy: -1 },
  { dx: -3, dy: 2 },
  { dx: 3, dy: -1 },
  { dx: 4, dy: 2 },
  { dx: -5, dy: 1 },
  { dx: 5, dy: 1 },
] as const;
const RUN_TICKS = 2400;
/** A row of ground heaps of one to five parchments south of the woodcutters, to show every pile state. */
const HEAP_ROW_Y = 15;
const FIRST_HEAP_X = 7;
const HEAP_STEP = 3;
const PILE_STATES = 5;

function woodcutterRow(sim: Simulation, y: number, parchment: boolean): void {
  if (WOOD === undefined) throw new Error('parchment: missing woodcutter');
  for (const { dx, dy } of TREE_OFFSETS) placeResourceNode(sim, WOOD, FLAG_X + dx, y + dy);
  const flag = placeFlag(sim, FLAG_X, y);
  for (let i = 0; i < CUTTERS_PER_ROW; i++) {
    const node = cellAnchorNode(FLAG_X + i, y + 1);
    const e = systems.createSettler(
      sim.world,
      sim.content,
      sim.rng,
      { tribe: VIKING, jobType: WOOD.job, owner: HUMAN_PLAYER, x: node.hx, y: node.hy },
      sim.names,
    );
    if (e === null) throw new Error('parchment: missing woodcutter job');
    sim.world.add(e, WorkFlag, { flag, radius: FLAG_RADIUS_NODES });
    if (!parchment) continue;
    const misc = Array.from({ length: MISC_EQUIP_SLOTS }, (_, slot) =>
      slot === 0 ? { goodType: goodBySlug(sim, 'parchment'), degreeOfUse: fx.fromInt(0) } : null,
    );
    sim.world.add(e, Equipment, { boots: null, tool: null, weapon: null, armor: null, misc });
  }
}

function build(sim: Simulation): void {
  woodcutterRow(sim, PARCHMENT_ROW_Y, true);
  woodcutterRow(sim, BARE_ROW_Y, false);
  const parchment = goodBySlug(sim, 'parchment');
  for (let i = 0; i < PILE_STATES; i++) {
    dropSandboxGood(sim, parchment, FIRST_HEAP_X + i * HEAP_STEP, HEAP_ROW_Y, i + 1);
  }
}

/** The woodcutters that carry a parchment, or those that carry none. */
function row(sim: Simulation, parchment: boolean): Entity[] {
  return [...sim.world.query(WorkFlag, SettlerProgress)].filter(
    (e) => (sim.world.tryGet(e, Equipment)?.misc[0] != null) === parchment,
  );
}

/** A row's experience over every track its work trains. */
function rowExperience(sim: Simulation, parchment: boolean): number {
  let sum = 0;
  for (const e of row(sim, parchment)) {
    for (const points of sim.world.get(e, SettlerProgress).experience.values()) sum += points;
  }
  return sum;
}

export const parchmentScene: SceneDefinition = {
  id: 'parchment',
  seed: 7,
  terrain: grassTerrain(WIDTH, HEIGHT),
  build,
  initialZoom: 0.95,
  runTicks: RUN_TICKS,
  checks: [
    {
      label: 'every parchment bearer has spent part of his parchment',
      predicate: (sim) => {
        const bearers = row(sim, true);
        return (
          bearers.length === CUTTERS_PER_ROW &&
          bearers.every((e) => (sim.world.get(e, Equipment).misc[0]?.degreeOfUse ?? 0) > 0)
        );
      },
    },
    {
      label: 'the parchment row has gained more experience than the bare row',
      predicate: (sim) => {
        const bare = rowExperience(sim, false);
        return bare > 0 && rowExperience(sim, true) > bare;
      },
    },
  ],
};

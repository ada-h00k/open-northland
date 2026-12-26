import { ANIMAL_TRIBE_STAGS } from '@open-northland/content/catalog/animal-tribes';
import { grassTerrain, VIKING } from '@open-northland/content/catalog/buildings';
import { FRANK } from '@open-northland/content/catalog/civilizations';
import { JOB_CARRIER, JOB_HUNTER } from '@open-northland/content/catalog/jobs';
import { cellAnchorNode, components, type Entity, type Simulation } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  placeBuiltSandboxBuilding,
  spawnAnimalHerdDirect,
  spawnSettlerDirect,
} from '@open-northland/world/game/sandbox/index';
import type { SceneDefinition } from '../types.js';

/**
 * The Franks' hunter's hut with its crew beside a store: its hunters track game down and carry it
 * home whole. The committed catalogue has no such house, so there a Frankish hunter works a herd from his flag,
 * and the checks are his. The hut's own run on real content (`test/real-content/scenarios/hunter-hut.test.ts`).
 */

const MAP_W = 64;
const MAP_H = 48;
const RUN_TICKS = 2400;
const FLAG_HUNTER = { x: 28, y: 24 } as const;
const HERD = { x: 34, y: 24 } as const;
const HERD_SIZE = 3;
const HUT = { x: 32, y: 22 } as const;
const STORE = { x: 26, y: 30 } as const;
const HUT_CREW = [JOB_HUNTER, JOB_HUNTER, JOB_CARRIER] as const;
/** Cells south of the hut its crew starts, clear of its front. */
const CREW_ROW = 4;
const ZOOM = 0.8;

const { Settler, SettlerProgress, Stockpile } = components;

const flagHunters = new WeakMap<Simulation, Entity>();

function standHut(sim: Simulation, type: number): void {
  const hut = placeBuiltSandboxBuilding(sim, type, HUT.x, HUT.y, HUMAN_PLAYER, { tribe: FRANK });
  placeBuiltSandboxBuilding(sim, 'stock_00', STORE.x, STORE.y, HUMAN_PLAYER, { tribe: FRANK });
  HUT_CREW.forEach((job, i) => {
    const person = spawnSettlerDirect(sim, job, HUT.x + i, HUT.y + CREW_ROW, HUMAN_PLAYER, FRANK);
    sim.enqueueSetup({ kind: 'assignWorker', entity: person, building: hut, jobPriority: [job] });
  });
}

function standFlagHunter(sim: Simulation): void {
  const hunter = spawnSettlerDirect(sim, JOB_HUNTER, FLAG_HUNTER.x, FLAG_HUNTER.y, HUMAN_PLAYER, FRANK);
  flagHunters.set(sim, hunter);
  const flag = cellAnchorNode(FLAG_HUNTER.x, FLAG_HUNTER.y);
  sim.enqueueSetup({ kind: 'setWorkFlag', entity: hunter, x: flag.hx, y: flag.hy });
  spawnAnimalHerdDirect(sim, ANIMAL_TRIBE_STAGS, HERD.x, HERD.y, { count: HERD_SIZE });
}

function build(sim: Simulation): void {
  const hut = sim.content.buildings.find((house) => house.game !== undefined);
  if (hut === undefined) standFlagHunter(sim);
  else standHut(sim, hut.typeId);
}

export const hunterHutScene: SceneDefinition = {
  id: 'hunter-hut',
  seed: 29,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  graphicTribes: [VIKING, FRANK],
  initialZoom: ZOOM,
  runTicks: RUN_TICKS,
  checks: [
    {
      label: 'the flag hunter brought a stag down and learned from its body',
      predicate: (sim) => {
        const hunter = flagHunters.get(sim);
        return hunter !== undefined && (sim.world.tryGet(hunter, SettlerProgress)?.experience.size ?? 0) > 0;
      },
    },
    {
      label: 'his goods lie on the ground at the flag',
      predicate: (sim) =>
        [...sim.world.query(Stockpile)].some((e) =>
          [...sim.world.get(e, Stockpile).amounts.values()].some((amount) => amount > 0),
        ),
    },
    {
      label: 'the herd by the flag shrank',
      predicate: (sim) =>
        [...sim.world.query(Settler)].filter((e) => sim.world.get(e, Settler).tribe === ANIMAL_TRIBE_STAGS)
          .length < HERD_SIZE,
    },
  ],
};

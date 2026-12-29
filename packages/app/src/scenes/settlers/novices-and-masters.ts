import { grassTerrain } from '@open-northland/content/catalog/buildings';
import {
  BUILDING_HEADQUARTERS,
  GATHERERS,
  GOOD_STONE,
  GOOD_WOOD,
} from '@open-northland/content/catalog/ids/index';
import { JOB_CARRIER } from '@open-northland/content/catalog/jobs';
import { components, type Entity, fx, type Simulation } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  dropSandboxGood,
  placeBuiltSandboxBuilding,
  placeFlag,
  placeResourceNode,
  spawnBoundGatherer,
  spawnWorkersAtDoor,
} from '@open-northland/world/game/sandbox/index';
import { masterTrade } from '../staging.js';
import type { SceneDefinition } from '../types.js';

const { Building, JobAssignment, Position, Settler, Stockpile, Stump } = components;

/** Two camps alike but for the experience of their people, too far apart for one to work in the other. */
const NOVICE_X = 10;
const MASTER_X = 50;
const WIDTH = 60;
const HEIGHT = 24;
const HQ_Y = 7;
/** Heaps of stone below the headquarters, two units each, all within the carrier's reach. */
const HEAPS = { dy: 7, dxs: [-4, -2, 0, 2, 4], units: 2 } as const;
const FLAG_DY = 11;
const TREE_OFFSETS = [
  { dx: -5, dy: 0 },
  { dx: -4, dy: 2 },
  { dx: -2, dy: 3 },
  { dx: 2, dy: 3 },
  { dx: 4, dy: 2 },
  { dx: 5, dy: 0 },
] as const;
const FLAG_RADIUS_NODES = 12;
/** Long enough for the master to have felled and carried visibly more, short of either running out. */
const RUN_TICKS = 1500;

const WOOD = GATHERERS.find((gatherer) => gatherer.good === GOOD_WOOD);

function camp(sim: Simulation, x: number, masters: boolean): void {
  if (WOOD === undefined) throw new Error('novices-and-masters: missing woodcutter');
  const hq = placeBuiltSandboxBuilding(sim, BUILDING_HEADQUARTERS, x, HQ_Y, HUMAN_PLAYER);
  spawnWorkersAtDoor(sim, hq, 1, { jobType: JOB_CARRIER });
  for (const dx of HEAPS.dxs) dropSandboxGood(sim, GOOD_STONE, x + dx, HQ_Y + HEAPS.dy, HEAPS.units);
  const flagY = HQ_Y + FLAG_DY;
  for (const { dx, dy } of TREE_OFFSETS) placeResourceNode(sim, WOOD, x + dx, flagY + dy);
  const cutter = spawnBoundGatherer(sim, WOOD.job, x, flagY + 1, placeFlag(sim, x, flagY), {
    fresh: true,
    radius: FLAG_RADIUS_NODES,
    goodType: GOOD_WOOD,
  });
  if (!masters) return;
  masterTrade(sim, cutter);
  for (const e of sim.world.query(JobAssignment)) {
    if (sim.world.get(e, JobAssignment).workplace === hq) masterTrade(sim, e);
  }
}

/** The headquarters of the masters' camp, or of the novices'. */
function headquarters(sim: Simulation, masters: boolean): Entity {
  const [novice, master] = [...sim.world.query(Building)].sort((a, b) => a - b);
  const hq = masters ? master : novice;
  if (hq === undefined) throw new Error('novices-and-masters: missing headquarters');
  return hq;
}

const stoneIn = (sim: Simulation, masters: boolean): number =>
  sim.world.get(headquarters(sim, masters), Stockpile).amounts.get(GOOD_STONE) ?? 0;

/** The trees felled in the masters' camp, or in the novices'. */
function felledIn(sim: Simulation, masters: boolean): number {
  const middle = fx.fromInt((NOVICE_X + MASTER_X) / 2);
  let felled = 0;
  for (const e of sim.world.query(Stump, Position))
    if (sim.world.get(e, Position).x > middle === masters) felled++;
  return felled;
}

/**
 * A novice carrier and extractor in the west camp, masters of the same trades in the east one, with the same
 * work before them: the master carrier brings two pieces a trip, the master extractor fells twice as fast.
 */
export const novicesAndMastersScene: SceneDefinition = {
  id: 'novices-and-masters',
  seed: 11,
  terrain: grassTerrain(WIDTH, HEIGHT),
  build: (sim) => {
    camp(sim, NOVICE_X, false);
    camp(sim, MASTER_X, true);
  },
  initialZoom: 0.6,
  runTicks: RUN_TICKS,
  checks: [
    {
      label: 'four people work, two in each camp',
      predicate: (sim) => [...sim.world.query(Settler)].length === 4,
    },
    {
      label: 'the master carrier has brought more stone than the novice',
      predicate: (sim) => stoneIn(sim, false) > 0 && stoneIn(sim, true) > stoneIn(sim, false),
    },
    {
      label: 'the master extractor has felled more trees than the novice',
      predicate: (sim) => felledIn(sim, false) > 0 && felledIn(sim, true) > felledIn(sim, false),
    },
  ],
};

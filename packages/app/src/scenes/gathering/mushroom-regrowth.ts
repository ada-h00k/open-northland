import { grassTerrain } from '@open-northland/content/catalog/buildings';
import {
  GATHERERS,
  type GathererSpec,
  GOOD_MUSHROOM,
  GOOD_WOOD,
} from '@open-northland/content/catalog/ids/index';
import { cellAnchorNode, components, nodeOfPosition, type Simulation, systems } from '@open-northland/sim';
import {
  placeFlag,
  placeResourceNode,
  resourceSpecFor,
  spawnBoundGatherer,
} from '@open-northland/world/game/sandbox/index';
import type { SceneDefinition } from '../types.js';

const WIDTH = 24;
const HEIGHT = 14;
/** Saplings on every other cell of the top rows: a young forest, low enough to show the mushrooms that
 *  sprout between its trees, which a grown forest's crowns would hide. */
const FOREST = { x0: 10, x1: 18, y0: 3, y1: 7, step: 2 } as const;
const SAPLING_LEVEL = 1;
/** Mushrooms along the forest's lower edge, close enough that their regrowths reach its gaps. */
const MUSHROOMS = [
  { x: 12, y: 10 },
  { x: 14, y: 10 },
  { x: 16, y: 10 },
] as const;
/** A picked mushroom's spot in the forest, where three regrowths come due early instead of minutes out. */
const PICKED = { x: 13, y: 6 } as const;
const REGROW_DUE_TICKS = [60, 180, 300] as const;
/** The collector's flag below the mushrooms. */
const FLAG_AT = { x: 14, y: 12 } as const;
const FLAG_RADIUS_NODES = 8;
/** Raw experience past any mastery: every pick of the collector finds a second mushroom. */
const MASTER_XP = 1_000_000;
const MASTER_UNITS_PER_PICK = 2;
/** Long enough for every early regrowth and for the collector to bank a pick and its second mushroom,
 *  short of the first regrowth a pick schedules. */
const RUN_TICKS = 900;
const INITIAL_ZOOM = 1.2;

const { Carrying, GroundDrop, Position, Regrowth, Resource, SettlerProgress, Stockpile } = components;

function gatherer(good: number): GathererSpec {
  const spec = GATHERERS.find((g) => g.good === good);
  if (spec === undefined) throw new Error(`mushroom-regrowth: no gatherer spec for good ${good}`);
  return spec;
}

function forestCells(): { x: number; y: number }[] {
  const cells: { x: number; y: number }[] = [];
  for (let y = FOREST.y0; y <= FOREST.y1; y += FOREST.step) {
    for (let x = FOREST.x0; x <= FOREST.x1; x += FOREST.step) cells.push({ x, y });
  }
  return cells;
}

function plantSapling(sim: Simulation, wood: GathererSpec, x: number, y: number): void {
  const node = cellAnchorNode(x, y);
  const tree = systems.createResourceNode(sim.world, sim.content, {
    ...resourceSpecFor(wood, node.hx, node.hy),
    blockLevel: SAPLING_LEVEL,
  });
  if (tree === null) throw new Error('mushroom-regrowth: no wood footprint');
  systems.startTreeGrowth(sim.world, sim.content, tree, SAPLING_LEVEL);
}

function build(sim: Simulation): void {
  const wood = gatherer(GOOD_WOOD);
  const mushroom = gatherer(GOOD_MUSHROOM);
  for (const cell of forestCells()) plantSapling(sim, wood, cell.x, cell.y);
  for (const cell of MUSHROOMS) placeResourceNode(sim, mushroom, cell.x, cell.y);
  const picked = cellAnchorNode(PICKED.x, PICKED.y);
  const spec = resourceSpecFor(mushroom, picked.hx, picked.hy);
  for (const dueAtTick of REGROW_DUE_TICKS) {
    sim.world.add(sim.world.create(), Regrowth, {
      kind: 'mushroom',
      dueAtTick,
      hx: picked.hx,
      hy: picked.hy,
      goodType: spec.good,
      harvestAtomic: spec.harvestAtomic,
    });
  }
  const flag = placeFlag(sim, FLAG_AT.x, FLAG_AT.y);
  const collector = spawnBoundGatherer(sim, mushroom.job, FLAG_AT.x, FLAG_AT.y + 1, flag, {
    fresh: true,
    radius: FLAG_RADIUS_NODES,
  });
  const tracks = sim.content.jobExperience.filter((track) => track.jobType === mushroom.job);
  sim.world.mut(collector, SettlerProgress).skill = new Map(tracks.map((track) => [track.typeId, MASTER_XP]));
}

/** The collector's picks: the regrowths they scheduled, none of them due yet. */
function picks(sim: Simulation): number {
  let count = 0;
  for (const e of sim.world.query(Regrowth)) {
    const regrowth = sim.world.get(e, Regrowth);
    if (regrowth.kind === 'mushroom' && regrowth.dueAtTick > sim.tick) count++;
  }
  return count;
}

/** The mushrooms gathered so far: on the ground, at the flag and in the collector's hands. */
function gatheredMushrooms(sim: Simulation): number {
  let units = 0;
  for (const e of sim.world.query(Stockpile)) {
    units += sim.world.get(e, Stockpile).amounts.get(GOOD_MUSHROOM) ?? 0;
  }
  for (const e of sim.world.query(Carrying)) units += sim.world.get(e, Carrying).amount;
  return units;
}

/** Whether a mushroom stands on a node no authored mushroom took. */
function sproutedMushroom(sim: Simulation): boolean {
  const authored = new Set(
    MUSHROOMS.map(({ x, y }) => {
      const node = cellAnchorNode(x, y);
      return `${node.hx},${node.hy}`;
    }),
  );
  for (const e of sim.world.query(Resource, Position)) {
    if (sim.world.get(e, Resource).goodType !== GOOD_MUSHROOM) continue;
    const pos = sim.world.get(e, Position);
    const at = nodeOfPosition(pos.x, pos.y);
    if (!authored.has(`${at.hx},${at.hy}`)) return true;
  }
  return false;
}

/**
 * Mushrooms regrow in the forest: a picked mushroom may sprout again there minutes later, and every pick
 * a collector makes schedules one such regrowth. The collector is a master, so each of his picks leaves a
 * second mushroom on the ground, which he fetches next.
 */
export const mushroomRegrowthScene: SceneDefinition = {
  id: 'mushroom-regrowth',
  seed: 11,
  terrain: grassTerrain(WIDTH, HEIGHT),
  build,
  runTicks: RUN_TICKS,
  initialZoom: INITIAL_ZOOM,
  checks: [
    { label: 'a mushroom sprouted in the forest', predicate: sproutedMushroom },
    { label: "the collector's pick scheduled a mushroom's regrowth", predicate: (sim) => picks(sim) > 0 },
    {
      label: 'each pick of the master gathered two mushrooms',
      predicate: (sim) => gatheredMushrooms(sim) === MASTER_UNITS_PER_PICK * picks(sim),
    },
    {
      label: 'he fetched the second mushrooms, the latest at most still on the ground',
      predicate: (sim) => picks(sim) > 1 && [...sim.world.query(GroundDrop)].length <= 1,
    },
  ],
};

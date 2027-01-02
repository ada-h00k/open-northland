import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WORK_FLAG_RADIUS,
  MoveGoal,
  Owner,
  PathRequest,
  PathRoute,
  Position,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { playerCommand, positionOfNode, type Simulation } from '../../../src/index.js';
import { stampResourceFootprintData } from '../../../src/systems/footprint/index.js';
import { type ForbiddenZoneView, forbiddenZoneOf } from '../../../src/systems/forbidden-zone/index.js';
import { terrainOf } from '../../fixtures/terrain.js';
import { bindToFlag, makeWoodcutter, placeFellableTree } from '../settlers/drives/gatherer-flag/support.js';
import {
  CARRIER,
  CROSSING_TICKS,
  EAST,
  inZone,
  MID_ROW,
  NODES_PER_TILE,
  newSim,
  nodeAtTile,
  PLAYER,
  paint,
  person,
  WEST,
  ZONE_TILE,
} from './support.js';

/** Time for a walker to take two steps. */
const TWO_STEPS_TICKS = 16;

function zoneOf(sim: Simulation): ForbiddenZoneView {
  const zone = forbiddenZoneOf(sim.world, sim.content, terrainOf(sim), PLAYER);
  if (zone === null) throw new Error('no zone was painted');
  return zone;
}

/** A woodcutter of the player's bound to a flag, by default where he stands. */
function gathererAt(sim: Simulation, x: number, y: number, flag = { x, y }): Entity {
  const e = makeWoodcutter(sim, x, y);
  sim.world.add(e, Owner, { player: PLAYER });
  bindToFlag(sim, e, flag.x, flag.y, DEFAULT_WORK_FLAG_RADIUS);
  return e;
}

/** A wall nobody works at down the map's node column `hx`, but for the rows within `gap` of `gapRow`. */
function wallColumn(sim: Simulation, hx: number, gapRow: number, gap: number): void {
  for (let hy = 0; hy < terrainOf(sim).height; hy++) {
    if (Math.abs(hy - gapRow) <= gap) continue;
    const block = sim.world.create();
    sim.world.add(block, Position, positionOfNode(hx, hy));
    const walk = [
      { dx: 0, dy: 0 },
      { dx: 1, dy: 0 },
    ];
    stampResourceFootprintData(sim.world, block, { walk, build: [], work: [] });
  }
}

describe('walks round the forbidden zone', () => {
  it.each([[false], [true]])(
    'takes the work on his side of a wall whose one gap it closes, asking for no walk past it (signposts %s)',
    (enabled) => {
      const sim = newSim();
      sim.enqueueSetup({ kind: 'setSignpostNavigation', enabled });
      // By the walk through the gap too, every tree past the wall is nearer than the one on his side.
      const workRow = MID_ROW - 5;
      const gatherer = gathererAt(sim, ZONE_TILE - 4, workRow);
      const ownTree = placeFellableTree(sim, 1, workRow);
      for (let i = 2; i < 6; i++) placeFellableTree(sim, ZONE_TILE + i, workRow);
      wallColumn(sim, ZONE_TILE * NODES_PER_TILE, MID_ROW * NODES_PER_TILE, 2);
      paint(sim, [[ZONE_TILE, MID_ROW]]);
      let refused = 0;
      for (let t = 0; t < CROSSING_TICKS && sim.world.isAlive(ownTree); t++) {
        sim.step();
        if (sim.world.tryGet(gatherer, PathRequest)?.failed === true) refused++;
      }
      expect(refused).toBe(0);
      expect(sim.world.isAlive(ownTree)).toBe(false);
      expect(zoneOf(sim).mayWalk(nodeAtTile(sim, WEST, workRow), nodeAtTile(sim, EAST, workRow))).toBe(false);
    },
  );

  it('turns round the zone at whatever moment of his walk along its edge the goal moves past it', () => {
    const middle = ZONE_TILE * NODES_PER_TILE;
    const radius = 4;
    // Stamped on odd rows alone: their closed nodes lie half a node nearer the column he walks down, which
    // he passes between two stops.
    const stamps = Array.from({ length: 11 }, (_, i) => ({ x: middle, y: 15 + 2 * i }));
    const column = middle + radius + 1;
    const north = 12;
    const south = 36;
    for (let walked = 1; walked <= TWO_STEPS_TICKS; walked++) {
      const sim = newSim();
      const terrain = terrainOf(sim);
      const e = person(sim, CARRIER, WEST, MID_ROW);
      Object.assign(sim.world.mut(e, Position), positionOfNode(column, north));
      sim.enqueue(
        playerCommand(PLAYER, {
          kind: 'paintForbiddenZone',
          player: PLAYER,
          stamps,
          radius,
          shape: 'circle',
          closed: true,
        }),
      );
      sim.step();
      sim.world.add(e, MoveGoal, { cell: terrain.nodeAt(column, south) });
      sim.run(walked);
      const pastIt = nodeAtTile(sim, WEST, MID_ROW);
      sim.world.add(e, MoveGoal, { cell: pastIt });
      sim.run(2);
      const { nodes } = sim.world.get(e, PathRoute);
      expect(nodes.at(-1)).toBe(pastIt);
      expect(nodes.filter((node) => zoneOf(sim).closes(node))).toEqual([]);
    }
  });

  it('leads a man out of the part painted over him and round the other part that lay on his way', () => {
    const sim = newSim();
    const gatherer = gathererAt(sim, WEST, MID_ROW, { x: EAST, y: MID_ROW });
    const tree = placeFellableTree(sim, EAST, MID_ROW);
    sim.run(TWO_STEPS_TICKS);
    expect(sim.world.has(gatherer, MoveGoal)).toBe(true);
    paint(sim, [
      [WEST, MID_ROW],
      [ZONE_TILE, MID_ROW],
    ]);
    expect(inZone(sim, gatherer)).toBe(true);
    let out = false;
    let backIn = 0;
    for (let t = 0; t < CROSSING_TICKS && sim.world.isAlive(tree); t++) {
      sim.step();
      if (!inZone(sim, gatherer)) out = true;
      else if (out) backIn++;
    }
    expect(backIn).toBe(0);
    expect(sim.world.isAlive(tree)).toBe(false);
  });
});

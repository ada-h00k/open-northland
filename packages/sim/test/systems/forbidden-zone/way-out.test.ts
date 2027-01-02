import { describe, expect, it } from 'vitest';
import { FORBIDDEN_ZONE_BRUSH_MAX, MoveGoal, Position } from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { cellAnchorNode, nodeOfPosition, Simulation } from '../../../src/index.js';
import { testContent } from '../../fixtures/content.js';
import { justAbove, NEED_DRIVE_THRESHOLD } from '../../fixtures/needs.js';
import { needsOf, setNeeds } from '../../fixtures/settler.js';
import { grassCellMap } from '../../fixtures/terrain.js';
import { HEADQUARTERS } from '../economy/construction/system/support.js';
import { runTicks } from '../settlers/drives/gatherer-flag/support.js';
import {
  CARRIER,
  CROSSING_TICKS,
  EAST,
  houseAt,
  inZone,
  MID_ROW,
  NODES_PER_TILE,
  newSim,
  nodeAtTile,
  paint,
  person,
  standingNode,
  trunkAt,
  ZONE_TILE,
} from './support.js';

/** The fixture's food, which its headquarters stores. */
const FOOD = 3;
/** In tiles: the walk out of the middle takes many steps. */
const DEEP_RADIUS = 6;
/** In tiles from the zone's middle, the path of a stroke three tiles wide to either side: a hole two tiles
 *  deep stays open in the middle. */
const RING_RADIUS = 5;
const RING = [
  [RING_RADIUS, 0],
  [4, 3],
  [3, 4],
  [0, RING_RADIUS],
  [-3, 4],
  [-4, 3],
  [-RING_RADIUS, 0],
  [-4, -3],
  [-3, -4],
  [0, -RING_RADIUS],
  [3, -4],
  [4, -3],
] as const;

/** In tiles from the middle, a stand in the zone nearer to the hole than to the ground round it. */
const BESIDE_HOLE = 3;

/** In tiles: a map whose middle lies further from open ground than a search for a stand looks. */
const WIDE_MAP = 90;
const WIDE_MIDDLE = WIDE_MAP / 2;
const WIDE_BRUSH = FORBIDDEN_ZONE_BRUSH_MAX / NODES_PER_TILE;
/** The path of a stroke of the widest brush that leaves a clearing four tiles deep. */
const WIDE_RING_RADIUS = WIDE_BRUSH + 4;
const WIDE_RING_STAMPS = 24;
/** Ticks to walk out of it. */
const WIDE_TICKS = 3000;

/** In tiles from the headquarters' middle to the trunks round its yard. */
const YARD_RADIUS = 5;
/** A map of less ground than the zone may cut off as its own. */
const ISLE_WIDTH = 12;
const ISLE_HEIGHT = 10;

/** How many tiles `e` stands from a tile, the middle of the zone. */
function tilesFromMiddle(sim: Simulation, e: Entity, x = ZONE_TILE, y = MID_ROW): number {
  const p = sim.world.get(e, Position);
  const at = nodeOfPosition(p.x, p.y);
  const middle = cellAnchorNode(x, y);
  return Math.hypot(at.hx - middle.hx, at.hy - middle.hy) / NODES_PER_TILE;
}

describe('the way out of the forbidden zone', () => {
  it('leads a hungry man from deep inside out to a meal', () => {
    const sim = newSim();
    houseAt(sim, HEADQUARTERS, EAST, MID_ROW, { stock: [[FOOD, 1]] });
    const e = person(sim, CARRIER, ZONE_TILE, MID_ROW);
    const hungry = justAbove(NEED_DRIVE_THRESHOLD);
    setNeeds(sim, e, { hunger: hungry });
    paint(sim, [[ZONE_TILE, MID_ROW]], { radius: DEEP_RADIUS });
    runTicks(sim, CROSSING_TICKS);
    expect(needsOf(sim, e).hunger).toBeLessThan(hungry);
    expect(inZone(sim, e)).toBe(false);
  });

  it('leads to the open ground round the zone from a hole left in it and from beside the hole', () => {
    const sim = newSim();
    const inHole = person(sim, CARRIER, ZONE_TILE, MID_ROW);
    const beside = person(sim, CARRIER, ZONE_TILE + BESIDE_HOLE, MID_ROW);
    paint(
      sim,
      RING.map(([x, y]) => [ZONE_TILE + x, MID_ROW + y]),
    );
    expect([inHole, beside].map((e) => inZone(sim, e))).toEqual([false, true]);
    runTicks(sim, CROSSING_TICKS);
    for (const e of [inHole, beside]) {
      expect(inZone(sim, e)).toBe(false);
      expect(tilesFromMiddle(sim, e)).toBeGreaterThan(RING_RADIUS);
    }
  });

  it('leads out of a clearing in the middle of a zone many tiles wide', () => {
    const sim = new Simulation({ seed: 3, content: testContent(), map: grassCellMap(WIDE_MAP, WIDE_MAP) });
    const inHole = person(sim, CARRIER, WIDE_MIDDLE, WIDE_MIDDLE);
    const beside = person(sim, CARRIER, WIDE_MIDDLE + WIDE_RING_RADIUS - WIDE_BRUSH + 2, WIDE_MIDDLE);
    const ring = Array.from({ length: WIDE_RING_STAMPS }, (_, i): [number, number] => {
      const angle = (2 * Math.PI * i) / WIDE_RING_STAMPS;
      return [
        WIDE_MIDDLE + Math.round(WIDE_RING_RADIUS * Math.cos(angle)),
        WIDE_MIDDLE + Math.round(WIDE_RING_RADIUS * Math.sin(angle)),
      ];
    });
    paint(sim, ring, { radius: WIDE_BRUSH });
    expect([inHole, beside].map((e) => inZone(sim, e))).toEqual([false, true]);
    sim.run(WIDE_TICKS);
    for (const e of [inHole, beside]) {
      expect(inZone(sim, e)).toBe(false);
      expect(tilesFromMiddle(sim, e, WIDE_MIDDLE, WIDE_MIDDLE)).toBeGreaterThan(WIDE_RING_RADIUS);
    }
  });

  it('is none from a walled yard it closes whole, where people go on eating', () => {
    const sim = newSim();
    const middle = cellAnchorNode(ZONE_TILE, MID_ROW);
    const yard = YARD_RADIUS * NODES_PER_TILE;
    for (let dy = -yard; dy <= yard; dy++) {
      const inner = Math.abs(dy) < yard;
      for (let dx = -yard; dx <= yard; dx += inner ? 2 * yard : 1)
        trunkAt(sim, middle.hx + dx, middle.hy + dy);
    }
    houseAt(sim, HEADQUARTERS, ZONE_TILE, MID_ROW, { stock: [[FOOD, 1]] });
    const e = person(sim, CARRIER, ZONE_TILE - 3, MID_ROW);
    const hungry = justAbove(NEED_DRIVE_THRESHOLD);
    setNeeds(sim, e, { hunger: hungry });
    paint(sim, [[ZONE_TILE, MID_ROW]], { radius: 2 * YARD_RADIUS });
    sim.run(CROSSING_TICKS);
    expect(needsOf(sim, e).hunger).toBeLessThan(hungry);
  });
});

describe('a spot closed on an island of a few tiles', () => {
  it('is walked round like any other', () => {
    const sim = new Simulation({
      seed: 3,
      content: testContent(),
      map: grassCellMap(ISLE_WIDTH, ISLE_HEIGHT),
    });
    const middle = ISLE_WIDTH / 2;
    const row = ISLE_HEIGHT / 2;
    const e = person(sim, CARRIER, 1, row);
    paint(sim, [[middle, row]], { radius: 1 });
    const goal = nodeAtTile(sim, ISLE_WIDTH - 2, row);
    sim.world.add(e, MoveGoal, { cell: goal });
    let inside = 0;
    let arrived = false;
    for (let t = 0; t < CROSSING_TICKS && !arrived; t++) {
      sim.step();
      if (inZone(sim, e)) inside++;
      arrived = standingNode(sim, e) === goal;
    }
    expect(arrived).toBe(true);
    expect(inside).toBe(0);
  });
});

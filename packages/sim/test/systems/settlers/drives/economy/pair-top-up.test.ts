import { describe, expect, it } from 'vitest';
import {
  Building,
  Carrying,
  JobAssignment,
  Position,
  Settler,
  SiteAssignment,
  Stockpile,
} from '../../../../../src/components/index.js';
import type { Entity } from '../../../../../src/ecs/world.js';
import { nodeOfPosition, Simulation } from '../../../../../src/index.js';
import { dropGood } from '../../../../../src/systems/command/world-edit.js';
import {
  PAIR_TOP_UP_REACH,
  pairTopUp,
} from '../../../../../src/systems/settlers/drives/economy/pair-top-up.js';
import { stockCapacity } from '../../../../../src/systems/stores/index.js';
import { placing } from '../../../../fixtures/buildings.js';
import { testContent } from '../../../../fixtures/content.js';
import { ctxOf } from '../../../../fixtures/context.js';
import { PAIR_UNITS, pairCarryContent } from '../../../../fixtures/pair-carry.js';
import { plannerContextAt } from '../../../../fixtures/planner.js';
import { grassNodeMap } from '../../../../fixtures/terrain.js';
import {
  BUILDER,
  constructionContent,
  HOUSE,
  STONE,
  siteAt,
} from '../../../economy/construction/system/support.js';

const VIKING = 1;
const P0 = 0;
const CARRIER = 24;
const HEADQUARTERS = 1;
const WOOD = 1;
const MAP_NODES = 80;
const HQ_AT = { hx: 30, hy: 20 };
const PORTER_AT = { hx: 22, hy: 20 };
/** The single unit the porter, nearest to it, lifts first. */
const PILE_AT = { hx: 24, hy: 26 };
const NEAR_AT = { hx: 26, hy: 26 };
/** Past the reach from the first heap, still inside the porter's pickup area. */
const FAR_AT = { hx: 24, hy: 26 + PAIR_TOP_UP_REACH + 4 };
/** Where a heap lies at the reach's edge from the porter, and one node past it. */
const EDGE_AT = { hx: PORTER_AT.hx - PAIR_TOP_UP_REACH, hy: PORTER_AT.hy };
const PAST_EDGE_AT = { hx: EDGE_AT.hx - 1, hy: EDGE_AT.hy };
const ONE_WOOD = { goodType: WOOD, amount: 1 };
const TRIP_TICKS = 1_500;

function porterAtStore(content = pairCarryContent(testContent(), VIKING)): {
  s: Simulation;
  hq: Entity;
  porter: Entity;
} {
  const s = new Simulation({ seed: 5, content, map: grassNodeMap(MAP_NODES, MAP_NODES) });
  s.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  s.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(s.content, HEADQUARTERS, VIKING),
    x: HQ_AT.hx,
    y: HQ_AT.hy,
    owner: P0,
    force: true,
  });
  s.enqueueSetup({
    kind: 'spawnSettler',
    jobType: CARRIER,
    x: PORTER_AT.hx,
    y: PORTER_AT.hy,
    tribe: VIKING,
    owner: P0,
  });
  s.step();
  const hq = [...s.world.query(Building)][0];
  const porter = [...s.world.query(Settler)][0];
  if (hq === undefined || porter === undefined) throw new Error('fixture missing');
  s.world.add(porter, JobAssignment, { workplace: hq });
  return { s, hq, porter };
}

function dropWood(s: Simulation, at: { hx: number; hy: number }): void {
  s.enqueueSetup({ kind: 'dropGood', good: WOOD, x: at.hx, y: at.hy, amount: 1 });
  s.step();
}

/** The wood the first delivery into `hq` brings. */
function firstDelivery(s: Simulation, hq: Entity): number {
  const stock = (): number => s.world.get(hq, Stockpile).amounts.get(WOOD) ?? 0;
  for (let tick = 0; tick < TRIP_TICKS && stock() === 0; tick++) s.step();
  return stock();
}

describe('a pair carrier topping its load up', () => {
  it('lifts the second unit from a heap close by before the trip to the store', () => {
    const { s, hq, porter } = porterAtStore();
    dropWood(s, PILE_AT);
    dropWood(s, NEAR_AT);
    let most = 0;
    for (let tick = 0; tick < TRIP_TICKS && most < PAIR_UNITS; tick++) {
      s.step();
      most = Math.max(most, s.world.tryGet(porter, Carrying)?.amount ?? 0);
    }
    expect(most).toBe(PAIR_UNITS);
    expect(firstDelivery(s, hq)).toBe(PAIR_UNITS);
  });

  it('carries a single unit home when the next heap lies past the reach', () => {
    const { s, hq } = porterAtStore();
    dropWood(s, PILE_AT);
    dropWood(s, FAR_AT);
    expect(firstDelivery(s, hq)).toBe(1);
  });
});

/** A heap of `amount` `good` on node `at`, laid without a tick passing. */
function heapAt(s: Simulation, good: number, at: { hx: number; hy: number }, amount = 1): void {
  dropGood(s.world, ctxOf(s), { kind: 'dropGood', good, x: at.hx, y: at.hy, amount });
}

/** The top-up `e`, standing where it stands, plans for `load` bound to `sink`. */
function topUpOf(s: Simulation, e: Entity, load: { goodType: number; amount: number }, sink: Entity) {
  const terrain = s.terrain;
  if (terrain === undefined) throw new Error('missing terrain');
  const at = s.world.get(e, Position);
  const node = nodeOfPosition(at.x, at.y);
  return pairTopUp(plannerContextAt(s, e, terrain.nodeAt(node.hx, node.hy)).plan, load, sink);
}

describe('pairTopUp', () => {
  it(`reaches a heap ${PAIR_TOP_UP_REACH} nodes away and none further`, () => {
    const atEdge = porterAtStore();
    heapAt(atEdge.s, WOOD, EDGE_AT);
    expect(topUpOf(atEdge.s, atEdge.porter, ONE_WOOD, atEdge.hq)).toMatchObject({
      goodType: WOOD,
      amount: 1,
    });

    const pastEdge = porterAtStore();
    heapAt(pastEdge.s, WOOD, PAST_EDGE_AT);
    expect(topUpOf(pastEdge.s, pastEdge.porter, ONE_WOOD, pastEdge.hq)).toBeNull();
  });

  it('takes nothing more when the store has room only for the load, or the hands are full', () => {
    const { s, hq, porter } = porterAtStore();
    heapAt(s, WOOD, EDGE_AT);
    expect(topUpOf(s, porter, { goodType: WOOD, amount: PAIR_UNITS }, hq)).toBeNull();
    s.world.mut(hq, Stockpile).amounts.set(WOOD, stockCapacity(s.world, ctxOf(s), hq, WOOD) - 1);
    expect(topUpOf(s, porter, ONE_WOOD, hq)).toBeNull();
  });

  it('leaves a carrier of a nation without the pair at one unit', () => {
    const { s, hq, porter } = porterAtStore(testContent());
    heapAt(s, WOOD, EDGE_AT);
    expect(topUpOf(s, porter, ONE_WOOD, hq)).toBeNull();
  });

  it("tops a site's material up for a pair nation's builder at it, never past the bill", () => {
    const topUpFor = (content: ReturnType<typeof constructionContent>, carried: number, crews = true) => {
      const s = new Simulation({ seed: 5, content, map: grassNodeMap(MAP_NODES, MAP_NODES) });
      const site = siteAt(s, HOUSE, HQ_AT.hx, HQ_AT.hy);
      s.enqueueSetup({
        kind: 'spawnSettler',
        jobType: BUILDER,
        x: PORTER_AT.hx,
        y: PORTER_AT.hy,
        tribe: VIKING,
        owner: P0,
      });
      s.step();
      const builder = [...s.world.query(Settler)][0];
      if (builder === undefined) throw new Error('no builder');
      // The builder takes the site up on its first tick; one that does not work there is let go of it.
      if (s.world.get(builder, SiteAssignment).site !== site) throw new Error('builder off the site');
      if (!crews) s.world.remove(builder, SiteAssignment);
      heapAt(s, STONE, EDGE_AT);
      return topUpOf(s, builder, { goodType: STONE, amount: carried }, site);
    };
    expect(topUpFor(pairCarryContent(constructionContent(), VIKING), 1)).toMatchObject({
      goodType: STONE,
      amount: 1,
    });
    // The house's bill takes two stone: a pair in hand covers it.
    expect(topUpFor(pairCarryContent(constructionContent(), VIKING), PAIR_UNITS)).toBeNull();
    expect(topUpFor(constructionContent(), 1)).toBeNull();
    // A settler whose load finds a site it does not work on carries what its own hands take.
    expect(topUpFor(pairCarryContent(constructionContent(), VIKING), 1, false)).toBeNull();
  });
});

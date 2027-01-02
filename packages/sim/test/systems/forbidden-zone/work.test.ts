import { describe, expect, it } from 'vitest';
import {
  Carrying,
  CurrentAtomic,
  JobAssignment,
  MoveGoal,
  Owner,
  PathRequest,
  SiteAssignment,
  Stockpile,
  UnderConstruction,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import {
  BUILDER,
  constructionContent,
  HEADQUARTERS,
  HOUSE,
  STONE,
  WOOD,
} from '../economy/construction/system/support.js';
import {
  bindToFlag,
  makeWoodcutter,
  placeFellableTree,
  runTicks,
} from '../settlers/drives/gatherer-flag/support.js';
import {
  CROSSING_TICKS,
  houseAt,
  inZone,
  MID_ROW,
  newSim,
  nodeAtTile,
  PLAYER,
  paint,
  person,
  WEST,
  ZONE_TILE,
} from './support.js';

/** The fixture's farm, its worker's trade and what he brings home to it. */
const FARM = 5;
const FARMER = 18;
const WHEAT = 6;
/** A tree this many tiles east of a cutter's flag lies in its radius, in nodes, and the other cutter's tree
 *  {@link ROWS_APART} rows off does not. */
const TREE_TILES = 5;
const FLAG_RADIUS = 12;
const ROWS_APART = 4;
/** Past the refusal of a walk and the giving up of its goal. */
const REFUSED_TICKS = 100;
/** Time for the walk to the tree, and shorter than a refused goal stays remembered. */
const WALK_TICKS = 150;
/** Time for three round trips between the store and the site, and the hammering. */
const BUILD_TICKS = 4000;

describe('work the forbidden zone closes', () => {
  it('is taken up at once by everyone it was refused to when a stroke opens it', () => {
    const sim = newSim();
    const treeTile = WEST + TREE_TILES;
    const zone = [[treeTile, MID_ROW]] as const;
    const treeOf = new Map<Entity, Entity>();
    paint(sim, zone);
    for (const row of [MID_ROW - ROWS_APART / 2, MID_ROW + ROWS_APART / 2]) {
      const cutter = makeWoodcutter(sim, WEST, row);
      sim.world.add(cutter, Owner, { player: PLAYER });
      bindToFlag(sim, cutter, WEST, row, FLAG_RADIUS);
      treeOf.set(cutter, placeFellableTree(sim, treeTile, row));
      sim.world.add(cutter, MoveGoal, { cell: nodeAtTile(sim, treeTile, row) });
    }
    const refused = new Set<Entity>();
    for (let t = 0; t < REFUSED_TICKS; t++) {
      sim.step();
      for (const e of treeOf.keys()) if (sim.world.tryGet(e, PathRequest)?.failed === true) refused.add(e);
    }
    expect(refused.size).toBe(treeOf.size);
    paint(sim, zone, { closed: false });
    const felling = new Map<Entity, Entity>();
    for (let t = 0; t < WALK_TICKS; t++) {
      sim.step();
      for (const e of treeOf.keys()) {
        const effect = sim.world.tryGet(e, CurrentAtomic)?.effect;
        if (effect?.kind === 'harvest') felling.set(e, effect.resource);
      }
    }
    for (const [cutter, tree] of treeOf) expect(felling.get(cutter)).toBe(tree);
  });

  it('goes on at a building site from its open side when the side nearest the builder is closed', () => {
    const sim = newSim(constructionContent());
    houseAt(sim, HEADQUARTERS, WEST, MID_ROW, {
      stock: [
        [STONE, 2],
        [WOOD, 1],
      ],
    });
    const site = houseAt(sim, HOUSE, ZONE_TILE, MID_ROW, { finished: false });
    const builder = person(sim, BUILDER, WEST, MID_ROW);
    sim.world.add(builder, SiteAssignment, { site, pinned: true });
    // Ends on the site's own node, so it takes in the stands on that side alone.
    paint(sim, [[ZONE_TILE - 2, MID_ROW]], { radius: 2 });
    for (let t = 0; t < BUILD_TICKS && sim.world.has(site, UnderConstruction); t++) sim.step();
    expect(sim.world.has(site, UnderConstruction)).toBe(false);
  });

  it('leaves a man with a load for his house waiting outside, refused no walk, and he brings it in once it is open', () => {
    const sim = newSim();
    const farm = houseAt(sim, FARM, ZONE_TILE, MID_ROW);
    const farmer = person(sim, FARMER, WEST, MID_ROW);
    sim.world.add(farmer, JobAssignment, { workplace: farm });
    sim.world.add(farmer, Carrying, { goodType: WHEAT, amount: 1 });
    paint(sim, [[ZONE_TILE, MID_ROW]]);
    let refusedTicks = 0;
    for (let t = 0; t < CROSSING_TICKS; t++) {
      sim.step();
      if (sim.world.tryGet(farmer, PathRequest)?.failed === true) refusedTicks++;
    }
    expect(refusedTicks).toBe(0);
    expect(inZone(sim, farmer)).toBe(false);
    paint(sim, [[ZONE_TILE, MID_ROW]], { closed: false });
    runTicks(sim, CROSSING_TICKS);
    expect(sim.world.get(farm, Stockpile).amounts.get(WHEAT)).toBeGreaterThan(0);
  });
});

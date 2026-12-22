import { describe, expect, it } from 'vitest';
import { GroundDrop, HarvestedBy, MoveGoal, Owner } from '../../../../../src/components/index.js';
import { Simulation } from '../../../../../src/index.js';
import { plannerSystem } from '../../../../../src/systems/index.js';
import { testContent } from '../../../../fixtures/content.js';
import { roughNodeMap } from '../../../../fixtures/terrain.js';
import {
  bindToFlag,
  ctxOf,
  grassMap,
  groundHeapWood,
  makeLooseTrunk,
  makeWoodcutter,
  NARROW_RADIUS,
  placeFellableTree,
  runTicks,
  storeWood,
  TREE_WOOD_YIELD,
  WIDE_RADIUS,
} from './support.js';

/** Ground this rough spends a goods search's budget well short of {@link FAR_TILE}, which a walk reaches. */
const ROUGHNESS = 3;
const FAR_TILE = 14;

describe('flag-bound gatherer - carries only what it dug (req 2)', () => {
  it('never touches a foreign loose pile over a full run - only its own tree reaches the flag', () => {
    const sim = new Simulation({ seed: 5, content: testContent(), map: grassMap(12, 1) });
    const gatherer = makeWoodcutter(sim, 0, 0);
    bindToFlag(sim, gatherer, 5, 0, WIDE_RADIUS);
    placeFellableTree(sim, 1, 0); // its own work, in radius
    const loose = makeLooseTrunk(sim, 8, 0, TREE_WOOD_YIELD); // in radius, but not its own - must be ignored

    const violations = runTicks(sim, 900);

    expect(groundHeapWood(sim)).toBe(TREE_WOOD_YIELD); // exactly its own tree's yield piled by the flag, no more
    expect(storeWood(sim, loose)).toBe(TREE_WOOD_YIELD); // the foreign pile is left in peace
    expect(sim.world.has(loose, GroundDrop)).toBe(true); // still an untouched, uncollected trunk
    expect(violations).toEqual([]);
  });

  it('goes back for its own drop past the reach of its goods search, inside its flag area alone', () => {
    const fetchesOwnDrop = (radius: number): boolean => {
      const map = roughNodeMap(40, 3, () => ROUGHNESS);
      const sim = new Simulation({ seed: 1, content: testContent(), map });
      sim.enqueueSetup({ kind: 'setSignpostNavigation', enabled: true });
      sim.step();
      const gatherer = makeWoodcutter(sim, 0, 0);
      sim.world.add(gatherer, Owner, { player: 0 });
      bindToFlag(sim, gatherer, 0, 0, radius);
      sim.world.add(makeLooseTrunk(sim, FAR_TILE, 0, 1), HarvestedBy, { by: gatherer });
      plannerSystem(sim.world, ctxOf(sim));
      return sim.world.has(gatherer, MoveGoal);
    };
    expect(fetchesOwnDrop(WIDE_RADIUS)).toBe(true);
    expect(fetchesOwnDrop(NARROW_RADIUS)).toBe(false); // out there his flag's walk reach might leave him lost
  });
});

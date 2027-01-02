import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  grantScriptUnlock,
  JobAssignment,
  setSettlerTribe,
  stampOwner,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { Simulation } from '../../../../src/index.js';
import { StoreSinks } from '../../../../src/systems/settlers/targets/stores/sinks.js';
import { testContent } from '../../../fixtures/content.js';
import {
  BREAD,
  buildingAt,
  CARPENTER,
  ctxOf,
  grassMap,
  HEADQUARTERS,
  KITCHEN,
  settlerAt,
  VIKING,
  WOOD,
} from '../../economy/production/producer-supply/support.js';
import {
  farmAt,
  HEADQUARTERS as LIVESTOCK_HEADQUARTERS,
  livestockSim,
  WOOL,
} from '../../livestock/support.js';

const ORDINARY = false;
const PLAYER = 0;
const FRANK = 2;

/** The fixture content with bread left out of the goods table of every tribe `refuses` names. */
function breadless(refuses: (tribe: number) => boolean): ContentSet {
  const base = testContent();
  const all = <T extends { readonly typeId: number }>(rows: readonly T[]) => rows.map((r) => r.typeId);
  const permissions = {
    job: all(base.jobs),
    house: all(base.buildings),
    good: all(base.goods).filter((id) => id !== BREAD),
  };
  return { ...base, tribes: base.tribes.map((t) => (refuses(t.typeId) ? { ...t, permissions } : t)) };
}

function sinksOf(sim: Simulation, goodType: number, excludeProducers = ORDINARY): Entity[] {
  return [...StoreSinks.of(sim.world, ctxOf(sim)).sinks(goodType, excludeProducers)].sort((a, b) => a - b);
}

describe('StoreSinks - the per-good delivery sink ledger kept across ticks', () => {
  it("takes no input for a product its nation's goods table leaves out", () => {
    const sim = new Simulation({ seed: 1, content: breadless(() => true), map: grassMap(16, 4) });
    const hq = buildingAt(sim, HEADQUARTERS, 1, 0);
    buildingAt(sim, KITCHEN, 4, 0); // wood in, bread out

    expect(sinksOf(sim, WOOD)).toEqual([hq]);
  });

  it('takes the inputs of a product the script allows after the ledger was read', () => {
    const sim = new Simulation({ seed: 1, content: breadless(() => true), map: grassMap(16, 4) });
    const kitchen = buildingAt(sim, KITCHEN, 4, 0);
    stampOwner(sim.world, kitchen, PLAYER);
    expect(sinksOf(sim, WOOD)).toEqual([]);

    grantScriptUnlock(sim.world, 'allowed', PLAYER, VIKING, 'good', BREAD);

    expect(sinksOf(sim, WOOD)).toEqual([kitchen]);
    expect(sim.world.verifyCaches()).toEqual([]);
  });

  it('follows the permissions of a house handed to another player', () => {
    const sim = new Simulation({ seed: 1, content: breadless(() => true), map: grassMap(16, 4) });
    const kitchen = buildingAt(sim, KITCHEN, 4, 0);
    grantScriptUnlock(sim.world, 'allowed', PLAYER, VIKING, 'good', BREAD);
    expect(sinksOf(sim, WOOD)).toEqual([]);

    stampOwner(sim.world, kitchen, PLAYER);

    expect(sinksOf(sim, WOOD)).toEqual([kitchen]);
    expect(sim.world.verifyCaches()).toEqual([]);
  });

  it('follows the nations of a house crew as its workers come, change nation and go', () => {
    const sim = new Simulation({
      seed: 1,
      content: breadless((tribe) => tribe === VIKING),
      map: grassMap(16, 4),
    });
    const { world } = sim;
    const kitchen = buildingAt(sim, KITCHEN, 4, 0);
    const takesWood = (): boolean => {
      const taken = sinksOf(sim, WOOD).includes(kitchen);
      expect(world.verifyCaches()).toEqual([]);
      return taken;
    };
    settlerAt(sim, 4, 1, CARPENTER, kitchen);
    expect(takesWood()).toBe(false);

    const baker = settlerAt(sim, 5, 1, CARPENTER, kitchen, FRANK);
    expect(takesWood()).toBe(true);

    setSettlerTribe(world, baker, VIKING);
    expect(takesWood()).toBe(false);
    setSettlerTribe(world, baker, FRANK);
    expect(takesWood()).toBe(true);

    world.remove(baker, JobAssignment);
    expect(takesWood()).toBe(false);
  });

  it("never takes back a ware a workplace makes outside its recipes, the animal farm's slaughter wool", () => {
    const sim = livestockSim();
    farmAt(sim, 20, 20, { owner: 0 });
    const hq = farmAt(sim, 4, 4, { owner: 0, buildingType: LIVESTOCK_HEADQUARTERS });

    expect(sinksOf(sim, WOOL)).toEqual([hq]);
  });
});

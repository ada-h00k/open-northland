import { describe, expect, it } from 'vitest';
import type { Entity } from '../../../../src/ecs/world.js';
import { Simulation } from '../../../../src/index.js';
import { StoreSinks } from '../../../../src/systems/settlers/targets/stores/sinks.js';
import { testContent } from '../../../fixtures/content.js';
import {
  BREAD,
  buildingAt,
  ctxOf,
  grassMap,
  HEADQUARTERS,
  KITCHEN,
  WOOD,
} from '../../economy/production/producer-supply/support.js';
import {
  farmAt,
  HEADQUARTERS as LIVESTOCK_HEADQUARTERS,
  livestockSim,
  WOOL,
} from '../../livestock/support.js';

const ORDINARY = false;

function sinksOf(sim: Simulation, goodType: number, excludeProducers = ORDINARY): Entity[] {
  return [...StoreSinks.of(sim.world, ctxOf(sim)).sinks(goodType, excludeProducers)].sort((a, b) => a - b);
}

describe('StoreSinks - the per-good delivery sink ledger kept across ticks', () => {
  it("takes no input for a product its nation's goods table leaves out", () => {
    const base = testContent();
    const all = <T extends { readonly typeId: number }>(rows: readonly T[]) => rows.map((r) => r.typeId);
    const breadless = {
      ...base,
      tribes: base.tribes.map((t) => ({
        ...t,
        permissions: {
          job: all(base.jobs),
          house: all(base.buildings),
          good: all(base.goods).filter((id) => id !== BREAD),
        },
      })),
    };
    const sim = new Simulation({ seed: 1, content: breadless, map: grassMap(16, 4) });
    const hq = buildingAt(sim, HEADQUARTERS, 1, 0);
    buildingAt(sim, KITCHEN, 4, 0); // wood in, bread out

    expect(sinksOf(sim, WOOD)).toEqual([hq]);
  });

  it("never takes back a ware a workplace makes outside its recipes, the animal farm's slaughter wool", () => {
    const sim = livestockSim();
    farmAt(sim, 20, 20, { owner: 0 });
    const hq = farmAt(sim, 4, 4, { owner: 0, buildingType: LIVESTOCK_HEADQUARTERS });

    expect(sinksOf(sim, WOOL)).toEqual([hq]);
  });
});

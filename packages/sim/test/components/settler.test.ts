import { type ContentSet, TribeType } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { addCurrentAtomic, CurrentAtomic } from '../../src/components/index.js';
import { type Entity, Simulation } from '../../src/index.js';
import { testContent } from '../fixtures/content.js';
import { settlerAt } from '../fixtures/settler.js';

const PLAIN = 201;
const QUICK = 202;
const COLLECTOR = 7;
const STONE = 3;
const WOOD = 2;
const QUICK_PCT = 125;
const HARVEST_ATOMIC = 25;
const STROKE_TICKS = 20;

function nationContent(): ContentSet {
  return {
    ...testContent(),
    tribes: [
      TribeType.parse({ typeId: PLAIN, id: 'plain', kind: 'civilization' }),
      TribeType.parse({
        typeId: QUICK,
        id: 'quick',
        kind: 'civilization',
        nation: { workPacePct: [{ jobType: COLLECTOR, pct: QUICK_PCT, goodTypes: [STONE] }] },
      }),
    ],
  };
}

describe('paceAtomic', () => {
  it("plays a work atomic at the pace the collector's nation gives the good it works on", () => {
    const sim = new Simulation({ seed: 1, content: nationContent() });
    const stroke = (tribe: number, goodType: number) => {
      const e: Entity = settlerAt(sim, { tribe, jobType: COLLECTOR });
      addCurrentAtomic(sim.world, e, {
        atomicId: HARVEST_ATOMIC,
        duration: STROKE_TICKS,
        effect: { kind: 'harvest', resource: e, goodType },
        targetEntity: null,
        targetTile: null,
      });
      const { duration, clipTicks } = sim.world.get(e, CurrentAtomic);
      return { duration, clipTicks };
    };
    expect(stroke(QUICK, STONE)).toEqual({ duration: 16, clipTicks: STROKE_TICKS });
    expect(stroke(QUICK, WOOD)).toEqual({ duration: STROKE_TICKS, clipTicks: undefined });
    expect(stroke(PLAIN, STONE)).toEqual({ duration: STROKE_TICKS, clipTicks: undefined });
  });
});

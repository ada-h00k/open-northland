import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { Building, Carrying, Resource, Stockpile, Equipment } from '../../../../../src/components/index.js';
import { ONE, Simulation } from '../../../../../src/index.js';
import {
  anchorOnlyFootprint,
  atomicSystem,
  stampResourceFootprintData,
} from '../../../../../src/systems/index.js';
import { standingHouse } from '../../../../fixtures/buildings.js';
import { testContent } from '../../../../fixtures/content.js';
import { nextTickCtxOf } from '../../../../fixtures/context.js';
import { PLANK, SAWMILL, startAtomic, WOOD } from './support.js';

/** The eat slot, its fixture clip's length, and the one `event 3 2 +4000` meal that clip pays out. */
const EAT_ATOMIC = 10;
const EAT_CLIP_TICKS = 5;
const MEAL = needBar(4000);
/** A pinch of the fixture spices: +15% of both bars, five pinches a unit. */
const SPICE = 31;
const PINCH = needBar(1500);
const PINCHES = 5;

describe('atomicSystem - effects', () => {
  it('harvest grants one unit onto the settler AND depletes the node by one', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const e = sim.world.create();
    const resource = sim.world.create();
    sim.world.add(resource, Resource, { goodType: WOOD, remaining: 5, harvestAtomic: 24 });
    stampResourceFootprintData(sim.world, resource, anchorOnlyFootprint());
    startAtomic(sim, e, { kind: 'harvest', resource, goodType: WOOD }, 1);
    atomicSystem(sim.world, nextTickCtxOf(sim));
    expect(sim.world.get(e, Carrying)).toEqual({ goodType: WOOD, amount: 1 });
    expect(sim.world.get(resource, Resource).remaining).toBe(4); // node lost exactly what was taken
  });

  it('refuses to pick up a different good while already loaded (goods conservation)', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const e = sim.world.create();
    sim.world.add(e, Carrying, { goodType: WOOD, amount: 2 });
    startAtomic(sim, e, { kind: 'pickup', goodType: PLANK, amount: 1, from: null }, 1);
    // Overwriting the load would destroy the carried wood - that's a planner bug, so it throws.
    expect(() => atomicSystem(sim.world, nextTickCtxOf(sim))).toThrow(/already carries good/);
  });

  it('pileup respects capacity - overflow stays on the settler', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const settler = sim.world.create();
    const store = sim.world.create();
    // Sawmill caps wood at 20; pre-fill to 18 so only 2 fit.
    sim.world.add(settler, Carrying, { goodType: WOOD, amount: 5 });
    sim.world.add(store, Building, { ...standingHouse(sim.content, SAWMILL, 1), built: ONE, level: 0 });
    sim.world.add(store, Stockpile, { amounts: new Map([[WOOD, 18]]) });
    startAtomic(sim, settler, { kind: 'pileup', store }, 1);
    atomicSystem(sim.world, nextTickCtxOf(sim));
    expect(sim.world.get(store, Stockpile).amounts.get(WOOD)).toBe(20); // capped
    expect(sim.world.get(settler, Carrying).amount).toBe(3); // 3 still carried, not dropped
  });

  it('eat with spices in the bag takes a pinch more off both bars and spends one pinch', () => {
    const base = testContent();
    const spice = {
      typeId: SPICE,
      id: 'spice',
      weight: 1,
      equip: { category: 'misc', wears: true, uses: PINCHES, mealBonusPct: { hunger: 15, fatigue: 15 } },
    } as const;
    const sim = new Simulation({
      seed: 1,
      content: parseContentSet({ ...base, goods: [...base.goods, spice] }),
    });
    const settler = sim.world.create();
    addPerson(sim.world, settler, {
      tribe: 1,
      jobType: null,
      hunger: ONE,
      fatigue: ONE,
      piety: fx.fromInt(0),
      enjoyment: fx.fromInt(0),
    });
    const fresh = { goodType: SPICE, degreeOfUse: fx.fromInt(0) };
    sim.world.add(settler, Equipment, {
      boots: null,
      tool: null,
      weapon: null,
      armor: null,
      misc: [fresh, null],
    });
    startAtomic(sim, settler, { kind: 'eat', goodType: WOOD, from: null }, EAT_CLIP_TICKS, EAT_ATOMIC);
    for (let i = 0; i < EAT_CLIP_TICKS; i++) atomicSystem(sim.world, nextTickCtxOf(sim));
    expect(needsOf(sim, settler).hunger).toBe(fx.sub(fx.sub(ONE, MEAL), PINCH));
    expect(needsOf(sim, settler).fatigue).toBe(fx.sub(ONE, PINCH));
    expect(sim.world.get(settler, Equipment).misc[0]?.degreeOfUse).toBe(fx.divCeil(ONE, fx.fromInt(PINCHES)));
  });
});

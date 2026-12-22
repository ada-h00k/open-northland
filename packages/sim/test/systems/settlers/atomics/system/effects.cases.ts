import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  addPerson,
  Building,
  Carrying,
  Equipment,
  Owner,
  playerHunger,
  Resource,
  Stockpile,
} from '../../../../../src/components/index.js';
import type { AtomicEffect } from '../../../../../src/core/atomic-effect.js';
import { type Fixed, fx, ONE, Simulation } from '../../../../../src/index.js';
import {
  anchorOnlyFootprint,
  atomicSystem,
  needBar,
  stampResourceFootprintData,
} from '../../../../../src/systems/index.js';
import { standingHouse } from '../../../../fixtures/buildings.js';
import { testContent } from '../../../../fixtures/content.js';
import { nextTickCtxOf } from '../../../../fixtures/context.js';
import { needsOf } from '../../../../fixtures/settler.js';
import { PLANK, SAWMILL, startAtomic, WOOD } from './support.js';

/** The eat slot, its fixture clip's length, and the one `event 3 2 +4000` meal that clip pays out. */
const EAT_ATOMIC = 10;
const EAT_CLIP_TICKS = 5;
const MEAL = needBar(4000);
/** A pinch of the fixture spices: +15% of both bars, five pinches a unit. */
const SPICE = 31;
const SPICED_PLAYER = 0;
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

  describe('spices in the bag', () => {
    /** A settler with one fresh unit of the fixture spices, its Energy at `hunger` deficit and its Stamina empty. */
    function spicedSettler(hunger: Fixed) {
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
        hunger,
        fatigue: ONE,
        piety: fx.fromInt(0),
        enjoyment: fx.fromInt(0),
      });
      sim.world.add(settler, Owner, { player: SPICED_PLAYER });
      const fresh = { goodType: SPICE, degreeOfUse: fx.fromInt(0) };
      sim.world.add(settler, Equipment, {
        boots: null,
        tool: null,
        weapon: null,
        armor: null,
        misc: [fresh, null],
      });
      return { sim, settler };
    }

    function eat({ sim, settler }: ReturnType<typeof spicedSettler>, effect: AtomicEffect): void {
      startAtomic(sim, settler, effect, EAT_CLIP_TICKS, EAT_ATOMIC);
      for (let i = 0; i < EAT_CLIP_TICKS; i++) atomicSystem(sim.world, nextTickCtxOf(sim));
    }

    it('a meal takes a pinch more off both bars and spends one pinch', () => {
      const spiced = spicedSettler(ONE);
      const { sim, settler } = spiced;
      eat(spiced, { kind: 'eat', goodType: WOOD, from: null });
      expect(needsOf(sim, settler).hunger).toBe(fx.sub(fx.sub(ONE, MEAL), PINCH));
      expect(needsOf(sim, settler).fatigue).toBe(fx.sub(ONE, PINCH));
      expect(sim.world.get(settler, Equipment).misc[0]?.degreeOfUse).toBe(
        fx.divCeil(ONE, fx.fromInt(PINCHES)),
      );
      // The statistics keep the meal and the pinch apart.
      const { meals, aids } = playerHunger(sim.world, SPICED_PLAYER);
      expect(meals).toBe(MEAL);
      expect(aids).toEqual(new Map([[SPICE, { uses: 1, energy: PINCH }]]));
    });

    it("a bush's fruit is seasoned like a meal", () => {
      const spiced = spicedSettler(ONE);
      const { sim, settler } = spiced;
      eat(spiced, { kind: 'forage' });
      expect(needsOf(sim, settler).hunger).toBe(fx.sub(fx.sub(ONE, MEAL), PINCH));
      expect(sim.world.get(settler, Equipment).misc[0]?.degreeOfUse).toBe(
        fx.divCeil(ONE, fx.fromInt(PINCHES)),
      );
    });

    it('keeps the pinch when the Energy bar could not hold it whole', () => {
      // 110% Energy: the meal banks to the 150% cap, so the pinch's Energy would spill.
      const spiced = spicedSettler(fx.sub(fx.fromInt(0), needBar(1000)));
      const { sim, settler } = spiced;
      eat(spiced, { kind: 'eat', goodType: WOOD, from: null });
      expect(needsOf(sim, settler).fatigue).toBe(ONE);
      expect(sim.world.get(settler, Equipment).misc[0]?.degreeOfUse).toBe(fx.fromInt(0));
    });
  });
});

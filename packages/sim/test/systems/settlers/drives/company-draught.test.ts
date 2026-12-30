import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  CurrentAtomic,
  Equipment,
  type EquipmentSlot,
  MISC_EQUIP_SLOTS,
  SettlerNeeds,
} from '../../../../src/components/index.js';
import { TICKS_PER_SECOND } from '../../../../src/core/loop.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { type Fixed, fx, ONE, Simulation } from '../../../../src/index.js';
import { atomicSystem, needsSystem, plannerSystem } from '../../../../src/systems/index.js';
import { COMPANY_DRINK_THRESHOLD } from '../../../../src/systems/lifecycle/needs/index.js';
import { nextBandTick } from '../../../../src/systems/lifecycle/needs/levels.js';
import { wakeHumanIdler } from '../../../../src/systems/settlers/planner/idle-replan.js';
import { testContent } from '../../../fixtures/content.js';
import { fixtureTick, nextTickCtxOf } from '../../../fixtures/context.js';
import {
  ctxOf,
  drainRise,
  grassMap,
  justAbove,
  NEED_DRIVE_THRESHOLD,
  needsSettlerAt,
} from '../../../fixtures/needs.js';
import { needsOf } from '../../../fixtures/settler.js';

// A company draught (beer) restores nothing: its sip, taken on the eat clip once the company bar has
// fallen to the drink level, holds the bar where it stands for the good's seconds.

const BEER = 172;
const BEER_SIPS = 2;
const HOLD_SECONDS = 20;
const HOLD_TICKS = HOLD_SECONDS * TICKS_PER_SECOND;
const SOLDIER = 31;
const DUE: Fixed = justAbove(COMPANY_DRINK_THRESHOLD);
const ONE_SIP: Fixed = fx.div(ONE, fx.fromInt(BEER_SIPS));

function withBeer() {
  const base = testContent();
  return parseContentSet({
    ...base,
    goods: [
      ...base.goods,
      {
        typeId: BEER,
        id: 'beer',
        weight: 1,
        equip: {
          category: 'misc',
          wears: true,
          uses: BEER_SIPS,
          stopsToDrink: true,
          companyHoldSeconds: HOLD_SECONDS,
        },
      },
    ],
  });
}

function drinkerAt(company: Fixed, jobType?: number): { sim: Simulation; settler: Entity } {
  const sim = new Simulation({ seed: 1, content: withBeer(), map: grassMap(4, 1) });
  const settler = needsSettlerAt(sim, 0, 0, { enjoyment: company }, jobType);
  const misc = new Array<EquipmentSlot | null>(MISC_EQUIP_SLOTS).fill(null);
  misc[0] = { goodType: BEER, degreeOfUse: fx.fromInt(0) };
  sim.world.add(settler, Equipment, { boots: null, tool: null, weapon: null, armor: null, misc });
  // The first pass gives the bars their drain class.
  needsSystem(sim.world, nextTickCtxOf(sim));
  return { sim, settler };
}

const drinks = (sim: Simulation, e: Entity): boolean =>
  sim.world.tryGet(e, CurrentAtomic)?.effect.kind === 'drink';

function finishClip(sim: Simulation, e: Entity): void {
  const ticks = sim.world.get(e, CurrentAtomic).duration;
  for (let i = 0; i < ticks; i++) atomicSystem(sim.world, nextTickCtxOf(sim));
}

function drain(sim: Simulation, ticks: number): void {
  for (let i = 0; i < ticks; i++) needsSystem(sim.world, nextTickCtxOf(sim));
}

describe('company draught', () => {
  it('is sipped at the drink level and holds the company bar for its seconds, then the bar falls on', () => {
    const { sim, settler } = drinkerAt(DUE);
    plannerSystem(sim.world, ctxOf(sim));
    expect(drinks(sim, settler)).toBe(true);
    finishClip(sim, settler);
    expect(sim.world.get(settler, Equipment).misc[0]).toEqual({ goodType: BEER, degreeOfUse: ONE_SIP });

    const held = needsOf(sim, settler).enjoyment;
    const heldFrom = fixtureTick(sim);
    // The wake list must name the tick the held bar next reaches a band, or the drive would sleep past it.
    expect(nextBandTick(sim.world.get(settler, SettlerNeeds), heldFrom + 1)).toBeGreaterThan(
      heldFrom + HOLD_TICKS,
    );

    drain(sim, HOLD_TICKS - 1);
    expect(needsOf(sim, settler).enjoyment).toBe(held);
    plannerSystem(sim.world, ctxOf(sim));
    expect(drinks(sim, settler)).toBe(false);

    const after = 10;
    drain(sim, 1 + after);
    expect(
      Math.abs(needsOf(sim, settler).enjoyment - held - drainRise(after, 'enjoyment')),
    ).toBeLessThanOrEqual(1);
    wakeHumanIdler(sim.world, settler); // as its next task's end would
    plannerSystem(sim.world, ctxOf(sim));
    expect(drinks(sim, settler)).toBe(true);
  });

  it('stays corked while the company bar is above the drink level', () => {
    const { sim, settler } = drinkerAt(fx.fromInt(0));
    plannerSystem(sim.world, ctxOf(sim));
    expect(drinks(sim, settler)).toBe(false);
  });

  it('is never drunk by a fighter, whose company bar does not fall', () => {
    const { sim, settler } = drinkerAt(justAbove(NEED_DRIVE_THRESHOLD), SOLDIER);
    plannerSystem(sim.world, ctxOf(sim));
    expect(drinks(sim, settler)).toBe(false);
  });
});

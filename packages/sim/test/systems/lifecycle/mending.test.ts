import type { EquipMend } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { addPerson, Equipment, Health, Mending, Owner, Position } from '../../../src/components/index.js';
import { TICKS_PER_SECOND } from '../../../src/core/loop.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, Simulation } from '../../../src/index.js';
import { poison } from '../../../src/systems/conflict/poison.js';
import { woundBearer } from '../../../src/systems/equipment/index.js';
import { REGENERATION_HITPOINTS_PER_TICK } from '../../../src/systems/index.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { grassCellMap } from '../../fixtures/terrain.js';

const VIKING = 1;
const WOODCUTTER = 1;
const PLAYER = 0;
const BALM = 998;
const POTION = 999;
const USES = 2;
const MEND: EquipMend = { healthMaxPct: 20, seconds: 5 };
const SIP_PCT = 30;
const POOL = 10_000;
const USE_HITPOINTS = (POOL * MEND.healthMaxPct) / 100;
const USE_TICKS = MEND.seconds * TICKS_PER_SECOND;
const UNUSED = fx.fromInt(0);

function balmContent() {
  const base = testContent();
  const sample = base.goods[0];
  if (sample === undefined) throw new Error('expected at least one good in testContent');
  const carried = { ...sample, weight: 0, atomics: {} };
  const balm = {
    ...carried,
    typeId: BALM,
    id: 'balm_heal',
    equip: { category: 'misc' as const, wears: true, uses: USES, mend: MEND },
  };
  const potion = {
    ...carried,
    typeId: POTION,
    id: 'potion_heal_big',
    equip: { category: 'misc' as const, wears: true, uses: USES, restorePct: { healthMax: SIP_PCT } },
  };
  return { ...base, goods: [...base.goods, balm, potion] };
}

function bearer(sim: Simulation, carried: readonly number[]): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(3), y: fx.fromInt(1) });
  const sated = fx.fromInt(0);
  addPerson(sim.world, e, {
    tribe: VIKING,
    jobType: WOODCUTTER,
    hunger: sated,
    fatigue: sated,
    piety: sated,
    enjoyment: sated,
  });
  sim.world.add(e, Owner, { player: PLAYER });
  sim.world.add(e, Health, { hitpoints: POOL, max: POOL });
  const slot = (i: number) => {
    const goodType = carried[i];
    return goodType === undefined ? null : { goodType, degreeOfUse: UNUSED };
  };
  sim.world.add(e, Equipment, {
    tool: null,
    weapon: null,
    armor: null,
    boots: null,
    misc: [slot(0), slot(1), null, null],
  });
  return e;
}

function usesLeft(sim: Simulation, e: Entity, slot: number): number {
  const held = sim.world.get(e, Equipment).misc[slot];
  return held == null ? 0 : USES - Math.round(fx.toFloat(held.degreeOfUse) * USES);
}

function newSim(): Simulation {
  const sim = new Simulation({ seed: 1, content: balmContent(), map: grassCellMap(12, 4) });
  // Wounds land a tick after a beat, as most do.
  sim.step();
  return sim;
}

describe('healing balm', () => {
  it('gives one use back evenly over its seconds to a bearer wounded under the start level', () => {
    const sim = newSim();
    const e = bearer(sim, [BALM]);

    woundBearer(sim.world, ctxOf(sim), e, POOL * 0.1);
    expect(sim.world.has(e, Mending)).toBe(false);
    woundBearer(sim.world, ctxOf(sim), e, POOL * 0.2);
    expect(sim.world.get(e, Mending)).toEqual({ pending: USE_HITPOINTS, secondsLeft: MEND.seconds });
    expect(usesLeft(sim, e, 0)).toBe(1);

    const wounded = sim.world.get(e, Health).hitpoints;
    for (let i = 0; i < TICKS_PER_SECOND; i++) sim.step();
    // A body heals by itself meanwhile.
    const healed = (ticks: number) => ticks * REGENERATION_HITPOINTS_PER_TICK;
    expect(sim.world.get(e, Health).hitpoints).toBe(
      wounded + USE_HITPOINTS / MEND.seconds + healed(TICKS_PER_SECOND),
    );
    for (let i = TICKS_PER_SECOND; i < USE_TICKS; i++) sim.step();
    expect(sim.world.get(e, Health).hitpoints).toBe(wounded + USE_HITPOINTS + healed(USE_TICKS));
    // Back over the start level, so the second use stays in the bag.
    expect(sim.world.has(e, Mending)).toBe(false);
    expect(usesLeft(sim, e, 0)).toBe(1);
  });

  it('starts the next use when one runs out in a bearer still under the start level', () => {
    const sim = newSim();
    const e = bearer(sim, [BALM]);

    woundBearer(sim.world, ctxOf(sim), e, POOL * 0.9);
    for (let i = 0; i < USE_TICKS; i++) sim.step();

    expect(sim.world.get(e, Mending)).toEqual({ pending: USE_HITPOINTS, secondsLeft: MEND.seconds });
    expect(usesLeft(sim, e, 0)).toBe(0);
  });

  it('leaves the healing potion of a balm bearer until a wound takes him under a quarter', () => {
    const sim = newSim();
    const e = bearer(sim, [BALM, POTION]);

    woundBearer(sim.world, ctxOf(sim), e, POOL * 0.6);
    expect(sim.world.has(e, Mending)).toBe(true);
    expect(usesLeft(sim, e, 1)).toBe(USES);

    woundBearer(sim.world, ctxOf(sim), e, POOL * 0.2);
    expect(usesLeft(sim, e, 1)).toBe(USES - 1);
    expect(sim.world.get(e, Health).hitpoints).toBe(POOL * 0.2 + (POOL * SIP_PCT) / 100);
  });

  it('gives a poisoned bearer the share of a sip and of a balm his poison leaves', () => {
    const sim = newSim();
    const mended = bearer(sim, [BALM]);
    const sipping = bearer(sim, [POTION]);
    // Too little to wound them, and over long after the second it is read in.
    const dose = { seconds: MEND.seconds, healingPct: 50 };
    for (const e of [mended, sipping]) poison(sim.world, e, 1, dose, null, null);

    woundBearer(sim.world, ctxOf(sim), sipping, POOL * 0.6);
    expect(usesLeft(sim, sipping, 0)).toBe(USES - 1);
    expect(sim.world.get(sipping, Health).hitpoints).toBe(POOL * 0.4 + (POOL * SIP_PCT) / 100 / 2);

    woundBearer(sim.world, ctxOf(sim), mended, POOL * 0.6);
    const wounded = sim.world.get(mended, Health).hitpoints;
    for (let i = 0; i < TICKS_PER_SECOND; i++) sim.step();
    const share = USE_HITPOINTS / MEND.seconds;
    const healed = TICKS_PER_SECOND * REGENERATION_HITPOINTS_PER_TICK;
    expect(sim.world.get(mended, Health).hitpoints).toBe(wounded + share / 2 + healed - 1);
  });

  it('does not open a balm for a killing blow', () => {
    const sim = newSim();
    const e = bearer(sim, [BALM]);

    woundBearer(sim.world, ctxOf(sim), e, POOL);

    expect(sim.world.get(e, Health).hitpoints).toBe(0);
    expect(sim.world.has(e, Mending)).toBe(false);
    expect(usesLeft(sim, e, 0)).toBe(USES);
  });
});

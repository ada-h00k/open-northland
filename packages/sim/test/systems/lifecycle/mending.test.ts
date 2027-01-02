import { describe, expect, it } from 'vitest';
import { addPerson, Equipment, Health, Mending, Owner, Position } from '../../../src/components/index.js';
import { TICKS_PER_SECOND } from '../../../src/core/loop.js';
import type { Entity } from '../../../src/ecs/world.js';
import {
  exportSaveGame,
  fx,
  parseSaveGame,
  restoreSimulation,
  Simulation,
  serializeSaveGame,
} from '../../../src/index.js';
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
const POTION_MEND = { kind: 'potion', healthMaxPct: 24, seconds: 5, belowPct: 50 } as const;
const BALM_MEND = { kind: 'balm', hitpointsPerSecond: 50, seconds: 10, belowPct: 80 } as const;
const POOL = 10_000;
/** 24 percent of the pool, and the twelfth of a fifth of that each tick. */
const SIP = 2400;
const SIP_PER_TICK = 40;
const SIP_PER_SECOND = 480;
const SIP_TICKS = POTION_MEND.seconds * TICKS_PER_SECOND;
const UNUSED = fx.fromInt(0);

function healingContent() {
  const base = testContent();
  const sample = base.goods[0];
  if (sample === undefined) throw new Error('expected at least one good in testContent');
  const carried = { ...sample, weight: 0, atomics: {} };
  const balm = {
    ...carried,
    typeId: BALM,
    id: 'balm_heal',
    equip: { category: 'misc' as const, wears: true, uses: USES, mend: BALM_MEND },
  };
  const potion = {
    ...carried,
    typeId: POTION,
    id: 'potion_heal_big',
    equip: { category: 'misc' as const, wears: true, uses: USES, mend: POTION_MEND },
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
  return new Simulation({ seed: 1, content: healingContent(), map: grassCellMap(12, 4) });
}

const hitpoints = (sim: Simulation, e: Entity): number => sim.world.get(e, Health).hitpoints;
const wound = (sim: Simulation, e: Entity, share: number): boolean =>
  woundBearer(sim.world, ctxOf(sim), e, POOL * share);
/** What a body heals by itself meanwhile. */
const ownHealing = (ticks: number): number => ticks * REGENERATION_HITPOINTS_PER_TICK;

function stepTicks(sim: Simulation, ticks: number): void {
  for (let i = 0; i < ticks; i++) sim.step();
}

describe('healing goods', () => {
  it('give a sip back evenly, tick by tick, to a bearer wounded under the start level', () => {
    const sim = newSim();
    const e = bearer(sim, [POTION]);

    wound(sim, e, 0.5);
    expect(sim.world.has(e, Mending)).toBe(false);
    wound(sim, e, 0.1);
    expect(hitpoints(sim, e)).toBe(POOL * 0.4);
    expect(usesLeft(sim, e, 0)).toBe(1);

    stepTicks(sim, 1);
    expect(hitpoints(sim, e)).toBe(POOL * 0.4 + SIP_PER_TICK + ownHealing(1));
    stepTicks(sim, SIP_TICKS - 1);
    expect(hitpoints(sim, e)).toBe(POOL * 0.4 + SIP + ownHealing(SIP_TICKS));
    // Back over the start level, so the second sip stays in the bottle.
    expect(sim.world.has(e, Mending)).toBe(false);
    expect(usesLeft(sim, e, 0)).toBe(1);
  });

  it('start the next sip only when the last one has run out in a bearer still under the level', () => {
    const sim = newSim();
    const e = bearer(sim, [POTION]);

    wound(sim, e, 0.7);
    wound(sim, e, 0.2);
    expect(usesLeft(sim, e, 0)).toBe(1);

    stepTicks(sim, SIP_TICKS);
    expect(sim.world.get(e, Mending).potion).toEqual({
      hitpoints: SIP,
      startedAt: sim.tick,
      until: sim.tick + SIP_TICKS,
    });
    expect(usesLeft(sim, e, 0)).toBe(0);
  });

  it('let a potion and a balm heal side by side, the balm by the same hitpoints in any pool', () => {
    const sim = newSim();
    const e = bearer(sim, [BALM, POTION]);

    wound(sim, e, 0.3);
    expect(sim.world.get(e, Mending)).toMatchObject({
      potion: null,
      balm: { hitpoints: BALM_MEND.hitpointsPerSecond * BALM_MEND.seconds },
    });
    wound(sim, e, 0.3);
    expect([usesLeft(sim, e, 0), usesLeft(sim, e, 1)]).toEqual([1, 1]);

    stepTicks(sim, TICKS_PER_SECOND);
    expect(hitpoints(sim, e)).toBe(
      POOL * 0.4 + SIP_PER_SECOND + BALM_MEND.hitpointsPerSecond + ownHealing(TICKS_PER_SECOND),
    );
  });

  it('give a poisoned bearer the share his poison leaves', () => {
    const sim = newSim();
    const e = bearer(sim, [POTION]);
    // Too little to wound him but for its one hitpoint, and over long after the second it is read in.
    poison(sim.world, e, 1, { seconds: POTION_MEND.seconds, healingPct: 50 }, null, null);

    wound(sim, e, 0.6);
    stepTicks(sim, TICKS_PER_SECOND);
    expect(hitpoints(sim, e)).toBe(POOL * 0.4 + SIP_PER_SECOND / 2 + ownHealing(TICKS_PER_SECOND) - 1);
  });

  it('do not save from a killing blow, which leaves the bottle as full as it was', () => {
    const sim = newSim();
    const e = bearer(sim, [POTION, BALM]);

    wound(sim, e, 1);

    expect(hitpoints(sim, e)).toBe(0);
    expect(sim.world.has(e, Mending)).toBe(false);
    expect([usesLeft(sim, e, 0), usesLeft(sim, e, 1)]).toEqual([USES, USES]);
  });

  it('go on after a loaded save as if it had not been interrupted', () => {
    const sim = newSim();
    const e = bearer(sim, [POTION, BALM]);
    wound(sim, e, 0.6);
    stepTicks(sim, TICKS_PER_SECOND / 2);

    const save = parseSaveGame(JSON.parse(serializeSaveGame(exportSaveGame(sim))));
    const loaded = restoreSimulation(save, { content: healingContent(), map: grassCellMap(12, 4) });
    expect(loaded.world.get(e, Mending)).toEqual(sim.world.get(e, Mending));
    stepTicks(sim, SIP_TICKS);
    stepTicks(loaded, SIP_TICKS);

    expect(hitpoints(loaded, e)).toBeGreaterThan(POOL * 0.4 + SIP);
    expect(loaded.hashState()).toBe(sim.hashState());
  });
});

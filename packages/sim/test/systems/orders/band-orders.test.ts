import { describe, expect, it } from 'vitest';
import {
  addCurrentAtomic,
  CurrentAtomic,
  DeferredOrder,
  Equipment,
  ensureEquipment,
  OrderQueue,
  PlayerOrder,
  SettlerNeeds,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, playerCommand, type Simulation } from '../../../src/index.js';
import { blockOf, field, nodeOf, orderShift, P0, soldierAt } from '../movement/march/support.js';

/** A group's order names its band, and each man keeps it whatever holds his walk up. */

const MEN = 6;
const SHIFT = 90;
const EAT_ATOMIC = 10; // `viking_eat`, which no order cuts short
const EAT_TICKS = 5;
const MEAD = 13;

const bandsOf = (sim: Simulation, men: readonly Entity[]) =>
  men.map((e) => sim.world.tryGet(e, PlayerOrder)?.march?.band);

function squad(): { sim: Simulation; men: Entity[] } {
  const sim = field(140, 40);
  const men = blockOf(sim, MEN, 3, 10, 16);
  sim.step();
  return { sim, men };
}

/** Whether `men` all walk in one band. */
function together(sim: Simulation, men: readonly Entity[]): boolean {
  const [first, ...rest] = bandsOf(sim, men);
  return first !== undefined && rest.every((band) => band === first);
}

describe('the band of a group order', () => {
  it('is kept by a man who first has to finish what he does', () => {
    const { sim, men } = squad();
    const busy = men[0] as Entity;
    addCurrentAtomic(sim.world, busy, {
      atomicId: EAT_ATOMIC,
      duration: EAT_TICKS,
      effect: { kind: 'idle' },
      targetEntity: null,
      targetTile: null,
    });
    orderShift(sim, men, SHIFT);
    sim.step();
    expect(sim.world.has(busy, DeferredOrder)).toBe(true);
    sim.run(EAT_TICKS + 1);
    expect(sim.world.has(busy, DeferredOrder)).toBe(false);
    expect(together(sim, men)).toBe(true);
  });

  it('is kept by a man who stopped on the way to drink', () => {
    const { sim, men } = squad();
    sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: true });
    sim.step();
    const thirsty = men[0] as Entity;
    sim.world.mut(thirsty, SettlerNeeds).hunger = fx.div(fx.fromInt(6), fx.fromInt(10));
    ensureEquipment(sim.world, thirsty);
    sim.world.mut(thirsty, Equipment).misc = [
      { goodType: MEAD, degreeOfUse: fx.fromInt(0) },
      null,
      null,
      null,
    ];
    orderShift(sim, men, SHIFT);
    let drank = false;
    for (let tick = 0; tick < 200; tick++) {
      sim.step();
      drank ||= sim.world.tryGet(thirsty, CurrentAtomic)?.effect.kind === 'drink';
      if (drank && sim.world.has(thirsty, PlayerOrder)) break;
    }
    expect(drank).toBe(true);
    expect(together(sim, men)).toBe(true);
  });

  it('waits with the order in the queue', () => {
    const { sim, men } = squad();
    orderShift(sim, men, 4);
    const members = men.map((entity) => ({ entity, x: nodeOf(sim, entity).hx + SHIFT, y: 30 }));
    sim.enqueue(playerCommand(P0, { kind: 'moveUnitGroup', members, queued: true }));
    sim.step();
    const first = bandsOf(sim, men);
    for (let tick = 0; tick < 200 && men.some((e) => sim.world.has(e, OrderQueue)); tick++) sim.step();
    sim.step();
    expect(together(sim, men)).toBe(true);
    expect(bandsOf(sim, men)[0]).not.toBe(first[0]);
  });

  it('is the one of the last order, also for a man already walking where it sends him', () => {
    const { sim, men } = squad();
    const members = orderShift(sim, men, SHIFT);
    sim.run(40);
    const late = soldierAt(sim, 40, 24);
    sim.enqueue(
      playerCommand(P0, { kind: 'moveUnitGroup', members: [...members, { entity: late, x: 102, y: 24 }] }),
    );
    const before = bandsOf(sim, men)[0];
    sim.step();
    expect(together(sim, [...men, late])).toBe(true);
    expect(bandsOf(sim, men)[0]).not.toBe(before);
  });
});

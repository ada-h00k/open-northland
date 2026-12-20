import { commanderSlotOf, Health, Vehicle } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { resizeUnitHealth } from '../lifecycle/unit-health.js';
import { tribePassengerSlots, tribeVehicleHitpoints } from '../readviews/vehicles.js';
import { reseat } from './draught.js';

/**
 * Move vehicle `e` to `tribe`'s people with the seats and the hit-point pool that people builds its type
 * with; the pool keeps its health fraction. A vehicle with a rider in a slot past the people's seats
 * keeps its seats, so nobody is put off it (our rule). Speed and deck bowmen read the tribe as they act.
 */
export function retribeVehicle(world: World, ctx: SystemContext, e: Entity, tribe: number): void {
  const state = world.get(e, Vehicle);
  const was = state.tribe;
  const live = world.mut(e, Vehicle);
  live.tribe = tribe;
  const type = contentIndex(ctx.content).vehicles.get(state.vehicleType);
  if (type === undefined) return;
  const from = tribeVehicleHitpoints(type, was);
  const to = tribeVehicleHitpoints(type, tribe);
  const health = world.tryGet(e, Health);
  if (health !== undefined && from > 0 && from !== to) {
    resizeUnitHealth(world, e, health.max, Math.max(1, Math.trunc((health.max * to) / from)));
  }
  const capacity = commanderSlotOf(tribePassengerSlots(type, tribe)) + 1;
  const seats = live.passengers;
  const commander = seats.length - 1;
  const ordinary = commanderSlotOf(capacity - 1);
  const fits = seats.every((seat, slot) => seat === null || slot === commander || slot < ordinary);
  if (capacity !== seats.length && fits) live.passengers = reseat(seats, capacity, true);
}

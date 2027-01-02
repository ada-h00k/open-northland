import { Owner, Vehicle } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { BlockOverlay } from '../../nav/block-overlay.js';
import { type HalfCellNode, hexagonRing } from '../../nav/halfcell.js';
import type { TerrainGraph } from '../../nav/terrain/index.js';
import type { SystemContext } from '../context.js';
import { dynamicBlockOverlay, vehicleAnchor } from '../footprint/index.js';
import { isShipVehicle } from '../readviews/vehicles.js';
import { commanderAboard, dropHeldGoal } from './held-orders.js';

/**
 * A ship arriving on its dock drive lies moored where it stopped, its door on the stored mooring point
 * (the original sets the flag when the dock clip ends; approximation: the clip has no
 * graphics record here, so the ship moors on the arrival tick).
 */
export function moorVehicle(world: World, ctx: SystemContext, vehicle: Entity): void {
  world.mut(vehicle, Vehicle).task = 'none';
  moorAtMooring(world, ctx, vehicle);
}

/** Lay the ship moored, its door on the stored mooring point, and tell its owner. */
function moorAtMooring(world: World, ctx: SystemContext, vehicle: Entity): void {
  const live = world.mut(vehicle, Vehicle);
  if (live.mooring === null) return;
  live.moored = true;
  ctx.events.emit({
    kind: 'vehicleDocked',
    entity: vehicle,
    player: world.tryGet(vehicle, Owner)?.player ?? null,
    at: { hx: live.mooring.hx, hy: live.mooring.hy },
  });
}

/**
 * A ship ending a drive that was no dock moors by itself when its commander is not aboard and open
 * land lies on the ring at its door distance, the first such node in ring order becoming its mooring
 * point; with the commander aboard it stays at sea (original behavior, unconfirmed against the running
 * original).
 */
export function moorByShore(world: World, ctx: SystemContext, terrain: TerrainGraph, vehicle: Entity): void {
  const state = world.get(vehicle, Vehicle);
  if (state.moored || commanderAboard(state)) return;
  const type = contentIndex(ctx.content).vehicles.get(state.vehicleType);
  const vector = type?.passengerVector;
  const anchor = vehicleAnchor(world, vehicle);
  if (type === undefined || vector === undefined || anchor === null || !isShipVehicle(type)) return;
  const blocked = dynamicBlockOverlay(world, ctx, terrain);
  for (const { point } of hexagonRing(anchor, vector.distance)) {
    if (!isOpenLand(terrain, blocked, point)) continue;
    world.mut(vehicle, Vehicle).mooring = { hx: point.hx, hy: point.hy };
    moorAtMooring(world, ctx, vehicle);
    return;
  }
}

/** Whether a rider can stand on `point`: walkable land no building, resource or landscape body covers. */
export function isOpenLand(terrain: TerrainGraph, blocked: BlockOverlay, point: HalfCellNode): boolean {
  if (!terrain.inBounds(point.hx, point.hy)) return false;
  const node = terrain.nodeAt(point.hx, point.hy);
  return terrain.isWalkable(node) && !blocked.has(node);
}

/** A dock drive that lost its way forgets the shore it aimed at, the way the original's task 1 falls
 *  back to idle behind its `vehicleNoPath` note. */
export function abandonDock(world: World, vehicle: Entity): void {
  const state = world.get(vehicle, Vehicle);
  if (state.task !== 'docks') return;
  const live = world.mut(vehicle, Vehicle);
  live.task = 'none';
  dropHeldGoal(world, vehicle);
  if (!live.moored) live.mooring = null;
}

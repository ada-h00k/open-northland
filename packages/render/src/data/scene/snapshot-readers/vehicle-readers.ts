import {
  entityById,
  ONE,
  positionOfNode,
  components as simComponents,
  systems,
  type WorldSnapshot,
} from '@open-northland/sim';
import { clamp01, lerp } from '../../math.js';
import { rowStagger } from '../../projection/iso.js';
import { readNumField } from '../../snapshot/index.js';
import { gfxDirToFacing } from '../../sprites/settler.js';
import type { MutableDrawItem, StaticDrawFields, VehicleDrawTask } from '../draw-item.js';
import { roundedTrack, type TrackNode } from '../ship-track.js';
import { type PlayedJobOf, readOwnerPlayer, readPlayedJob, readSettlerTribe } from './unit-readers.js';

const { NODE_PROGRESS_FULL, facingOfHeading } = simComponents;

/** The `Vehicle.task` names, transcribed so the reader narrows an unknown string to a task or drops it. */
const VEHICLE_TASKS: ReadonlySet<string> = new Set<VehicleDrawTask>([
  'none',
  'docks',
  'attacks',
  'waitsForHuman',
  'waitsForAnimal',
  'interrupted',
  'boardsShip',
]);

function readVehicleTask(components: Readonly<Record<string, unknown>>): VehicleDrawTask | undefined {
  const v = components.Vehicle as { task?: unknown } | undefined;
  const task = v?.task;
  return typeof task === 'string' && VEHICLE_TASKS.has(task) ? (task as VehicleDrawTask) : undefined;
}

function readAttackClipStart(components: Readonly<Record<string, unknown>>): number | undefined {
  const clipStart = (components.Vehicle as { attackClipStart?: unknown } | undefined)?.attackClipStart;
  return typeof clipStart === 'number' ? clipStart : undefined;
}

/**
 * The fields a vehicle keeps through the fog: its type and tribe (the binding key), its owner's colour,
 * its heading and its damage. The walk heading nearest its compass point is numbered like the source's
 * `<dir>` ring with N and S after the six map-point directions, so the same remap the frame lists use turns
 * it into a render facing.
 */
export function readVehicleStaticFields(
  target: StaticDrawFields,
  components: Readonly<Record<string, unknown>>,
): void {
  const typeId = readNumField(components, 'Vehicle', 'vehicleType');
  if (typeId !== undefined) target.typeId = typeId;
  const tribe = readNumField(components, 'Vehicle', 'tribe');
  if (tribe !== undefined) target.tribe = tribe;
  const heading = readNumField(components, 'Vehicle', 'heading');
  if (heading !== undefined) {
    target.heading = heading;
    target.facing = gfxDirToFacing(facingOfHeading(heading));
  }
  const player = readOwnerPlayer(components);
  if (player !== undefined) target.player = player;
  const hpFrac = readHullFraction(components);
  if (hpFrac !== undefined) target.hpFrac = hpFrac;
}

/** The compass point of the vehicle `rider` is aboard, a ship's deck bowman or a catapult's commander, or
 *  null for one on the ground. A rider aboard stands nowhere on the map. */
export function riddenVehicleHeading(snapshot: WorldSnapshot, rider: number): number | null {
  const components = entityById(snapshot, rider)?.components;
  if (components === undefined || 'Position' in components) return null;
  const vehicle = readNumField(components, 'Rider', 'vehicle');
  const ridden = vehicle === undefined ? undefined : entityById(snapshot, vehicle)?.components;
  return (ridden === undefined ? undefined : readNumField(ridden, 'Vehicle', 'heading')) ?? null;
}

/** The render facing of the vehicle `rider` is aboard, as {@link riddenVehicleHeading} finds it. */
export function riddenVehicleFacing(snapshot: WorldSnapshot, rider: number): number | null {
  const heading = riddenVehicleHeading(snapshot, rider);
  return heading === null ? null : gfxDirToFacing(facingOfHeading(heading));
}

/** The remaining share of a hurt vehicle's health pool; undefined while it is whole. */
function readHullFraction(components: Readonly<Record<string, unknown>>): number | undefined {
  const h = components.Health as { hitpoints?: unknown; max?: unknown } | undefined;
  if (typeof h?.hitpoints !== 'number' || typeof h.max !== 'number') return undefined;
  if (!(h.max > 0) || !(h.hitpoints < h.max)) return undefined;
  return clamp01(h.hitpoints / h.max);
}

/** One `VehicleStock.lines` entry as the snapshot clones it: `[goodType, { current, ... }]`. */
function isStockLine(pair: unknown): pair is readonly [number, { current?: unknown }] {
  return (
    Array.isArray(pair) && typeof pair[0] === 'number' && typeof pair[1] === 'object' && pair[1] !== null
  );
}

function readMoored(components: Readonly<Record<string, unknown>>): boolean {
  const v = components.Vehicle as { moored?: unknown } | undefined;
  return v?.moored === true;
}

/** Stamp how a ship under way moves, off its helm; nothing for any other vehicle. */
function readHelm(item: MutableDrawItem, components: Readonly<Record<string, unknown>>): void {
  const drive = components.VehicleDrive as { helm?: { way?: unknown; swing?: unknown } | null } | undefined;
  const helm = drive?.helm;
  if (typeof helm?.way !== 'number' || typeof helm.swing !== 'number') return;
  item.way = helm.way / systems.SHIP_FULL_WAY;
  item.swing = helm.swing / systems.SHIP_SWING_MAX;
}

/**
 * The live vehicle fields on top of the static ones: its task, whether it lies moored, and its load. The
 * load is drawn as one good, the one with the most units aboard; the readable data binds a loaded gait
 * only for the ships, so a cart looks the same empty and full (approximation: whether the original engine
 * draws a cart's load another way is unverified).
 */
export function readVehicleFields(
  item: MutableDrawItem,
  components: Readonly<Record<string, unknown>>,
): void {
  readVehicleStaticFields(item, components);
  const task = readVehicleTask(components);
  if (task !== undefined) item.task = task;
  const clipStart = readAttackClipStart(components);
  if (clipStart !== undefined) item.attackClipStart = clipStart;
  if (readMoored(components)) item.moored = true;
  readHelm(item, components);
  const stock = components.VehicleStock as { lines?: unknown } | undefined;
  if (stock === undefined || !Array.isArray(stock.lines)) return;
  let best: number | undefined;
  let most = 0;
  for (const line of stock.lines) {
    if (!isStockLine(line)) continue;
    const current = line[1].current;
    if (typeof current !== 'number' || current <= most) continue;
    most = current;
    best = line[0];
  }
  if (best === undefined) return;
  item.carrying = true;
  item.carryGood = best;
}

/** Whether the vehicle is driving: it carries a `VehicleDrive`, between legs as well as on one. */
export function readVehicleDriving(components: Readonly<Record<string, unknown>>): boolean {
  return 'VehicleDrive' in components;
}

/**
 * The tile a driving vehicle draws at. The sim moves the anchor onto a leg's node as the leg starts and
 * counts `progress` toward `NODE_PROGRESS_FULL` on it, so the drawn tile slides from `from`, the node
 * the leg left, to the anchor by that fraction; between legs and while standing it is the anchor. Lerped
 * in world space (column plus the row's stagger), not in tile space: a diagonal leg out of an odd
 * half-row crosses the integer row where the stagger kinks, and a tile-space lerp would swing the hull
 * a quarter column sideways there, the swerve a walking settler avoids with its seam waypoint. A ship
 * draws on the curve its track is rounded to ({@link roundedTrack}).
 */
export function vehicleDrawTile(
  components: Readonly<Record<string, unknown>>,
  pos: { readonly x: number; readonly y: number },
): { x: number; y: number } {
  const tileX = pos.x / ONE;
  const tileY = pos.y / ONE;
  const drive = components.VehicleDrive as
    | { from?: unknown; progress?: unknown; step?: unknown; helm?: unknown }
    | undefined;
  const from = drive?.from as { hx?: unknown; hy?: unknown } | null | undefined;
  const progress = typeof drive?.progress === 'number' ? drive.progress : 0;
  const t = clamp01(progress / NODE_PROGRESS_FULL);
  const track = (components.VehicleRoute as { nodes?: readonly TrackNode[] } | undefined)?.nodes;
  if (drive?.helm != null && track !== undefined && typeof drive.step === 'number') {
    // Between legs `progress` is what the ship sailed past the anchor's node.
    const left = from === null || from === undefined ? drive.step - 1 : drive.step - LEG_BEHIND_STEP;
    return roundedTrack(track, left + t);
  }
  if (from === null || from === undefined) return { x: tileX, y: tileY }; // between legs, or standing
  if (typeof from.hx !== 'number' || typeof from.hy !== 'number') return { x: tileX, y: tileY };
  const left = positionOfNode(from.hx, from.hy);
  const leftY = left.y / ONE;
  const row = lerp(leftY, tileY, t);
  const worldX = lerp(worldColumn(left.x / ONE, leftY), worldColumn(tileX, tileY), t);
  return { x: worldX - rowStagger(row) / 2, y: row };
}

/** A drive's `step` names the node after the one its leg enters: the leg leaves the node two before it. */
const LEG_BEHIND_STEP = 2;

/** A tile position's world column: its column plus the half-column stagger of its row. */
function worldColumn(tileX: number, tileY: number): number {
  return tileX + rowStagger(tileY) / 2;
}

/**
 * The commander riding inside the vehicle (the last seat, `inside`), read off his own `Settler` as the job
 * he is played as through `playedJobOf`; nothing while its rider walks outside. A free seat makes the
 * vehicle driverless, unless a carrier or trader holds it (`Vehicle.hauler`).
 */
export function readVehicleDriver(
  item: MutableDrawItem,
  components: Readonly<Record<string, unknown>>,
  snapshot: WorldSnapshot,
  playedJobOf: PlayedJobOf | undefined,
): void {
  const v = components.Vehicle as { passengers?: unknown; hauler?: unknown } | undefined;
  if (v === undefined || !Array.isArray(v.passengers)) return;
  const seat = v.passengers[v.passengers.length - 1] as { entity?: unknown; inside?: unknown } | null;
  if (seat === null && typeof v.hauler !== 'number') item.driverless = true;
  if (seat === null || seat === undefined || seat.inside !== true || typeof seat.entity !== 'number') return;
  const rider = entityById(snapshot, seat.entity);
  const jobType = rider === undefined ? undefined : readPlayedJob(rider.components, playedJobOf);
  if (rider === undefined || jobType === undefined) return;
  const tribe = readSettlerTribe(rider.components);
  item.driver = {
    ref: rider.id,
    jobType,
    ...(tribe !== undefined ? { tribe } : {}),
    ...('Female' in rider.components ? { female: true } : {}),
  };
}

/**
 * A posted carrier or a trader pulling the hauling cart it has taken (`HaulingCart.taken`) draws as that
 * cart's driving figure: the item takes the cart's type and itself as the driver, which `cartDriveLook`
 * reads the way it reads a cart's commander. Nothing while the puller still walks to the cart.
 */
export function readHaulingCartDriver(
  item: MutableDrawItem,
  components: Readonly<Record<string, unknown>>,
  snapshot: WorldSnapshot,
  playedJobOf: PlayedJobOf | undefined,
): void {
  const held = components.HaulingCart as { vehicle?: unknown; taken?: unknown } | undefined;
  if (held === undefined || held.taken !== true || typeof held.vehicle !== 'number') return;
  const cart = entityById(snapshot, held.vehicle);
  const typeId = cart === undefined ? undefined : readNumField(cart.components, 'Vehicle', 'vehicleType');
  const jobType = readPlayedJob(components, playedJobOf);
  if (typeId === undefined || jobType === undefined) return;
  const tribe = readSettlerTribe(components);
  item.typeId = typeId;
  item.driver = {
    ref: item.ref,
    jobType,
    ...(tribe !== undefined ? { tribe } : {}),
    ...('Female' in components ? { female: true } : {}),
  };
}

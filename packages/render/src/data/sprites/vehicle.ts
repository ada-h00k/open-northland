import { components, systems } from '@open-northland/sim';
import type { DrawItem } from '../scene/draw-item.js';
import type { BuildingDraw } from './layered-bindings.js';
import { clipLength, DEFAULT_FACING, frameOf } from './settler.js';
import type { FrameListAnim, SpriteFrameRef } from './settler-bindings.js';
import type { VehicleBinding, VehicleLook } from './vehicle-bindings.js';

const { facingOfHeading, headingOfFacing } = components;

/** Ticks per catapult shot when the content names no attack clip length: the original's 48-tick attack
 *  clip (docs/formats/VEHICLES.md "Catapult"). */
export const VEHICLE_ATTACK_TICKS = 48;

/** Where in its `period`-tick attack cycle a vehicle is at `tick`: counted from the sim's clip start when
 *  the snapshot carries one, else from the global cadence for a vehicle merely posed as attacking. */
function attackPhase(tick: number, clipStart: number | undefined, period: number): number {
  const elapsed = clipStart === undefined ? tick : tick - clipStart;
  return ((elapsed % period) + period) % period;
}

/** The tick of the attack clip the stone flies from: `viking_catapult_attack`, which every nation's
 *  catapult plays, looses it on its event at tick 1, and the sim fires an event a tick on. */
export const VEHICLE_SHOT_CLIP_TICK = 2;

/**
 * The frame `phase` ticks into a shot: the list's first entry while the stone still lies in the spoon, the
 * second, the arm thrown up, on the tick the stone appears in the air, and the rest over what is left of
 * the clip. Deviation: the original spreads the whole list evenly, so its arm still lies loaded for the
 * stone's first ticks in the air.
 */
function catapultArmFrame(attack: FrameListAnim, facing: number, phase: number, period: number): number {
  const loosed = Math.min(systems.VEHICLE_SHOT_SETTLE_TICKS + VEHICLE_SHOT_CLIP_TICK, period - 1);
  if (phase < loosed) return frameOf(attack, facing, 0);
  const thrown = clipLength(attack, facing) - 1;
  return frameOf(attack, facing, 1 + Math.floor(((phase - loosed) * thrown) / (period - loosed)));
}

/** The look of `item`'s tribe and type, the fallback tribe's when its own tribe binds none, else the first
 *  tribe's that binds one: a vehicle of one nation can stand on a map as another's. */
export function vehicleLookFor(binding: VehicleBinding, item: DrawItem): VehicleLook | undefined {
  if (item.typeId === undefined) return undefined;
  return vehicleLookOf(binding, item.tribe, item.typeId);
}

function vehicleLookOf(
  binding: VehicleBinding,
  tribe: number | undefined,
  vehicleType: number,
): VehicleLook | undefined {
  const own = tribe !== undefined ? binding.byTribe[tribe]?.[vehicleType] : undefined;
  return (
    own ??
    binding.byTribe[binding.fallbackTribe]?.[vehicleType] ??
    Object.values(binding.byTribe).find((looks) => looks?.[vehicleType] !== undefined)?.[vehicleType]
  );
}

/** The atlas `look` draws `item` from: its owner's own, where the look has one. */
function ownerLayer(look: VehicleLook, item: DrawItem): string {
  return (item.player === undefined ? undefined : look.ownerLayers?.[item.player]) ?? look.layer;
}

/**
 * The vehicle an under-construction yard building rises as (`VehicleBinding.vehicleYards`): the first
 * frame of `tribe`'s standing look at the launch facing, or of its {@link VehicleLook.mooredIdle}. `null` for any other
 * building or a vehicle no tribe binds.
 */
export function resolveVehicleYardSiteDraw(
  binding: VehicleBinding | undefined,
  item: DrawItem,
  tribe: number | undefined,
): VehicleDraw | null {
  const yards = binding?.vehicleYards;
  if (binding === undefined || yards === undefined || item.builtPct === undefined) return null;
  const vehicleType = item.typeId === undefined ? undefined : yards.vehicleByHouse[item.typeId];
  if (vehicleType === undefined) return null;
  const look = vehicleLookOf(binding, tribe, vehicleType);
  if (look === undefined) return null;
  const bob = frameOf(look.mooredIdle ?? look.idle, yards.facing, 0);
  return { bob, layer: ownerLayer(look, item), sway: 'none', indexed: look.indexed === true };
}

/** The drive clip a moving vehicle plays: per hauled good, then any-cargo, then empty, then the wait.
 *  A ship sails on its empty drive whatever it carries: its loaded drive is the furled hull, and the
 *  sails stay set until it moors (owner's choice). */
function vehicleMovingRef(look: VehicleLook, item: DrawItem): SpriteFrameRef {
  const loaded = item.carrying === true && look.afloat !== true;
  const byGood = loaded && item.carryGood !== undefined ? look.movingByGood?.[item.carryGood] : undefined;
  return byGood ?? (loaded ? look.loadedMoving : undefined) ?? look.moving ?? look.idle;
}

/** Whether a vehicle is a ship out at sea, and whether under way; a moored ship lies at the shore. */
export type VehicleAfloat = 'none' | 'atSea' | 'sailing';

function vehicleAfloat(look: VehicleLook, item: DrawItem): VehicleAfloat {
  if (look.afloat !== true || item.moored === true) return 'none';
  const attacking = item.task === 'attacks' && look.attack !== undefined;
  return item.state === 'moving' && !attacking ? 'sailing' : 'atSea';
}

/** The frames of the full turn of `look` that `bob` is one of, by compass point. */
function turnHolding(look: VehicleLook, bob: number): readonly number[] | undefined {
  if (look.turns !== undefined) for (const turn of look.turns) if (turn.includes(bob)) return turn;
  return undefined;
}

/** The compass point `item`'s hull is drawn at: its heading where its look draws a full turn, else the
 *  heading its facing's frame stands for. */
export function drawnHeading(look: VehicleLook, item: DrawItem): number {
  const heading = item.heading ?? 0;
  return look.turns === undefined ? headingOfFacing(facingOfHeading(heading)) : heading;
}

/** A vehicle's frame and whether it rides the swell this frame: a ship at sea, sailing or standing. */
export interface VehicleDraw extends BuildingDraw {
  readonly sway: VehicleAfloat;
  /** The frame is the indexed body, read through the vehicle colour LUT. */
  readonly indexed: boolean;
}

/**
 * The frame a vehicle draws, or `null` for a type no tribe binds. An
 * attacking vehicle plays its shot over the attack cadence, a moving one its drive on the gait clock, and a
 * standing one its wait on the free tick. A ship's sails are furled only while it lies moored. A hull with
 * a full turn draws at the item's heading instead of its facing.
 */
export function resolveVehicleDraw(
  binding: VehicleBinding | undefined,
  item: DrawItem,
  tick: number,
  gaitClock: number = tick,
): VehicleDraw | null {
  if (binding === undefined) return null;
  const look = vehicleLookFor(binding, item);
  if (look === undefined) return null;
  const resting = vehicleBob(look, item, tick, gaitClock);
  const bob = item.heading === undefined ? resting : (turnHolding(look, resting)?.[item.heading] ?? resting);
  return {
    bob,
    layer: ownerLayer(look, item),
    sway: vehicleAfloat(look, item),
    indexed: look.indexed === true,
  };
}

/** The first frame a vehicle waits in at its facing, and the first of the clip it plays now. */
export interface VehicleStills {
  readonly wait: VehicleDraw;
  readonly playing: VehicleDraw;
}

/** The {@link VehicleStills} of `item`, whatever frame its clip is at; `null` for a type no tribe binds. */
export function resolveVehicleStills(
  binding: VehicleBinding | undefined,
  item: DrawItem,
): VehicleStills | null {
  const look = binding === undefined ? undefined : vehicleLookFor(binding, item);
  if (look === undefined) return null;
  const still = (bob: number): VehicleDraw => ({
    bob,
    layer: ownerLayer(look, item),
    sway: 'none',
    indexed: look.indexed === true,
  });
  return {
    wait: still(frameOf(look.idle, item.facing ?? DEFAULT_FACING, 0)),
    playing: still(vehicleBob(look, item, item.attackClipStart ?? 0, 0)),
  };
}

/** The frame `look` draws `item` with at its own facing. */
function vehicleBob(look: VehicleLook, item: DrawItem, tick: number, gaitClock: number): number {
  const facing = item.facing ?? DEFAULT_FACING;
  if (item.task === 'attacks' && look.attack !== undefined) {
    const period = look.attack.ticks ?? VEHICLE_ATTACK_TICKS;
    const phase = attackPhase(tick, item.attackClipStart, period);
    return catapultArmFrame(look.attack, facing, phase, period);
  }
  if (item.state === 'moving') return frameOf(vehicleMovingRef(look, item), facing, gaitClock);
  const idle = item.moored === true ? (look.mooredIdle ?? look.idle) : look.idle;
  return frameOf(idle, facing, tick);
}

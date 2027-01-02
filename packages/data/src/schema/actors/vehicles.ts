import { z } from 'zod';
import { Provenance, TypeId } from '../record.js';
import { EquipFire } from './equipment.js';

/** `passengervector <direction> <distance>`: the door lies `distance` steps from the vehicle at
 *  facing offset `direction`; `distance` is also the ring a dock click searches. Ships author it. */
export const VehicleDoorVector = z.strictObject({
  direction: z.number().int(),
  distance: z.number().int().nonnegative(),
});
export type VehicleDoorVector = z.infer<typeof VehicleDoorVector>;

/** A tribe's departures from a vehicle type, the pack's keys on the type's record, each
 *  `<key> <tribe> <value>`. Our rule; a key it does not write leaves the type's own value. */
export const VehicleTribeTraits = z.strictObject({
  /** `tribespeedpct`: its speed in percent of the type's. */
  speedPct: z.number().int().positive().optional(),
  /** `tribehitpointspct`: its pool in percent of the type's. */
  hitpointsPct: z.number().int().positive().optional(),
  /** `tribepassengerslots`: its passenger slots in place of `passengerslots`. */
  passengerSlots: z.number().int().nonnegative().optional(),
  /** `tribedeckarchers`: how many bowmen shoot from a warship's deck, in place of the engine's count. */
  deckArchers: z.number().int().nonnegative().optional(),
});
export type VehicleTribeTraits = z.infer<typeof VehicleTribeTraits>;

/** A cart that lost all its speed would never arrive. */
const MAX_SPEED_LOSS_PCT = 99;

export const VehicleType = z.strictObject({
  /** `vehicletype` `type` - the `logicvehicletype` namespace (1..N) the `jobEnablesVehicle` tech-graph
   *  edges and a `vehicle` building's `vehicleType` cross-reference into. */
  typeId: TypeId,
  /** Slug of `name`, unique across the table: the two `oxcart` records slug `oxcart` (type 2) and
   *  `cart_no_ox` (type 6, its `logicdefines.inc` name). Cross-references still key on `typeId`. */
  id: z.string(),
  name: z.string().optional(),
  /** The `JOB_TYPE_VEHICLE_*` job id (`typeId + 49` in `logicdefines.inc`) the animation and graphics
   *  tables key this vehicle's rows on, and the id `passengerJobs` names a carried vehicle by. */
  jobId: TypeId,
  /** `stockslots` - the vehicle's own hold capacity in goods units (handcart 15, oxcart 30, ship small
   *  50, ship big 200; the catapult 0). Distinct from a settler's personal carry. */
  stockSlots: z.number().int().nonnegative().default(0),
  /** `passengerslots` - ordinary passenger slots (ships 19/9, the catapult 1, carts 0). The commander
   *  takes one more slot beyond these. */
  passengerSlots: z.number().int().nonnegative().default(0),
  /** `logicsize` - the vehicle's footprint/size class (0 = land cart, 1 = catapult, 2 = ship). */
  logicSize: z.number().int().nonnegative().default(0),
  /**
   * `logicgood` allow-list - the `goodtype` ids this vehicle's hold may carry, in file order. A repeated
   * single-value key (one `logicgood N` per line). The carts and both ships enumerate the full
   * haulable-goods set; the catapult lists none.
   */
  cargoGoods: z.array(TypeId).default([]),
  /** `logicpassenger` allow-list - the job ids that may attach, in file order. A ship's list also
   *  names the vehicle job ids (50, 51, 54) it may carry. Type 6 lists none. */
  passengerJobs: z.array(TypeId).default([]),
  /** `logiccommander` - the job the `SetVehicle` script result spawns as captain (trader for the carts,
   *  carrier for the ships, the soldier for the catapult). The ox-less cart authors none. */
  commanderJob: TypeId.optional(),
  /** `vehicleslots` - carried-vehicle slots (small ship 1, big ship 0). */
  vehicleSlots: z.number().int().nonnegative().default(0),
  /** `passengervector`, the gangway a ship moors by; absent on the carts and the catapult. */
  passengerVector: VehicleDoorVector.optional(),
  /** `logicdragginganimaltribe` - the animal tribe the cart recruits as its draught animal. */
  draggingAnimalTribe: TypeId.optional(),
  /** `logictransformvehicleType` - the type the vehicle becomes once the animal arrives (6 -> 2, 9 -> 8). */
  transformVehicleType: TypeId.optional(),
  /** `fullspeedlosspct`: the speed a full hold takes off the cart, in percent. The pack's key; absent, a cart
   *  loses what its kind does. */
  fullSpeedLossPct: z.number().int().min(0).max(MAX_SPEED_LOSS_PCT).optional(),
  /** The vehicle's full hit-point pool. Not an `.ini` key: the pipeline stamps the original's per-type
   *  table (docs/formats/VEHICLES.md). */
  hitpoints: z.number().int().positive(),
  /** {@link VehicleTribeTraits} keyed by tribe type in string form; a tribe it does not name builds the
   *  type as it stands. */
  tribes: z.record(z.string(), VehicleTribeTraits).default({}),
  /** Its shots fly alight. Not an `.ini` key: a vehicle Open Northland adds sets it. */
  burningShots: z.literal(true).optional(),
  /** The fire each of its burning shots strikes with, beside the one it leaves on the ground. Not an `.ini`
   *  key. */
  shotFire: EquipFire.optional(),
  /** Its drive pace in percent of the original's; absent drives at full. Not an `.ini` key. */
  drivePct: z.number().int().positive().optional(),
  /** `fullcrewspeedpct`: its speed in percent of its own while every seat is taken by someone aboard. The
   *  pack's key; absent, a full crew drives no faster. */
  fullCrewSpeedPct: z.number().int().positive().optional(),
  /** Its shot's damage in percent of its weapon's; absent strikes at full. Not an `.ini` key. */
  shotDamagePct: z.number().int().positive().optional(),
  source: Provenance.optional(),
});
export type VehicleType = z.infer<typeof VehicleType>;

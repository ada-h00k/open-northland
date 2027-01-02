import { systems } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import type { FrameListAnim } from '../../../src/data/sprites/settler-bindings.js';
import {
  drawnHeading,
  resolveVehicleDraw,
  resolveVehicleStills,
  resolveVehicleYardSiteDraw,
  VEHICLE_ATTACK_TICKS,
  VEHICLE_SHOT_CLIP_TICK,
} from '../../../src/data/sprites/vehicle.js';
import type { VehicleBinding, VehicleLook } from '../../../src/data/sprites/vehicle-bindings.js';
import { drawItem } from '../../support/fixtures.js';

/**
 * The vehicle frame pick: one look per tribe and type, each state falling down the chain
 * `loaded → unloaded → wait`, and the base tribe standing in for an unbound one. Frame lists are in render-facing order here, as the app's join emits them.
 */

const VIKING = 1;
const FRANK = 2;
const EGYPT = 7;
const HANDCART = 1;
const OXCART = 2;
const SHIP = 3;
const WOOD = 5;
const FACINGS = 8;

/** One frame per facing, `base + facing`, so a test can read the facing off the bob id. */
const oneFrame = (base: number): FrameListAnim => ({
  start: 0,
  frameLists: Array.from({ length: FACINGS }, (_, f) => [base + f]),
  loop: true,
});
/** `frames` frames per facing at `base + facing * 100 + step`, looping unless `ticks` names one play's span. */
const strip = (base: number, frames: number, ticks?: number): FrameListAnim => ({
  start: 0,
  frameLists: Array.from({ length: FACINGS }, (_, f) =>
    Array.from({ length: frames }, (_, i) => base + f * 100 + i),
  ),
  ...(ticks !== undefined ? { ticks } : { loop: true }),
});

const CART_LAYER = 'cr_veh_body_00.goods01';
const cart: VehicleLook = {
  layer: CART_LAYER,
  idle: oneFrame(1000),
  moving: strip(2000, 12),
  loadedMoving: strip(3000, 12),
  movingByGood: { [WOOD]: strip(4000, 12) },
};
/** A cart with a wait but no drive, the shipped byzantine data. */
const waitOnly: VehicleLook = { layer: 'cr_veh_body_00.oxcart', idle: oneFrame(5000) };
const ship: VehicleLook = {
  layer: 'ls_vehicles.human_ship01',
  idle: oneFrame(6000),
  mooredIdle: oneFrame(7000),
  moving: oneFrame(6000),
  loadedMoving: oneFrame(7000),
  movingByGood: { [WOOD]: oneFrame(7000) },
  afloat: true,
};
const catapult: VehicleLook = {
  layer: 'cr_veh_body_00.goods_bow',
  idle: oneFrame(8000),
  attack: strip(9000, 40, VEHICLE_ATTACK_TICKS),
};
const CATAPULT = 5;
const binding: VehicleBinding = {
  byTribe: {
    [VIKING]: { [HANDCART]: cart, [SHIP]: ship, [CATAPULT]: catapult },
    [FRANK]: { [OXCART]: waitOnly },
  },
  fallbackTribe: VIKING,
};

const item = (fields: Parameters<typeof drawItem>[1]) => drawItem('vehicle', { tribe: VIKING, ...fields });

describe('resolveVehicleDraw', () => {
  it('stands a vehicle on its wait at its facing, from its own family atlas', () => {
    const draw = resolveVehicleDraw(binding, item({ typeId: HANDCART, facing: 3, state: 'idle' }), 7);
    expect(draw).toEqual({ bob: 1003, layer: CART_LAYER, sway: 'none', indexed: false });
  });

  it('drives on the gait clock, unloaded, loaded per good, then loaded for any other good', () => {
    const moving = { typeId: HANDCART, facing: 2, state: 'moving' as const };
    expect(resolveVehicleDraw(binding, item(moving), 0, 5)?.bob).toBe(2000 + 200 + 5);
    expect(resolveVehicleDraw(binding, item({ ...moving, carrying: true, carryGood: WOOD }), 0, 5)?.bob).toBe(
      4000 + 200 + 5,
    );
    expect(resolveVehicleDraw(binding, item({ ...moving, carrying: true, carryGood: 9 }), 0, 5)?.bob).toBe(
      3000 + 200 + 5,
    );
    expect(resolveVehicleDraw(binding, item({ ...moving, carrying: true }), 0, 17)?.bob).toBe(3000 + 200 + 5);
  });

  it('furls the sails only while a ship lies moored, sets them at sea loaded or not, and keeps a cart on its one wait', () => {
    expect(resolveVehicleDraw(binding, item({ typeId: SHIP, facing: 0, moored: true }), 0)?.bob).toBe(7000);
    expect(
      resolveVehicleDraw(binding, item({ typeId: SHIP, facing: 0, moored: true, carrying: true }), 0)?.bob,
    ).toBe(7000);
    expect(resolveVehicleDraw(binding, item({ typeId: SHIP, facing: 0, carrying: true }), 0)?.bob).toBe(6000);
    const sailing = { typeId: SHIP, facing: 0, state: 'moving' as const, carrying: true, carryGood: WOOD };
    expect(resolveVehicleDraw(binding, item(sailing), 0)?.bob).toBe(6000);
    expect(resolveVehicleDraw(binding, item({ typeId: HANDCART, facing: 0, moored: true }), 0)?.bob).toBe(
      1000,
    );
  });

  it('draws a hull with a full turn at its heading, and one without at its facing', () => {
    const FACING_E = 4;
    const EAST = 8;
    const turned: VehicleLook = {
      ...ship,
      idle: { start: 0, frameLists: Array.from({ length: FACINGS }, () => [EAST]), loop: true },
      mooredIdle: { start: 0, frameLists: Array.from({ length: FACINGS }, () => [66 + EAST]), loop: true },
      turns: [0, 66].map((base) => Array.from({ length: 32 }, (_, point) => base + point)),
    };
    const turning: VehicleBinding = { byTribe: { [VIKING]: { [SHIP]: turned } }, fallbackTribe: VIKING };
    const lying = item({ typeId: SHIP, facing: FACING_E, heading: EAST + 1 });
    const moored = item({ typeId: SHIP, facing: FACING_E, heading: EAST + 1, moored: true });
    expect(resolveVehicleDraw(turning, lying, 0)?.bob).toBe(EAST + 1);
    expect(resolveVehicleDraw(turning, moored, 0)?.bob).toBe(66 + EAST + 1);
    expect(drawnHeading(turned, lying)).toBe(EAST + 1);
    expect(resolveVehicleDraw(binding, lying, 0)?.bob).toBe(6000 + FACING_E);
    expect(drawnHeading(ship, lying)).toBe(EAST);
  });

  it('holds the loaded arm until the stone flies, then throws it up and fills the clip, whatever its motion state', () => {
    const attacking = { typeId: CATAPULT, facing: 1, task: 'attacks' as const };
    const at = (tick: number, fields = {}) =>
      resolveVehicleDraw(binding, item({ ...attacking, ...fields }), tick)?.bob;
    const loosed = systems.VEHICLE_SHOT_SETTLE_TICKS + VEHICLE_SHOT_CLIP_TICK;
    expect(at(0)).toBe(9100);
    expect(at(loosed - 1)).toBe(9100);
    expect(at(loosed)).toBe(9100 + 1);
    expect(at(loosed, { attackClipStart: 1 })).toBe(9100);
    // The other 39 entries fill the 34 ticks left.
    expect(at(loosed + 12)).toBe(9100 + 1 + Math.floor((12 * 39) / 34));
    expect(at(VEHICLE_ATTACK_TICKS - 1, { state: 'moving' })).toBe(9100 + 38);
    expect(at(VEHICLE_ATTACK_TICKS)).toBe(9100);
    // A type with no shot clip stands its wait while attacking.
    expect(resolveVehicleDraw(binding, item({ typeId: HANDCART, facing: 1, task: 'attacks' }), 12)?.bob).toBe(
      1001,
    );
  });

  it('draws an unbound tribe’s vehicles from the fallback tribe, and nothing for a type nobody binds', () => {
    expect(resolveVehicleDraw(binding, item({ tribe: EGYPT, typeId: HANDCART, facing: 0 }), 0)?.bob).toBe(
      1000,
    );
    expect(resolveVehicleDraw(binding, item({ tribe: FRANK, typeId: HANDCART, facing: 0 }), 0)?.bob).toBe(
      1000,
    );
    // The fallback tribe binds none either, so the one that does lends its own.
    expect(resolveVehicleDraw(binding, item({ tribe: EGYPT, typeId: OXCART, facing: 0 }), 0)?.bob).toBe(5000);
    expect(resolveVehicleDraw(binding, item({ tribe: FRANK, typeId: 6, facing: 0 }), 0)).toBeNull();
    expect(resolveVehicleDraw(binding, item({ facing: 0 }), 0)).toBeNull();
    expect(resolveVehicleDraw(undefined, item({ typeId: HANDCART }), 0)).toBeNull();
  });

  it('draws every facing of every state from a distinct frame', () => {
    for (const state of ['idle', 'moving'] as const) {
      const bobs = new Set<number>();
      for (let facing = 0; facing < FACINGS; facing++) {
        bobs.add(resolveVehicleDraw(binding, item({ typeId: HANDCART, facing, state }), 0, 0)?.bob ?? -1);
      }
      expect(bobs.size).toBe(FACINGS);
    }
  });
});

describe("a look painted in its owner's colour", () => {
  const RED = 1;
  const plain = 'cr_veh_body_00.goods_bow';
  const painted: VehicleBinding = {
    ...binding,
    byTribe: {
      [VIKING]: {
        [CATAPULT]: {
          ...catapult,
          ownerLayers: [`${plain}_player_00`, `${plain}_player_01`],
        },
      },
    },
    vehicleYards: { vehicleByHouse: { 46: CATAPULT }, facing: 2 },
  };

  it('draws the waiting, scarred and rising vehicle from the atlas of its owner', () => {
    const own = item({ typeId: CATAPULT, facing: 0, player: RED });
    expect(resolveVehicleDraw(painted, own, 0)?.layer).toBe(`${plain}_player_01`);
    expect(resolveVehicleStills(painted, own)?.wait.layer).toBe(`${plain}_player_01`);
    const yard = drawItem('building', { typeId: 46, builtPct: 10, player: RED });
    expect(resolveVehicleYardSiteDraw(painted, yard, VIKING)?.layer).toBe(`${plain}_player_01`);
  });

  it('draws the plain atlas without an owner or for a colour it lacks', () => {
    const at = { typeId: CATAPULT, facing: 0 };
    expect(resolveVehicleDraw(painted, item(at), 0)?.layer).toBe(plain);
    expect(resolveVehicleDraw(painted, item({ ...at, player: 9 }), 0)?.layer).toBe(plain);
  });
});

describe('resolveVehicleStills', () => {
  const bobs = (fields: Parameters<typeof item>[0]) => {
    const stills = resolveVehicleStills(binding, item({ facing: 3, ...fields }));
    return stills === null ? null : [stills.wait.bob, stills.playing.bob];
  };

  it('names the first frame of the wait and of the clip played, whatever frame that clip is at', () => {
    expect(bobs({ typeId: HANDCART, state: 'idle' })).toEqual([1003, 1003]);
    expect(bobs({ typeId: HANDCART, state: 'moving' })).toEqual([1003, 2300]);
    expect(bobs({ typeId: HANDCART, state: 'moving', carrying: true, carryGood: WOOD })).toEqual([
      1003, 4300,
    ]);
    for (const attackClipStart of [0, 17])
      expect(bobs({ typeId: CATAPULT, task: 'attacks', attackClipStart })).toEqual([8003, 9300]);
    expect(bobs({ typeId: 6 })).toBeNull();
  });
});

describe('resolveVehicleYardSiteDraw', () => {
  const SHIP_YARD = 44;
  const LAUNCH_FACING = 4;
  const yards: VehicleBinding = {
    ...binding,
    vehicleYards: { vehicleByHouse: { [SHIP_YARD]: SHIP }, facing: LAUNCH_FACING },
  };
  const site = (fields: Parameters<typeof drawItem>[1]) =>
    drawItem('building', { typeId: SHIP_YARD, builtPct: 40, ...fields });

  it('raises a yard site as its tribe’s moored ship at the launch facing, the fallback tribe’s when unbound', () => {
    const own = { bob: 7000 + LAUNCH_FACING, layer: ship.layer, sway: 'none', indexed: false };
    expect(resolveVehicleYardSiteDraw(yards, site({}), VIKING)).toEqual(own);
    expect(resolveVehicleYardSiteDraw(yards, site({}), EGYPT)).toEqual(own);
  });
});

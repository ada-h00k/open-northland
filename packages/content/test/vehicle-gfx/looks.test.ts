import type { VehicleGraphics } from '@open-northland/data';
import { GFX_DIR_TO_FACING, VEHICLE_ATTACK_TICKS } from '@open-northland/render';
import { describe, expect, it } from 'vitest';
import { PLAYER_COLOR_COUNT } from '../../src/catalog/roster.js';
import {
  type DrawableFrames,
  shipSailRanges,
  vehicleAtlasStems,
  vehicleLook,
  vehicleOwnerFamily,
  vehicleTribeLooks,
} from '../../src/vehicle-gfx/index.js';

/**
 * The vehicle-look join over the IR's `vehicleGraphics` rows, and the fallbacks the shipped data's holes
 * need (docs/formats/VEHICLES.md "Graphics"): a tribe with no rows draws the base tribe's, a clip whose
 * frames the baked body lacks is dropped so its state falls back, a wait with no drive borrows the base
 * tribe's drive over the same atlas.
 */

const VIKING = 1;
const FRANK = 2;
const BYZANTINE = 3;
const OXCART = 2;
const SHIP_BIG = 4;
const CATAPULT = 5;
const WOOD = 5;
const WAIT = 2;
const SECOND_HULL = 4;
const ATTACK = 81;
const DIRS = 8;

const CART_BODY = 'data/engine2d/bin/bobs/cr_veh_body_00.bmd';
const BIG_SHIP_BODY = 'data/engine2d/bin/bobs/ve_test_ship.bmd';

/** Per-`<dir>` lists `base + dir` (one frame each). */
const perDir = (base: number): number[][] => Array.from({ length: DIRS }, (_, d) => [base + d]);
/** Per-`<dir>` lists of `frames` frames laid back-to-back from `base`, the `[bobseq]` layout. */
const perDirStrip = (base: number, frames: number): number[][] =>
  Array.from({ length: DIRS }, (_, d) => Array.from({ length: frames }, (_, i) => base + d * frames + i));

const row = (
  fields: Partial<VehicleGraphics> & Pick<VehicleGraphics, 'tribe' | 'vehicleType'>,
): VehicleGraphics => ({
  job: fields.vehicleType + 49,
  body: CART_BODY,
  bodyPalette: 'oxcart',
  clips: [],
  gaits: [],
  ...fields,
});

const vikingOxcart = row({
  tribe: VIKING,
  vehicleType: OXCART,
  clips: [{ action: WAIT, dirFrames: perDir(0) }],
  gaits: [{ goodType: 0, dirFrames: perDirStrip(48, 12) }],
});
/** A wait but no drive, the shipped byzantine cart. */
const byzantineOxcart = row({
  tribe: BYZANTINE,
  vehicleType: OXCART,
  clips: [{ action: WAIT, dirFrames: perDir(0) }],
});
/** A drive but no wait. */
const driveOnly = row({
  tribe: FRANK,
  vehicleType: OXCART,
  gaits: [{ goodType: 0, dirFrames: perDirStrip(48, 12) }],
});
const catapult = row({
  tribe: VIKING,
  vehicleType: CATAPULT,
  bodyPalette: 'goods_bow',
  clips: [
    { action: WAIT, dirFrames: perDir(0) },
    { action: ATTACK, dirFrames: perDirStrip(145, 40) },
  ],
});
/** The viking big ship: 32 baked frames, rows indexing the 98-frame layout for its loaded hull. */
const vikingBigShip = row({
  tribe: VIKING,
  vehicleType: SHIP_BIG,
  body: BIG_SHIP_BODY,
  bodyPalette: 'human_ship01',
  shadowBody: 'data/engine2d/bin/bobs/ve_test_ship_s.bmd',
  playerPalettes: ['human_ship01', 'human_ship02', 'human_ship03'],
  clips: [
    { action: WAIT, dirFrames: perDir(0) },
    { action: SECOND_HULL, dirFrames: perDir(0) },
  ],
  gaits: [
    { goodType: 0, dirFrames: perDir(0) },
    { goodType: WOOD, dirFrames: perDir(66) },
  ],
});

const drawable = (stem: string, ids: Iterable<number>): DrawableFrames => new Map([[stem, new Set(ids)]]);
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const CART_FRAMES = range(512);

/** An attack clip longer than the original's 48 ticks. */
const LONG_SHOT_TICKS = 78;

describe('the vehicle look join', () => {
  it('names every body atlas and shadow twin the rows draw from, one bake per body whatever the owner', () => {
    const { stems, shadowByStem } = vehicleAtlasStems([vikingOxcart, catapult, vikingBigShip]);
    expect([...stems].sort()).toEqual([
      'cr_veh_body_00.goods_bow',
      'cr_veh_body_00.oxcart',
      've_test_ship.human_ship01',
    ]);
    expect(shadowByStem.get('ve_test_ship.human_ship01')).toBe('ve_test_ship_s.shadow');
    expect(shadowByStem.has('cr_veh_body_00.oxcart')).toBe(false);
  });

  it('binds a painted body once per player colour, and an unserved colour to the plain body', () => {
    const painted = {
      ...catapult,
      playerRange: 4,
      shadowBody: 'data/engine2d/bin/bobs/cr_veh_body_00_s.bmd',
    };
    const plain = 'cr_veh_body_00.goods_bow';
    const red = `${plain}_player_01`;
    const { stems, shadowByStem } = vehicleAtlasStems([painted]);
    expect(stems.size).toBe(1 + PLAYER_COLOR_COUNT);
    expect(shadowByStem.get(red)).toBe('cr_veh_body_00_s.shadow');

    const served = new Set(CART_FRAMES);
    const look = vehicleLook(
      painted,
      new Map([
        [plain, served],
        [red, served],
      ]),
    );
    expect(look?.layer).toBe(plain);
    expect(look?.ownerLayers?.slice(0, 3)).toEqual([plain, red, plain]);
    expect(vehicleLook(catapult, drawable(plain, CART_FRAMES))?.ownerLayers).toBeUndefined();
  });

  it('leaves a body the owner LUT colours whole without painted copies', () => {
    const family = 'human_ship01';
    const painted = { ...vikingBigShip, playerRange: 4 };
    const indexed = 've_test_ship.indexed';
    expect([...vehicleAtlasStems([painted], family).stems]).toEqual([indexed]);
    const look = vehicleLook(painted, drawable(indexed, range(98)), family);
    expect(look?.indexed).toBe(true);
    expect(look?.ownerLayers).toBeUndefined();
  });

  it('binds the wait and the drive in render-facing order over the loaded body', () => {
    const look = vehicleLook(vikingOxcart, drawable('cr_veh_body_00.oxcart', CART_FRAMES));
    expect(look?.layer).toBe('cr_veh_body_00.oxcart');
    const idle = look?.idle;
    if (idle === undefined || typeof idle === 'number' || !('frameLists' in idle))
      throw new Error('wait is a frame list');
    // `<dir>` 0 (E) lands on render facing GFX_DIR_TO_FACING[0].
    expect(idle.frameLists[GFX_DIR_TO_FACING[0]]).toEqual([0]);
    expect(idle.frameLists[GFX_DIR_TO_FACING[5]]).toEqual([5]);
    expect(idle.loop).toBe(true);
    const moving = look?.moving;
    if (moving === undefined || typeof moving === 'number' || !('frameLists' in moving))
      throw new Error('drive is a frame list');
    expect(moving.frameLists[GFX_DIR_TO_FACING[1]]).toHaveLength(12);
    expect(moving.frameLists[GFX_DIR_TO_FACING[1]]?.[0]).toBe(48 + 12);
    expect(look?.loadedMoving).toBeUndefined();
    expect(look?.attack).toBeUndefined();
  });

  it('leaves a wait-only row with no drive, and stands a drive-only row on its first frame', () => {
    const frames = drawable('cr_veh_body_00.oxcart', CART_FRAMES);
    expect(vehicleLook(byzantineOxcart, frames)?.moving).toBeUndefined();
    const standing = vehicleLook(driveOnly, frames);
    expect(standing?.moving).toBeDefined();
    const idle = standing?.idle;
    if (idle === undefined || typeof idle === 'number' || !('frameLists' in idle))
      throw new Error('idle is a frame list');
    expect(idle.frameLists.every((list) => list.length === 1)).toBe(true);
  });

  it('stretches the catapult shot so its 40 frames fill one attack clip, the content length or 48 ticks', () => {
    const shot = (attackTicks?: number) => {
      const stem = 'cr_veh_body_00.goods_bow';
      const attack = vehicleLook(catapult, drawable(stem, CART_FRAMES), undefined, attackTicks)?.attack;
      if (attack === undefined || typeof attack === 'number' || !('frameLists' in attack))
        throw new Error('shot is a frame list');
      return attack;
    };
    expect(shot().ticks).toBe(VEHICLE_ATTACK_TICKS);
    expect(shot().loop).toBeUndefined();
    expect(shot().frameLists[GFX_DIR_TO_FACING[0]]).toHaveLength(40);
    expect(shot(LONG_SHOT_TICKS).ticks).toBe(LONG_SHOT_TICKS);
  });

  it('binds the indexed body of the rows in the palette family whose owner LUT loaded', () => {
    const family = vehicleOwnerFamily([vikingOxcart, vikingBigShip]);
    expect(family).toBe('human_ship01');
    expect(vehicleOwnerFamily([vikingOxcart, catapult])).toBeUndefined();

    const { stems, shadowByStem } = vehicleAtlasStems([vikingOxcart, vikingBigShip], family);
    expect([...stems].sort()).toEqual(['cr_veh_body_00.oxcart', 've_test_ship.indexed']);
    expect(shadowByStem.get('ve_test_ship.indexed')).toBe('ve_test_ship_s.shadow');

    const stem = 've_test_ship.indexed';
    const look = vehicleLook(vikingBigShip, drawable(stem, range(32)), family);
    expect(look).toMatchObject({ layer: stem, indexed: true });
    const baked = 've_test_ship.human_ship01';
    expect(vehicleLook(vikingBigShip, drawable(baked, range(32)))?.indexed).toBeUndefined();
    // A cart outside the family keeps its baked palette whatever LUT loaded.
    const cartStem = 'cr_veh_body_00.oxcart';
    const cart = vehicleLook(vikingOxcart, drawable(cartStem, CART_FRAMES), family);
    expect(cart).toMatchObject({ layer: cartStem });
    expect(cart?.indexed).toBeUndefined();
  });

  it('drops the viking big ship’s loaded hull, whose bobs the 32-frame bake lacks, and keeps the rest', () => {
    const stem = 've_test_ship.human_ship01';
    const look = vehicleLook(vikingBigShip, drawable(stem, range(32)));
    expect(look?.layer).toBe(stem);
    expect(look?.moving).toBeDefined();
    expect(look?.loadedMoving).toBeUndefined();
    expect(look?.movingByGood).toBeUndefined();
    expect(look?.mooredIdle).toBeDefined();
  });

  it('joins a ship’s turn frames into a full turn of each hull, clockwise from north', () => {
    const stem = 'ls_vehicles.human_ship01';
    const NORTH_FIRST = [2, 3, 5, 6, 7, 1, 0, 4]; // the eighth of the turn each `<dir>` opens
    const headings = (base: number): number[][] => NORTH_FIRST.map((eighth) => [base + 4 * eighth]);
    const swings = (base: number): number[][] =>
      NORTH_FIRST.map((eighth) => range(4).map((i) => base + 4 * eighth + i));
    const ship = (gaits: VehicleGraphics['gaits'], moored: number): VehicleGraphics =>
      row({
        tribe: VIKING,
        vehicleType: SHIP_BIG,
        body: 'data/engine2d/bin/bobs/ls_vehicles.bmd',
        bodyPalette: 'human_ship01',
        clips: [
          { action: WAIT, dirFrames: headings(0) },
          { action: SECOND_HULL, dirFrames: headings(moored) },
        ],
        gaits,
      });
    const turnsOf = (graphics: VehicleGraphics, bobs: Iterable<number>) =>
      vehicleLook(graphics, drawable(stem, bobs))?.turns;
    const sails = { goodType: 0, dirFrames: headings(0), turnFrames: swings(0) };
    const loaded = { goodType: WOOD, dirFrames: headings(66), turnFrames: swings(66) };
    const fromBase = (base: number): number[] => range(32).map((bob) => base + bob);

    expect(turnsOf(ship([sails, loaded], 66), range(98))).toEqual([fromBase(0), fromBase(66)]);
    // A moored hull no drive turns takes the sailing hull's turn shifted onto its own frames.
    const sailsLoaded = { ...sails, goodType: WOOD };
    expect(turnsOf(ship([sails, sailsLoaded], 32), range(64))).toEqual([fromBase(0), fromBase(32)]);
    // Without the in-between frames, drawn or named, a hull snaps.
    expect(turnsOf(ship([sails, sailsLoaded], 32), range(63))).toEqual([fromBase(0)]);
    const eight = { ...sails, turnFrames: headings(0) };
    expect(turnsOf(ship([eight], 32), range(64))).toBeUndefined();
    expect(turnsOf(vikingBigShip, range(98))).toBeUndefined();
  });

  it('binds a tribe’s rows by vehicle type, the ships among them riding the swell', () => {
    const frames: DrawableFrames = new Map([
      ['cr_veh_body_00.oxcart', new Set(CART_FRAMES)],
      ['cr_veh_body_00.goods_bow', new Set(CART_FRAMES)],
    ]);
    const looks = vehicleTribeLooks([vikingOxcart, catapult], frames, { ships: new Set([OXCART]) });
    expect(Object.keys(looks).map(Number)).toEqual([OXCART, CATAPULT]);
    expect(looks[OXCART]?.afloat).toBe(true);
    expect(looks[CATAPULT]?.afloat).toBeUndefined();
    // A row whose body did not load binds nothing, so its type falls back to the base tribe's.
    expect(vehicleTribeLooks([vikingBigShip], frames)).toEqual({});
  });

  it('lends the base tribe’s drive to a wait-only look over the same atlas, keeping its own wait', () => {
    const frames = drawable('cr_veh_body_00.oxcart', CART_FRAMES);
    const base = vehicleTribeLooks([vikingOxcart], frames);
    const byzantine = vehicleTribeLooks([byzantineOxcart], frames, {}, base)[OXCART];
    expect(byzantine?.moving).toBe(base[OXCART]?.moving);
    expect(byzantine?.idle).toEqual(vehicleLook(byzantineOxcart, frames)?.idle);
  });

  it('ripples the cream ramp and the owner band of every ship library', () => {
    const ranges = shipSailRanges([
      'ls_vehicles.indexed',
      'ls_ship_frank_war.indexed',
      'cr_veh_body_00.oxcart',
    ]);
    expect(ranges).toEqual({
      'ls_vehicles.indexed': [104, 111, 128, 159],
      'ls_ship_frank_war.indexed': [104, 111, 128, 159],
    });
  });
});

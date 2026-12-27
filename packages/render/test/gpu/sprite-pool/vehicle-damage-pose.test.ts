import { Container, TextureSource } from 'pixi.js';
import { afterEach, expect, it, vi } from 'vitest';
import type { Viewport } from '../../../src/data/projection/index.js';
import type { ElevationField } from '../../../src/data/terrain/index.js';
import * as wounds from '../../../src/gpu/building-damage/vehicle-wounds.js';
import { SpritePool } from '../../../src/gpu/sprite-pool/index.js';
import { STALL_TICKS_TO_IDLE } from '../../../src/gpu/sprite-pool/presentation/motion.js';
import type { SpriteSheet } from '../../../src/gpu/textures/sprite-sheet.js';
import { TextureCache } from '../../../src/gpu/textures/texture-cache.js';
import { entity, snapshotOf } from '../../support/fixtures.js';

/** A vehicle turning on the spot is under way in the scene but stands in its wait on the screen, so its
 *  wounds must be those of the wait. */

const VIKING = 1;
const CATAPULT = 5;
const WAIT_BOB = 1;
const DRIVE_BOB = 2;
const FLAT: ElevationField = { maxLift: 0, liftAt: () => 0, liftAtNode: () => 0 };
const ALL: Viewport = { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 };

afterEach(() => {
  vi.restoreAllMocks();
});

it('places the damage of a vehicle turning on the spot by the wait it is drawn in', () => {
  const source = new TextureSource({ width: 64, height: 64 });
  const wait = { x: 0, y: 0, width: 32, height: 32, offsetX: -16, offsetY: -32 };
  const drive = { ...wait, x: 32 };
  const atlas = {
    width: 64,
    height: 64,
    frames: new Map([
      [WAIT_BOB, wait],
      [DRIVE_BOB, drive],
    ]),
  };
  const looks = { [CATAPULT]: { layer: 'body', idle: WAIT_BOB, moving: DRIVE_BOB } };
  const sheet: SpriteSheet = {
    source,
    atlas: { width: 0, height: 0, frames: new Map() },
    bindings: {
      settler: 0,
      building: 0,
      resource: 0,
      vehicle: { byTribe: { [VIKING]: looks }, fallbackTribe: VIKING },
    },
    families: { body: { source, atlas } },
  };
  const choose = vi.spyOn(wounds, 'chooseWounds').mockReturnValue(undefined);
  const textures = new TextureCache();
  const pool = new SpritePool(new Container(), textures, sheet);
  const played = () => choose.mock.calls.map(([stills]) => stills.playing.frame);
  for (let tick = 1; tick <= STALL_TICKS_TO_IDLE + 1; tick++) {
    const turning = entity(1, 3, 3, {
      Vehicle: { vehicleType: CATAPULT, tribe: VIKING, heading: 0 },
      Health: { hitpoints: 25, max: 100 },
      VehicleDrive: {},
    });
    pool.reconcile({
      snapshot: snapshotOf([turning], tick),
      viewport: ALL,
      tick,
      camera: { offsetX: 0, offsetY: 0 },
      screenW: 800,
      screenH: 600,
      elevation: FLAT,
      alpha: 1,
      buildingDamage: true,
    });
    if (tick === 1) expect(played()).toEqual([drive]);
  }
  expect(played()).toEqual([drive, wait]);
  pool.destroy();
  textures.clear();
  source.destroy();
});

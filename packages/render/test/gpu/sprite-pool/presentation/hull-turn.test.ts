import { Texture } from 'pixi.js';
import { expect, it } from 'vitest';
import type { DrawItem } from '../../../../src/data/scene/index.js';
import { COMPASS_POINTS, facingPoint } from '../../../../src/data/sprites/index.js';
import {
  createPresentationTrack,
  type PresentationTrack,
  presentItem,
} from '../../../../src/gpu/sprite-pool/presentation/present-item.js';
import type { SpriteSheet } from '../../../../src/gpu/textures/sprite-sheet.js';

/** A presented ship swings to a new facing over render time, and lies at it when it was not on view. */

const VIKING = 1;
const SHIP = 3;
const FACING_E = 4;
const FACING_S = 6;
const FACINGS = 8;
/** Each hull's first bob; a bob is one texel column of its own. */
const MOORED = COMPASS_POINTS;
const BOBS = 2 * COMPASS_POINTS;
const TICK = 10;
/** The ticks a quarter turn takes. */
const QUARTER_TICKS = 4;

const hull = (base: number) => ({
  start: 0,
  frameLists: Array.from({ length: FACINGS }, (_, facing) => [base + facingPoint(facing)]),
  loop: true as const,
});
const turn = (base: number) => Array.from({ length: COMPASS_POINTS }, (_, point) => base + point);
const body = {
  source: Texture.WHITE.source,
  atlas: {
    width: BOBS,
    height: 1,
    frames: new Map(
      Array.from({ length: BOBS }, (_, bob) => [
        bob,
        { x: bob, y: 0, width: 1, height: 1, offsetX: 0, offsetY: 0 },
      ]),
    ),
  },
};
const sheet: SpriteSheet = {
  ...body,
  bindings: {
    settler: 0,
    building: 0,
    resource: 0,
    vehicle: {
      byTribe: {
        [VIKING]: {
          [SHIP]: {
            layer: 'ship',
            idle: hull(0),
            mooredIdle: hull(MOORED),
            turns: [turn(0), turn(MOORED)],
            afloat: true,
          },
        },
      },
      fallbackTribe: VIKING,
    },
  },
  families: { ship: body },
};

const ship = (facing: number, fields: Partial<DrawItem> = {}): DrawItem => ({
  kind: 'vehicle',
  ref: 1,
  x: 0,
  y: 0,
  depth: 0,
  typeId: SHIP,
  tribe: VIKING,
  facing,
  state: 'idle',
  ...fields,
});

/** The bob `track` presents of `item` at `tick`. */
function bobAt(track: PresentationTrack, item: DrawItem, tick: number): number | undefined {
  return presentItem(track, item, tick, 0, sheet)?.at(-1)?.frame.x;
}

it('swings through the headings between two facings, the hull switched at the heading it lies at', () => {
  const track = createPresentationTrack('vehicle');
  expect(bobAt(track, ship(FACING_E), TICK)).toBe(facingPoint(FACING_E));
  const halfway = (facingPoint(FACING_E) + facingPoint(FACING_S)) / 2;
  expect(bobAt(track, ship(FACING_S), TICK + QUARTER_TICKS / 2)).toBe(halfway);
  expect(bobAt(track, ship(FACING_S, { moored: true }), TICK + QUARTER_TICKS / 2)).toBe(MOORED + halfway);
  expect(bobAt(track, ship(FACING_S), TICK + QUARTER_TICKS)).toBe(facingPoint(FACING_S));
});

it('lies at its true heading when it comes into view, or out of the fog', () => {
  const track = createPresentationTrack('vehicle');
  bobAt(track, ship(FACING_E), TICK);
  track.motion.tick = -1; // the pool's mark of an absence from the draw list
  expect(bobAt(track, ship(FACING_S), TICK + 1)).toBe(facingPoint(FACING_S));
  expect(bobAt(track, ship(FACING_E, { ghost: true }), TICK + 2)).toBe(facingPoint(FACING_E));
  expect(bobAt(track, ship(FACING_S), TICK + 3)).toBe(facingPoint(FACING_S));
});

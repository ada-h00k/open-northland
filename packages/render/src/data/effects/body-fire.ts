import { clamp01 } from '../math.js';
import { FireSheetPainter } from './fire-sheet.js';
import type { HeatSolver } from './heat-solver.js';
import { frac } from './random.js';

/**
 * The flames of a burning body (`Ablaze`), our own effect. Hot gas is fed along a man's outline and left to
 * rise (`heat-solver.ts`), and its heat is painted as a looping run of frames that every burning body shares.
 * Extents in world px at zoom 1, one solver cell each; every number is tuned by eye.
 */

/** A small and a big fire behind the body, and the tongues that lick over its front. */
export const BODY_FIRES = ['small', 'big', 'front'] as const;
export type BodyFire = (typeof BODY_FIRES)[number];

const BODY_FIRE_W = 52;
export const BODY_FIRE_H = 84;
/** The row of the body's feet, and the height of the man the fire is fed along. */
export const BODY_FIRE_FEET = 78;
export const BODY_FIRE_MAN = 37;
export const BODY_FIRE_TEXELS = 2;
/** One loop of a fire. */
export const BODY_FIRE_FRAMES = 32;
const CENTRE_X = BODY_FIRE_W / 2;

const MOST_HEAT = 1.1;

/** Where the body burns: `side` of its half width, `up` of its height, the hot spot's radius, what it
 *  gives each step, and how hard it drives the gas outwards. */
type Seat = readonly [side: number, up: number, radius: number, heat: number, drive: number];

interface FireRecipe {
  readonly seats: readonly Seat[];
  readonly seed: number;
  readonly lift: number;
  readonly cooling: number;
  /** The painted heat's gain, and how much a flame hides of what stands behind it. */
  readonly gain: number;
  readonly solid: number;
}

const RECIPES: Readonly<Record<BodyFire, FireRecipe>> = {
  small: {
    seats: [
      [-1, 0.08, 2.9, 0.32, 0.06],
      [1, 0.12, 2.9, 0.32, 0.06],
      [-1.05, 0.48, 3, 0.32, 0.08],
      [1.05, 0.42, 3, 0.32, 0.08],
      [-0.6, 0.86, 2.8, 0.26, 0.03],
      [0.5, 0.9, 2.8, 0.26, 0.03],
    ],
    seed: 5,
    lift: 0.1,
    cooling: 0.05,
    gain: 0.95,
    solid: 0.85,
  },
  big: {
    seats: [
      [-1, 0.08, 3.1, 0.3, 0.1],
      [1, 0.1, 3.1, 0.3, 0.1],
      [-1.05, 0.35, 3.2, 0.3, 0.12],
      [1.05, 0.32, 3.2, 0.3, 0.12],
      [-1.1, 0.58, 3.2, 0.32, 0.1],
      [1.1, 0.6, 3.2, 0.32, 0.1],
      [-0.9, 0.8, 3, 0.28, 0.06],
      [0.9, 0.82, 3, 0.28, 0.06],
      [-0.4, 0.93, 3.1, 0.24, 0],
      [0.4, 0.95, 3.1, 0.24, 0],
    ],
    seed: 3,
    lift: 0.1,
    cooling: 0.043,
    gain: 0.92,
    solid: 0.85,
  },
  front: {
    seats: [
      [-0.8, 0.05, 2.5, 0.3, 0],
      [0.1, 0.03, 2.4, 0.26, 0],
      [0.85, 0.09, 2.5, 0.3, 0],
      [-0.95, 0.38, 2.4, 0.28, 0],
      [0.9, 0.44, 2.4, 0.28, 0],
      [0.05, 0.26, 2.2, 0.22, 0],
    ],
    seed: 21,
    lift: 0.095,
    cooling: 0.062,
    gain: 0.88,
    solid: 0.55,
  },
};

/** A seat's heat swells and sinks round this share of it, never to nothing. */
const SWELL_BASE = 0.72;
const SWELL = 0.3;
const FLICKER = 0.16;
/** How far a seat wanders, and the sideways gusts it gives the gas. */
const WANDER_PX = 1.2;
const GUST = 0.05;
const TURN = Math.PI * 2;

/** A man's half width at `up` of his height: legs, the trunk with its arms, and a round head. */
function manHalfWidth(up: number): number {
  if (up < 0.3) return 6.5;
  if (up < 0.62) return 9;
  return 8 * Math.sqrt(clamp01(1 - ((up - 0.72) / 0.27) ** 2));
}

function feedSeats(solver: HeatSolver, { seats, seed }: FireRecipe, step: number): void {
  seats.forEach(([side, up, radius, heat, drive], i) => {
    const phase = frac(seed, i) * TURN;
    const other = frac(seed, i + seats.length) * TURN;
    const pace = 0.07 + frac(seed, i + 2 * seats.length) * 0.1;
    const swell =
      SWELL_BASE + SWELL * Math.sin(step * pace + phase) + FLICKER * Math.sin(step * pace * 2.3 + other);
    const x = CENTRE_X + side * manHalfWidth(up) + Math.sin(step * 0.13 + other) * WANDER_PX;
    const y = BODY_FIRE_FEET - up * BODY_FIRE_MAN + Math.sin(step * 0.09 + phase) * WANDER_PX;
    const push = drive * side * swell + Math.sin(step * 0.21 + phase * 5) * GUST;
    solver.feed(x, y, radius * (0.75 + 0.35 * swell), heat * swell, MOST_HEAT, push);
  });
}

/** The sheet's rows and columns of frames: the fires one after another in the order of {@link BODY_FIRES},
 *  then the glow and a puff of smoke. */
export const BODY_FIRE_COLUMNS = 10;
export const BODY_GLOW_CELL = BODY_FIRES.length * BODY_FIRE_FRAMES;
export const BODY_SMOKE_CELL = BODY_GLOW_CELL + 1;
const BODY_FIRE_CELLS = BODY_SMOKE_CELL + 1;
export const BODY_FIRE_ROWS = Math.ceil(BODY_FIRE_CELLS / BODY_FIRE_COLUMNS);
export const BODY_FIRE_FRAME_W = BODY_FIRE_W * BODY_FIRE_TEXELS;
export const BODY_FIRE_FRAME_H = BODY_FIRE_H * BODY_FIRE_TEXELS;

/** The sheet's cell that holds `fire`'s frame `frame`. */
export function bodyFireCell(fire: BodyFire, frame: number): number {
  return BODY_FIRES.indexOf(fire) * BODY_FIRE_FRAMES + frame;
}

/** The colour and alpha at the middle of the glow, which hides a little of the ground so that grass warms
 *  instead of turning yellow, and of the smoke. */
const GLOW_COLOUR = [1, 0.32, 0.04, 0.55] as const;
const SMOKE_COLOUR = [0.2, 0.18, 0.17, 1] as const;

/**
 * Bake the whole sheet as premultiplied bytes. It is some tenths of a second of work, so it yields after
 * every solver step and painted frame, for the caller to spread over its own frames.
 */
export function* bakeBodyFires(): Generator<undefined, Uint8Array> {
  const sheet = new FireSheetPainter({
    width: BODY_FIRE_W,
    height: BODY_FIRE_H,
    texels: BODY_FIRE_TEXELS,
    columns: BODY_FIRE_COLUMNS,
    rows: BODY_FIRE_ROWS,
  });
  for (const fire of BODY_FIRES) {
    const recipe = RECIPES[fire];
    yield* sheet.burn({
      ...recipe,
      frames: BODY_FIRE_FRAMES,
      firstCell: bodyFireCell(fire, 0),
      feed: (solver, step) => feedSeats(solver, recipe, step),
    });
  }
  sheet.blot(BODY_GLOW_CELL, GLOW_COLOUR);
  sheet.blot(BODY_SMOKE_CELL, SMOKE_COLOUR);
  return sheet.pixels;
}

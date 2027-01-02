import { FireSheetPainter } from './fire-sheet.js';
import type { HeatSolver } from './heat-solver.js';
import { frac } from './random.js';

/**
 * The flames of a burning building or vehicle (`Ablaze`), our own effect, baked as a burning body's are
 * (`body-fire.ts`) but fed along a strip of burning roof. Every structure shares them. Extents in world px at
 * zoom 1, one solver cell each; every number is tuned by eye.
 */

/** A wall of fire along a ridge, a tall tongue out of one spot, and the low flames that creep over a roof. */
export const ROOF_FIRES = ['wall', 'tongue', 'creep'] as const;
export type RoofFire = (typeof ROOF_FIRES)[number];

const WIDTH = 72;
const HEIGHT = 96;
/** The row the burning strip lies in. */
const BASE = 86;
const TEXELS = 1.5;
/** One loop of a fire. */
export const ROOF_FIRE_FRAMES = 32;
const CENTRE_X = WIDTH / 2;
const MOST_HEAT = 1.15;

interface RoofRecipe {
  /** Half the burning strip's width, its hot spots and how far they stray from its line. */
  readonly reach: number;
  readonly spots: number;
  readonly uneven: number;
  readonly radius: number;
  readonly heat: number;
  readonly seed: number;
  readonly lift: number;
  readonly cooling: number;
  readonly gain: number;
  readonly solid: number;
}

const RECIPES: Readonly<Record<RoofFire, RoofRecipe>> = {
  wall: {
    reach: 23,
    spots: 9,
    uneven: 4,
    radius: 4.4,
    heat: 0.3,
    seed: 11,
    lift: 0.1,
    cooling: 0.036,
    gain: 0.95,
    solid: 0.86,
  },
  tongue: {
    reach: 7,
    spots: 4,
    uneven: 3,
    radius: 4.6,
    heat: 0.34,
    seed: 29,
    lift: 0.11,
    cooling: 0.031,
    gain: 0.95,
    solid: 0.86,
  },
  creep: {
    reach: 19,
    spots: 8,
    uneven: 7,
    radius: 3,
    heat: 0.3,
    seed: 47,
    lift: 0.085,
    cooling: 0.062,
    gain: 0.95,
    solid: 0.72,
  },
};

/** A spot's heat swells and sinks round this share of it. The swell is slow and deep, so the fire throws
 *  tongues by turns instead of burning as an even comb. */
const SWELL_BASE = 0.66;
const SWELL = 0.42;
const FLICKER = 0.16;
/** How far a spot wanders, and the sideways gusts it gives the gas. */
const WANDER_PX = 1.8;
const GUST = 0.07;
/** The ends of the strip burn lower than its middle, by this share. */
const ENDS_LOWER = 0.4;
const TURN = Math.PI * 2;

function feedStrip(solver: HeatSolver, recipe: RoofRecipe, step: number): void {
  const { reach, spots, uneven, radius, heat, seed } = recipe;
  for (let i = 0; i < spots; i++) {
    const phase = frac(seed, i) * TURN;
    const other = frac(seed, i + spots) * TURN;
    const pace = 0.045 + frac(seed, i + 2 * spots) * 0.075;
    const swell =
      SWELL_BASE + SWELL * Math.sin(step * pace + phase) + FLICKER * Math.sin(step * pace * 3.1 + other);
    const along = spots === 1 ? 0 : (2 * i) / (spots - 1) - 1;
    const height = 1 - ENDS_LOWER * along * along;
    const x = CENTRE_X + along * reach + Math.sin(step * 0.11 + other) * WANDER_PX;
    const y = BASE - frac(seed, i + 3 * spots) * uneven + Math.sin(step * 0.09 + phase) * WANDER_PX;
    const push = Math.sin(step * 0.17 + phase * 5) * GUST;
    solver.feed(x, y, radius * (0.75 + 0.35 * swell), heat * swell * height, MOST_HEAT, push);
  }
}

/** The sheet's columns and rows of frames: the fires one after another in the order of {@link ROOF_FIRES},
 *  then the glow and the char. */
export const ROOF_FIRE_COLUMNS = 12;
export const ROOF_GLOW_CELL = ROOF_FIRES.length * ROOF_FIRE_FRAMES;
export const ROOF_CHAR_CELL = ROOF_GLOW_CELL + 1;
export const ROOF_FIRE_ROWS = Math.ceil((ROOF_CHAR_CELL + 1) / ROOF_FIRE_COLUMNS);
export const ROOF_FIRE_FRAME_W = WIDTH * TEXELS;
export const ROOF_FIRE_FRAME_H = HEIGHT * TEXELS;
/** World px a texel of the sheet measures. */
export const ROOF_FIRE_TEXEL = 1 / TEXELS;
/** Where the burning strip lies in a frame, as a share of its height. */
export const ROOF_FIRE_FOOT = BASE / HEIGHT;

export function roofFireCell(fire: RoofFire, frame: number): number {
  return ROOF_FIRES.indexOf(fire) * ROOF_FIRE_FRAMES + frame;
}

/** The middle of the glow, more light than cover, and of the char a fire leaves on what it burned. */
const GLOW_COLOUR = [1, 0.36, 0.06, 0.4] as const;
const CHAR_COLOUR = [0.05, 0.035, 0.03, 1] as const;

/** Bake the whole sheet as premultiplied bytes, yielding after every small step of the work. */
export function* bakeRoofFires(): Generator<undefined, Uint8Array> {
  const sheet = new FireSheetPainter({
    width: WIDTH,
    height: HEIGHT,
    texels: TEXELS,
    columns: ROOF_FIRE_COLUMNS,
    rows: ROOF_FIRE_ROWS,
  });
  for (const fire of ROOF_FIRES) {
    const recipe = RECIPES[fire];
    yield* sheet.burn({
      ...recipe,
      frames: ROOF_FIRE_FRAMES,
      firstCell: roofFireCell(fire, 0),
      feed: (solver, step) => feedStrip(solver, recipe, step),
    });
  }
  sheet.blot(ROOF_GLOW_CELL, GLOW_COLOUR);
  sheet.blot(ROOF_CHAR_CELL, CHAR_COLOUR);
  return sheet.pixels;
}

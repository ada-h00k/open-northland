import { clamp01, lerp, smoothstep } from '../math.js';
import { HeatSolver } from './heat-solver.js';
import { frac } from './random.js';

/**
 * The flames of a burning body (`Ablaze`), an Open Northland addition. Hot gas is fed along a man's
 * outline and left to rise (`heat-solver.ts`), and its heat is painted as a looping run of frames that every
 * burning body shares. Extents in world px at zoom 1, one solver cell each; every number is tuned by eye.
 */

/** A faint and a strong fire behind the body, and the tongues that lick over its front. */
export const BODY_FIRES = ['faint', 'strong', 'front'] as const;
export type BodyFire = (typeof BODY_FIRES)[number];

export const BODY_FIRE_W = 52;
export const BODY_FIRE_H = 84;
/** The row of the body's feet, and the height of the man the fire is fed along. */
export const BODY_FIRE_FEET = 78;
export const BODY_FIRE_MAN = 37;
export const BODY_FIRE_TEXELS = 2;
/** One loop of a fire. */
export const BODY_FIRE_FRAMES = 32;
const CENTRE_X = BODY_FIRE_W / 2;

/** Solver steps a frame stands for, steps before the first frame, and frames over which the run's tail
 *  fades into its head. */
const STEPS_PER_FRAME = 2;
const WARM_STEPS = 64;
const SEAM_FRAMES = 8;
const MOST_HEAT = 1.1;
const SWIRL = 0.3;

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
  faint: {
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
  strong: {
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

const RGBA = 4;
const BYTE = 255;
const HEAT_STEPS = 256;
/** Heat at which a flame's edge starts and closes. */
const EDGE_FROM = 0.05;
const EDGE_TO = 0.22;
/** A flame's colour by its heat: a dark red edge, orange, and a pale yellow core. */
const HEAT_COLOURS: readonly (readonly [heat: number, r: number, g: number, b: number])[] = [
  [0, 0.35, 0.02, 0],
  [0.18, 0.75, 0.1, 0.01],
  [0.38, 0.98, 0.33, 0.03],
  [0.6, 1, 0.62, 0.12],
  [0.82, 1, 0.86, 0.38],
  [1, 1, 0.97, 0.75],
];

/** Premultiplied bytes by heat. A flame is light: its colour keeps its full strength over an alpha under
 *  one, so it brightens what it does not hide. */
function heatColours(solid: number): Uint8Array {
  const table = new Uint8Array(HEAT_STEPS * RGBA);
  for (let i = 0; i < HEAT_STEPS; i++) {
    const heat = i / (HEAT_STEPS - 1);
    const shown = smoothstep(EDGE_FROM, EDGE_TO, heat);
    const upper = Math.max(
      1,
      HEAT_COLOURS.findIndex(([at]) => at >= heat),
    );
    const from = HEAT_COLOURS[upper - 1];
    const to = HEAT_COLOURS[upper];
    if (from === undefined || to === undefined) continue;
    const t = (heat - from[0]) / (to[0] - from[0]);
    for (const channel of [1, 2, 3] as const)
      table[i * RGBA + channel - 1] = Math.round(lerp(from[channel], to[channel], t) * shown * BYTE);
    table[i * RGBA + 3] = Math.round(shown * solid * BYTE);
  }
  return table;
}

/** Texels at a frame's border that fade out, so nothing bleeds into the next frame. */
const BORDER_FADE = 6;

function borderFade(at: number, size: number): number {
  return clamp01((Math.min(at, size - 1 - at) - 1) / BORDER_FADE);
}

/** Catmull-Rom weights of the four samples round a point `t` past the second. */
function cubicWeights(t: number): readonly [number, number, number, number] {
  return [
    (((2 - t) * t - 1) * t) / 2,
    ((3 * t - 5) * t * t + 2) / 2,
    (((4 - 3 * t) * t + 1) * t) / 2,
    ((t - 1) * t * t) / 2,
  ];
}

interface CubicTap {
  readonly first: number;
  readonly weights: readonly [number, number, number, number];
}

function cubicTaps(cells: number): readonly CubicTap[] {
  return Array.from({ length: cells * BODY_FIRE_TEXELS }, (_, i) => {
    const at = (i + 0.5) / BODY_FIRE_TEXELS - 0.5;
    const cell = Math.floor(at);
    return { first: cell - 1, weights: cubicWeights(at - cell) };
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
const SHEET_W = BODY_FIRE_COLUMNS * BODY_FIRE_FRAME_W;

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
  const sheet = new Uint8Array(SHEET_W * BODY_FIRE_ROWS * BODY_FIRE_FRAME_H * RGBA);
  const across = cubicTaps(BODY_FIRE_W);
  const down = cubicTaps(BODY_FIRE_H);
  for (const fire of BODY_FIRES) {
    const recipe = RECIPES[fire];
    const frames = yield* runFire(recipe);
    const colours = heatColours(recipe.solid);
    for (let i = 0; i < BODY_FIRE_FRAMES; i++) {
      const heat = frames[i];
      if (heat === undefined) continue;
      const tail = frames[BODY_FIRE_FRAMES + i];
      if (tail !== undefined) fadeSeam(heat, tail, (i + 0.5) / SEAM_FRAMES);
      paintHeat(sheet, bodyFireCell(fire, i), heat, recipe.gain, colours, across, down);
      yield;
    }
  }
  paintBlot(sheet, BODY_GLOW_CELL, GLOW_COLOUR);
  paintBlot(sheet, BODY_SMOKE_CELL, SMOKE_COLOUR);
  return sheet;
}

function* runFire(recipe: FireRecipe): Generator<undefined, Float32Array[]> {
  const solver = new HeatSolver({
    width: BODY_FIRE_W,
    height: BODY_FIRE_H,
    lift: recipe.lift,
    cooling: recipe.cooling,
    swirl: SWIRL,
  });
  const frames: Float32Array[] = [];
  const steps = WARM_STEPS + (BODY_FIRE_FRAMES + SEAM_FRAMES) * STEPS_PER_FRAME;
  for (let step = 1; step <= steps; step++) {
    feedSeats(solver, recipe, step);
    solver.step();
    if (step > WARM_STEPS && (step - WARM_STEPS) % STEPS_PER_FRAME === 0) frames.push(solver.heat.slice());
    yield;
  }
  return frames;
}

/** Blend the head's frame with the one that would have followed the run's last, `t` of the way back to it. */
function fadeSeam(head: Float32Array, tail: Float32Array, t: number): void {
  for (let i = 0; i < head.length; i++) head[i] = lerp(tail[i] ?? 0, head[i] ?? 0, t);
}

function paintHeat(
  sheet: Uint8Array,
  cell: number,
  heat: Float32Array,
  gain: number,
  colours: Uint8Array,
  across: readonly CubicTap[],
  down: readonly CubicTap[],
): void {
  const widened = new Float32Array(BODY_FIRE_FRAME_W * BODY_FIRE_H);
  for (let y = 0; y < BODY_FIRE_H; y++)
    across.forEach(({ first, weights }, x) => {
      let sum = 0;
      for (let k = 0; k < weights.length; k++) {
        const from = Math.min(BODY_FIRE_W - 1, Math.max(0, first + k));
        sum += (weights[k] ?? 0) * (heat[y * BODY_FIRE_W + from] ?? 0);
      }
      widened[y * BODY_FIRE_FRAME_W + x] = sum;
    });
  const origin = cellOrigin(cell);
  down.forEach(({ first, weights }, y) => {
    const rowFade = borderFade(y, BODY_FIRE_FRAME_H);
    for (let x = 0; x < BODY_FIRE_FRAME_W; x++) {
      let sum = 0;
      for (let k = 0; k < weights.length; k++) {
        const from = Math.min(BODY_FIRE_H - 1, Math.max(0, first + k));
        sum += (weights[k] ?? 0) * (widened[from * BODY_FIRE_FRAME_W + x] ?? 0);
      }
      const shown = clamp01(sum * gain * rowFade * borderFade(x, BODY_FIRE_FRAME_W));
      const colour = Math.round(shown * (HEAT_STEPS - 1)) * RGBA;
      const at = (origin + y * SHEET_W + x) * RGBA;
      for (let k = 0; k < RGBA; k++) sheet[at + k] = colours[colour + k] ?? 0;
    }
  });
}

/** A soft blot that fills its frame, `colour` premultiplied at its middle. */
function paintBlot(sheet: Uint8Array, cell: number, colour: readonly number[]): void {
  const origin = cellOrigin(cell);
  for (let y = 0; y < BODY_FIRE_FRAME_H; y++)
    for (let x = 0; x < BODY_FIRE_FRAME_W; x++) {
      const dx = (2 * x + 1) / BODY_FIRE_FRAME_W - 1;
      const dy = (2 * y + 1) / BODY_FIRE_FRAME_H - 1;
      const dense = smoothstep(0, 1, 1 - Math.sqrt(dx * dx + dy * dy));
      const at = (origin + y * SHEET_W + x) * RGBA;
      colour.forEach((channel, k) => {
        sheet[at + k] = Math.round(channel * dense * BYTE);
      });
    }
}

/** The sheet's first texel of `cell`. */
function cellOrigin(cell: number): number {
  const row = Math.floor(cell / BODY_FIRE_COLUMNS);
  return row * BODY_FIRE_FRAME_H * SHEET_W + (cell % BODY_FIRE_COLUMNS) * BODY_FIRE_FRAME_W;
}

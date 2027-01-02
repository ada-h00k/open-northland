import { clamp01, lerp, smoothstep } from '../math.js';
import { type GasSettings, HeatSolver } from './heat-solver.js';

/**
 * Bakes looping flames into one sheet: a solver of hot gas (`heat-solver.ts`) is fed by what burns, and its
 * heat is painted in the colours of a flame. Every step yields, for the caller to spread over its frames.
 */

/** Cells of the solver a frame spans, one world px each, the texels a side of a cell is painted with, and
 *  the sheet's columns and rows of frames. */
export interface FireSheetLayout {
  readonly width: number;
  readonly height: number;
  readonly texels: number;
  readonly columns: number;
  readonly rows: number;
}

export interface FireRun extends Pick<GasSettings, 'lift' | 'cooling'> {
  /** Frames of one loop, and the sheet's cell of the first. */
  readonly frames: number;
  readonly firstCell: number;
  /** The painted heat's gain, and how much a flame hides of what stands behind it. */
  readonly gain: number;
  readonly solid: number;
  /** Warm the gas for one step. */
  readonly feed: (solver: HeatSolver, step: number) => void;
}

/** Solver steps a frame stands for, steps before the first frame, and frames over which the run's tail
 *  fades into its head. */
const STEPS_PER_FRAME = 2;
const WARM_STEPS = 64;
const SEAM_FRAMES = 8;
const SWIRL = 0.3;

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

function cubicTaps(cells: number, texels: number): readonly CubicTap[] {
  return Array.from({ length: cells * texels }, (_, i) => {
    const at = (i + 0.5) / texels - 0.5;
    const cell = Math.floor(at);
    return { first: cell - 1, weights: cubicWeights(at - cell) };
  });
}

/** Blend the head's frame with the one that would have followed the run's last, `t` of the way back to it. */
function fadeSeam(head: Float32Array, tail: Float32Array, t: number): void {
  for (let i = 0; i < head.length; i++) head[i] = lerp(tail[i] ?? 0, head[i] ?? 0, t);
}

export class FireSheetPainter {
  /** The sheet, premultiplied. */
  readonly pixels: Uint8Array;
  private readonly frameW: number;
  private readonly frameH: number;
  private readonly sheetW: number;
  private readonly across: readonly CubicTap[];
  private readonly down: readonly CubicTap[];

  constructor(private readonly layout: FireSheetLayout) {
    const { width, height, texels, columns, rows } = layout;
    this.frameW = width * texels;
    this.frameH = height * texels;
    this.sheetW = columns * this.frameW;
    this.pixels = new Uint8Array(this.sheetW * rows * this.frameH * RGBA);
    this.across = cubicTaps(width, texels);
    this.down = cubicTaps(height, texels);
  }

  /** Paint one looping fire. */
  *burn(run: FireRun): Generator<undefined, void> {
    const { frames, firstCell, gain, solid } = run;
    const heats = yield* this.heatsOf(run);
    const colours = heatColours(solid);
    for (let i = 0; i < frames; i++) {
      const heat = heats[i];
      if (heat === undefined) continue;
      const tail = heats[frames + i];
      if (tail !== undefined) fadeSeam(heat, tail, (i + 0.5) / SEAM_FRAMES);
      this.paintHeat(firstCell + i, heat, gain, colours);
      yield;
    }
  }

  private *heatsOf({ frames, lift, cooling, feed }: FireRun): Generator<undefined, Float32Array[]> {
    const { width, height } = this.layout;
    const solver = new HeatSolver({ width, height, lift, cooling, swirl: SWIRL });
    const heats: Float32Array[] = [];
    const steps = WARM_STEPS + (frames + SEAM_FRAMES) * STEPS_PER_FRAME;
    for (let step = 1; step <= steps; step++) {
      feed(solver, step);
      solver.step();
      if (step > WARM_STEPS && (step - WARM_STEPS) % STEPS_PER_FRAME === 0) heats.push(solver.heat.slice());
      yield;
    }
    return heats;
  }

  private paintHeat(cell: number, heat: Float32Array, gain: number, colours: Uint8Array): void {
    const { frameW, frameH, sheetW, pixels } = this;
    const { width, height } = this.layout;
    const widened = new Float32Array(frameW * height);
    for (let y = 0; y < height; y++)
      this.across.forEach(({ first, weights }, x) => {
        let sum = 0;
        for (let k = 0; k < weights.length; k++) {
          const from = Math.min(width - 1, Math.max(0, first + k));
          sum += (weights[k] ?? 0) * (heat[y * width + from] ?? 0);
        }
        widened[y * frameW + x] = sum;
      });
    const origin = this.originOf(cell);
    this.down.forEach(({ first, weights }, y) => {
      const rowFade = borderFade(y, frameH);
      for (let x = 0; x < frameW; x++) {
        let sum = 0;
        for (let k = 0; k < weights.length; k++) {
          const from = Math.min(height - 1, Math.max(0, first + k));
          sum += (weights[k] ?? 0) * (widened[from * frameW + x] ?? 0);
        }
        const shown = clamp01(sum * gain * rowFade * borderFade(x, frameW));
        const colour = Math.round(shown * (HEAT_STEPS - 1)) * RGBA;
        const at = (origin + y * sheetW + x) * RGBA;
        for (let k = 0; k < RGBA; k++) pixels[at + k] = colours[colour + k] ?? 0;
      }
    });
  }

  /** A soft blot that fills its frame, `colour` premultiplied at its middle. */
  blot(cell: number, colour: readonly number[]): void {
    const { frameW, frameH, sheetW, pixels } = this;
    const origin = this.originOf(cell);
    for (let y = 0; y < frameH; y++)
      for (let x = 0; x < frameW; x++) {
        const dx = (2 * x + 1) / frameW - 1;
        const dy = (2 * y + 1) / frameH - 1;
        const dense = smoothstep(0, 1, 1 - Math.sqrt(dx * dx + dy * dy));
        const at = (origin + y * sheetW + x) * RGBA;
        colour.forEach((channel, k) => {
          pixels[at + k] = Math.round(channel * dense * BYTE);
        });
      }
  }

  /** The sheet's first texel of `cell`. */
  private originOf(cell: number): number {
    const row = Math.floor(cell / this.layout.columns);
    return row * this.frameH * this.sheetW + (cell % this.layout.columns) * this.frameW;
  }
}

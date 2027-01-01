/**
 * A small two-dimensional solver of hot gas on a square grid: heat rises, curls and cools. It bakes the
 * flames of a burning body once (`body-fire.ts`); nothing of it runs in the simulation.
 */

/** Cells at the border that hold still, so no step reads outside the grid. */
const RIM = 2;
/** Jacobi passes of one step, over-relaxed, each starting from the last step's pressure. */
const PRESSURE_PASSES = 8;
const OVER_RELAXATION = 1.6;
const DRAG = 0.985;
/** The share of the cooling that falls evenly, so faint heat dies out instead of thinning for ever. */
const EVEN_COOLING = 0.35;
/** Keeps the curl's direction finite in still gas. */
const STILL = 1e-4;

export interface GasSettings {
  readonly width: number;
  readonly height: number;
  /** Cells per step² a full heat gains upwards. */
  readonly lift: number;
  /** Heat lost per step at full heat. */
  readonly cooling: number;
  /** How strongly the gas curls back into the swirls the grid blurs away. */
  readonly swirl: number;
}

export class HeatSolver {
  heat: Float32Array<ArrayBuffer>;
  private u: Float32Array<ArrayBuffer>;
  private v: Float32Array<ArrayBuffer>;
  private nextHeat: Float32Array<ArrayBuffer>;
  private nextU: Float32Array<ArrayBuffer>;
  private nextV: Float32Array<ArrayBuffer>;
  private readonly pressure: Float32Array;
  private readonly divergence: Float32Array;
  private readonly curl: Float32Array;

  constructor(private readonly gas: GasSettings) {
    const cells = gas.width * gas.height;
    this.heat = new Float32Array(cells);
    this.u = new Float32Array(cells);
    this.v = new Float32Array(cells);
    this.nextHeat = new Float32Array(cells);
    this.nextU = new Float32Array(cells);
    this.nextV = new Float32Array(cells);
    this.pressure = new Float32Array(cells);
    this.divergence = new Float32Array(cells);
    this.curl = new Float32Array(cells);
  }

  /** Warm the disc of `radius` round (`x`, `y`) by up to `amount`, never past `most`, and push it sideways. */
  feed(x: number, y: number, radius: number, amount: number, most: number, push: number): void {
    const { width, height } = this.gas;
    const top = Math.max(RIM, Math.ceil(y - radius));
    const bottom = Math.min(height - 1 - RIM, Math.floor(y + radius));
    const left = Math.max(RIM, Math.ceil(x - radius));
    const right = Math.min(width - 1 - RIM, Math.floor(x + radius));
    for (let j = top; j <= bottom; j++)
      for (let i = left; i <= right; i++) {
        const near = 1 - ((i - x) ** 2 + (j - y) ** 2) / (radius * radius);
        if (near <= 0) continue;
        const at = j * width + i;
        this.heat[at] = Math.max(this.heat[at] ?? 0, Math.min(most, (this.heat[at] ?? 0) + amount * near));
        this.u[at] = (this.u[at] ?? 0) + push * near;
      }
  }

  step(): void {
    this.rise();
    this.keepVolume();
    this.carry();
  }

  /** Lift by heat, and the swirl that puts back what the carrying blurs. */
  private rise(): void {
    const { width, height, lift, swirl } = this.gas;
    const { u, v, heat, curl } = this;
    for (let y = 1; y < height - 1; y++)
      for (let x = 1; x < width - 1; x++) {
        const at = y * width + x;
        curl[at] = ((v[at + 1] ?? 0) - (v[at - 1] ?? 0) - (u[at + width] ?? 0) + (u[at - width] ?? 0)) / 2;
      }
    for (let y = RIM; y < height - RIM; y++)
      for (let x = RIM; x < width - RIM; x++) {
        const at = y * width + x;
        const spin = curl[at] ?? 0;
        const gx = Math.abs(curl[at + 1] ?? 0) - Math.abs(curl[at - 1] ?? 0);
        const gy = Math.abs(curl[at + width] ?? 0) - Math.abs(curl[at - width] ?? 0);
        const turn = (swirl * spin) / (Math.sqrt(gx * gx + gy * gy) + STILL);
        u[at] = ((u[at] ?? 0) + turn * gy) * DRAG;
        v[at] = ((v[at] ?? 0) - turn * gx - lift * (heat[at] ?? 0)) * DRAG;
      }
  }

  /** Take the part of the flow that would pile gas up or thin it out. */
  private keepVolume(): void {
    const { width, height } = this.gas;
    const { u, v, pressure: p, divergence } = this;
    for (let y = 1; y < height - 1; y++)
      for (let x = 1; x < width - 1; x++) {
        const at = y * width + x;
        divergence[at] =
          ((u[at + 1] ?? 0) - (u[at - 1] ?? 0) + (v[at + width] ?? 0) - (v[at - width] ?? 0)) / 2;
      }
    for (let pass = 0; pass < PRESSURE_PASSES; pass++)
      for (let y = 1; y < height - 1; y++)
        for (let x = 1; x < width - 1; x++) {
          const at = y * width + x;
          const held = p[at] ?? 0;
          const around = (p[at - 1] ?? 0) + (p[at + 1] ?? 0) + (p[at - width] ?? 0) + (p[at + width] ?? 0);
          p[at] = held + OVER_RELAXATION * ((around - (divergence[at] ?? 0)) / 4 - held);
        }
    for (let y = 1; y < height - 1; y++)
      for (let x = 1; x < width - 1; x++) {
        const at = y * width + x;
        u[at] = (u[at] ?? 0) - ((p[at + 1] ?? 0) - (p[at - 1] ?? 0)) / 2;
        v[at] = (v[at] ?? 0) - ((p[at + width] ?? 0) - (p[at - width] ?? 0)) / 2;
      }
  }

  /** Move heat and flow along the flow, and cool. */
  private carry(): void {
    const { width, height, cooling } = this.gas;
    const { u, v, heat, nextU, nextV, nextHeat } = this;
    const right = width - 1.5;
    const bottom = height - 1.5;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const at = y * width + x;
        const fromX = Math.min(right, Math.max(0.5, x - (u[at] ?? 0)));
        const fromY = Math.min(bottom, Math.max(0.5, y - (v[at] ?? 0)));
        const i = Math.floor(fromX);
        const j = Math.floor(fromY);
        const a = fromX - i;
        const b = fromY - j;
        const k = j * width + i;
        const w00 = (1 - a) * (1 - b);
        const w10 = a * (1 - b);
        const w01 = (1 - a) * b;
        const w11 = a * b;
        const below = k + width;
        nextU[at] =
          (u[k] ?? 0) * w00 + (u[k + 1] ?? 0) * w10 + (u[below] ?? 0) * w01 + (u[below + 1] ?? 0) * w11;
        nextV[at] =
          (v[k] ?? 0) * w00 + (v[k + 1] ?? 0) * w10 + (v[below] ?? 0) * w01 + (v[below + 1] ?? 0) * w11;
        const warm =
          (heat[k] ?? 0) * w00 +
          (heat[k + 1] ?? 0) * w10 +
          (heat[below] ?? 0) * w01 +
          (heat[below + 1] ?? 0) * w11;
        nextHeat[at] = Math.max(0, warm - cooling * (EVEN_COOLING + (1 - EVEN_COOLING) * warm));
      }
    this.u = nextU;
    this.nextU = u;
    this.v = nextV;
    this.nextV = v;
    this.heat = nextHeat;
    this.nextHeat = heat;
  }
}

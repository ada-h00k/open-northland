import { type Container, Graphics } from 'pixi.js';
import { type LightningPath, lightningPaths } from '../../data/effects/lightning-channel.js';
import { frac } from '../../data/effects/random.js';
import { LIGHTNING_FLASH_SECONDS } from '../../data/weather/climate.js';
import type { LightningStrike } from '../../data/weather/types.js';

/**
 * The visible bolt of a near strike: a channel from above the screen to the strike's ground point, built
 * by midpoint displacement, with thinner branches forking off it and branches of branches, a bright core
 * over a soft cool glow, added onto the picture while the flash lasts. Most strikes are far and only
 * light the sky. Drawn once per strike, then only faded. An OpenNorthland enhancement; shape constants
 * tuned by eye.
 */

/** Strikes farther than this (0..1) flash the sky without a visible bolt: about one strike in ten. */
const BOLT_MAX_DISTANCE = 0.3;
/** Halvings of the main channel (2^levels segments), and its first sideways displacement as a share of
 *  its length. */
const MAIN_LEVELS = 7;
const MAIN_DISPLACEMENT_SHARE = 0.18;
/** A branch fades out along its length over this many strokes. */
const BRANCH_FADE_STEPS = 4;
/** The bolt starts this far above the screen top, in screen heights, and leans at most this share of
 *  its height sideways. */
const BOLT_TOP = -0.1;
const BOLT_LEAN = 0.25;
/** Stroke layers from the widest glow to the core: width px per generation, colour, alpha. */
const STROKES = [
  { widths: [8, 4, 3], colour: 0x6f86ff, alpha: 0.08 },
  { widths: [3, 1.8, 1.4], colour: 0xa9bcff, alpha: 0.25 },
  { widths: [1.3, 0.9, 0.8], colour: 0xf2f6ff, alpha: 0.9 },
] as const;
/** Alpha of each branch generation relative to the main channel. */
const GENERATION_ALPHA: readonly number[] = [1, 0.6, 0.4];
/** The bolt shows brighter than the flash that carries it; at the visible limit it keeps this share. */
const BOLT_FLASH_GAIN = 1.3;
const BOLT_FAR_SHARE = 0.5;
const BOLT_SALT = 0x3b0a57;
const BOLT_ID_MIX = 0x2c1b3c6d;

/** The main channel and its branches for `strike` on a `screenW` by `screenH` screen; pure in its input. */
export function boltPaths(strike: LightningStrike, screenW: number, screenH: number): LightningPath[] {
  const seed = BOLT_SALT ^ Math.imul(strike.id, BOLT_ID_MIX);
  let k = 0;
  const draw = (): number => frac(seed, k++);
  const endX = strike.screenX * screenW;
  const endY = strike.screenY * screenH;
  const startY = BOLT_TOP * screenH;
  const length = endY - startY;
  const startX = endX + (draw() - 0.5) * 2 * BOLT_LEAN * length;
  return lightningPaths([startX, startY], [endX, endY], {
    displacement: MAIN_DISPLACEMENT_SHARE,
    levels: MAIN_LEVELS,
    branchReach: 1,
    draw,
  });
}

export class LightningBolt {
  private readonly graphics = new Graphics();
  private drawnId: number | null = null;
  private drawnW = 0;
  private drawnH = 0;

  constructor(parent: Container) {
    this.graphics.blendMode = 'add';
    this.graphics.visible = false;
    parent.addChild(this.graphics);
  }

  /** Show the flashing `strike` at `flash` brightness, moved by `shiftX`, `shiftY` px from where it struck. */
  update(
    strike: LightningStrike | null,
    flash: number,
    screenW: number,
    screenH: number,
    shiftX: number,
    shiftY: number,
  ): void {
    if (strike === null || strike.distance > BOLT_MAX_DISTANCE || flash <= 0) {
      this.graphics.visible = false;
      return;
    }
    if (strike.id !== this.drawnId || screenW !== this.drawnW || screenH !== this.drawnH) {
      this.draw(strike, screenW, screenH);
    }
    const nearness = 1 - strike.distance / BOLT_MAX_DISTANCE;
    this.graphics.alpha = Math.min(
      1,
      flash * BOLT_FLASH_GAIN * (BOLT_FAR_SHARE + (1 - BOLT_FAR_SHARE) * nearness),
    );
    this.graphics.position.set(shiftX, shiftY);
    this.graphics.visible = true;
  }

  destroy(): void {
    this.graphics.destroy();
  }

  private draw(strike: LightningStrike, screenW: number, screenH: number): void {
    this.drawnId = strike.id;
    this.drawnW = screenW;
    this.drawnH = screenH;
    const paths = boltPaths(strike, screenW, screenH);
    const g = this.graphics;
    g.clear();
    for (const layer of STROKES) {
      for (const path of paths) {
        const width = layer.widths[path.generation] ?? layer.widths[layer.widths.length - 1] ?? 1;
        const alpha = layer.alpha * (GENERATION_ALPHA[path.generation] ?? 0);
        // The main channel is drawn whole; a branch in steps that fade towards its tip.
        const steps = path.generation === 0 ? 1 : BRANCH_FADE_STEPS;
        const perStep = Math.ceil((path.points.length - 1) / steps);
        for (let s = 0; s < steps; s++) {
          const chunk = path.points.slice(s * perStep, (s + 1) * perStep + 1);
          const first = chunk[0];
          if (first === undefined || chunk.length < 2) continue;
          g.moveTo(first[0], first[1]);
          for (let i = 1; i < chunk.length; i++) {
            const point = chunk[i];
            if (point !== undefined) g.lineTo(point[0], point[1]);
          }
          g.stroke({
            width,
            color: layer.colour,
            alpha: alpha * (1 - s / steps),
            join: 'round',
            cap: 'round',
          });
        }
      }
    }
  }
}

/** The newest strike whose flash is still running. */
export function flashingStrike(
  strikes: readonly LightningStrike[],
  gameSeconds: number,
): LightningStrike | null {
  for (let i = strikes.length - 1; i >= 0; i--) {
    const strike = strikes[i];
    if (strike === undefined) continue;
    const age = gameSeconds - strike.atSeconds;
    if (age >= 0 && age <= LIGHTNING_FLASH_SECONDS) return strike;
  }
  return null;
}

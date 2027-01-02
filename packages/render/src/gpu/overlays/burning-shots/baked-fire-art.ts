import { Texture } from 'pixi.js';
import {
  BODY_FIRE_COLUMNS,
  BODY_FIRE_FRAME_H,
  BODY_FIRE_FRAME_W,
  BODY_FIRE_ROWS,
  bakeBodyFires,
  bakeRoofFires,
  ROOF_FIRE_COLUMNS,
  ROOF_FIRE_FRAME_H,
  ROOF_FIRE_FRAME_W,
  ROOF_FIRE_ROWS,
} from '../../../data/effects/index.js';
import { PaintedSheet, type SheetPainting } from '../../textures/painted-sheet.js';

/** What one frame spends on the bake, so the first fire of a game drops no frame. A machine that draws slowly
 *  spends a share of its long frames instead, or the fire would be over before its flames are there. A longer
 *  gap is a pause between two fires. */
const BAKE_MS_PER_FRAME = 5;
const BAKE_SHARE = 0.25;
const LONGEST_FRAME_MS = 400;

interface FireBake extends Omit<SheetPainting, 'pixels'> {
  readonly run: () => Generator<undefined, Uint8Array>;
}

/** The flames of burning bodies. */
export const BODY_FIRE_BAKE: FireBake = {
  run: bakeBodyFires,
  frameWidth: BODY_FIRE_FRAME_W,
  frameHeight: BODY_FIRE_FRAME_H,
  columns: BODY_FIRE_COLUMNS,
  rows: BODY_FIRE_ROWS,
};

/** The flames of burning buildings and vehicles. */
export const ROOF_FIRE_BAKE: FireBake = {
  run: bakeRoofFires,
  frameWidth: ROOF_FIRE_FRAME_W,
  frameHeight: ROOF_FIRE_FRAME_H,
  columns: ROOF_FIRE_COLUMNS,
  rows: ROOF_FIRE_ROWS,
};

/** A sheet of flames, baked over the frames after something first catches. */
export class BakedFireArt {
  private bake: Generator<undefined, Uint8Array> | undefined;
  private sheet: PaintedSheet | undefined;
  private bakedAt = Number.POSITIVE_INFINITY;

  constructor(private readonly of: FireBake) {}

  /** Whether the flames are there to draw; while they are not, each call bakes some more of them. */
  ready(): boolean {
    if (this.sheet !== undefined) return true;
    const { run, ...layout } = this.of;
    this.bake ??= run();
    const now = performance.now();
    const frameMs = now - this.bakedAt;
    const share = frameMs > LONGEST_FRAME_MS ? 0 : BAKE_SHARE * frameMs;
    const until = now + Math.max(BAKE_MS_PER_FRAME, share);
    this.bakedAt = now;
    do {
      const step = this.bake.next();
      if (step.done !== true) continue;
      const pixels = step.value;
      this.bake = undefined;
      this.sheet = new PaintedSheet(() => ({ ...layout, pixels }));
      return true;
    } while (performance.now() < until);
    return false;
  }

  cell(index: number): Texture {
    return this.sheet?.frame(index) ?? Texture.EMPTY;
  }

  destroy(): void {
    this.sheet?.destroy();
    this.sheet = undefined;
    this.bake = undefined;
  }
}

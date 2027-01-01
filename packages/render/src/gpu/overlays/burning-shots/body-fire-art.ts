import { Texture } from 'pixi.js';
import {
  BODY_FIRE_COLUMNS,
  BODY_FIRE_FRAME_H,
  BODY_FIRE_FRAME_W,
  BODY_FIRE_ROWS,
  bakeBodyFires,
} from '../../../data/effects/index.js';
import { PaintedSheet } from '../../textures/painted-sheet.js';

/** What one frame spends on the bake, so the first fire of a game drops no frame. */
const BAKE_MS_PER_FRAME = 5;

/** The flames of burning bodies, baked over the frames after the first body catches. */
export class BodyFireArt {
  private bake: ReturnType<typeof bakeBodyFires> | undefined;
  private sheet: PaintedSheet | undefined;

  /** Whether the flames are there to draw; while they are not, each call bakes some more of them. */
  ready(): boolean {
    if (this.sheet !== undefined) return true;
    this.bake ??= bakeBodyFires();
    const until = performance.now() + BAKE_MS_PER_FRAME;
    do {
      const step = this.bake.next();
      if (step.done !== true) continue;
      const pixels = step.value;
      this.bake = undefined;
      this.sheet = new PaintedSheet(() => ({
        pixels,
        frameWidth: BODY_FIRE_FRAME_W,
        frameHeight: BODY_FIRE_FRAME_H,
        columns: BODY_FIRE_COLUMNS,
        rows: BODY_FIRE_ROWS,
      }));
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

import { describe, expect, it } from 'vitest';
import {
  BODY_FIRE_COLUMNS,
  BODY_FIRE_FRAME_H,
  BODY_FIRE_FRAME_W,
  BODY_FIRE_FRAMES,
  BODY_FIRES,
  type BodyFire,
  bakeBodyFires,
  bodyFireCell,
} from '../../../src/data/effects/body-fire.js';

const RGBA = 4;

function bake(): Uint8Array {
  const run = bakeBodyFires();
  for (;;) {
    const step = run.next();
    if (step.done === true) return step.value;
  }
}

describe('the baked flames of a burning body', () => {
  const sheet = bake();
  const alphaAt = (cell: number, x: number, y: number): number => {
    const column = cell % BODY_FIRE_COLUMNS;
    const row = Math.floor(cell / BODY_FIRE_COLUMNS);
    const across = row * BODY_FIRE_FRAME_H + y;
    const at = (across * BODY_FIRE_COLUMNS + column) * BODY_FIRE_FRAME_W + x;
    return sheet[at * RGBA + 3] ?? 0;
  };
  const sum = (read: (x: number, y: number) => number): number => {
    let total = 0;
    for (let y = 0; y < BODY_FIRE_FRAME_H; y++)
      for (let x = 0; x < BODY_FIRE_FRAME_W; x++) total += read(x, y);
    return total;
  };
  const change = (fire: BodyFire, from: number, to: number): number => {
    const a = bodyFireCell(fire, from);
    const b = bodyFireCell(fire, to);
    return sum((x, y) => Math.abs(alphaAt(a, x, y) - alphaAt(b, x, y)));
  };

  it.each(BODY_FIRES)('burns %s in every frame and loops without a jump', (fire) => {
    const steps: number[] = [];
    for (let i = 0; i < BODY_FIRE_FRAMES; i++) {
      expect(sum((x, y) => alphaAt(bodyFireCell(fire, i), x, y))).toBeGreaterThan(0);
      if (i > 0) steps.push(change(fire, i - 1, i));
    }
    expect(change(fire, BODY_FIRE_FRAMES - 1, 0)).toBeLessThanOrEqual(Math.max(...steps) * 1.1);
  });

  it('leaves the border of a frame clear, so no flame bleeds into the next one', () => {
    const right = BODY_FIRE_FRAME_W - 1;
    const bottom = BODY_FIRE_FRAME_H - 1;
    const lit = BODY_FIRES.flatMap((fire) =>
      Array.from({ length: BODY_FIRE_FRAMES }, (_, i) => bodyFireCell(fire, i)),
    ).filter((cell) => {
      for (let x = 0; x <= right; x++) if (alphaAt(cell, x, 0) + alphaAt(cell, x, bottom) > 0) return true;
      for (let y = 0; y <= bottom; y++) if (alphaAt(cell, 0, y) + alphaAt(cell, right, y) > 0) return true;
      return false;
    });
    expect(lit).toEqual([]);
  });
});

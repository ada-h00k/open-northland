import type { Entity, SimEvent } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { BOLT_CRACK_GAP_S, BoltCracks } from '../../../src/data/weather/bolt-crack.js';

const view = { camera: { offsetX: 0, offsetY: 0, scale: 1 }, canvasW: 800, canvasH: 600 };
const bolt = (target: number, hx: number, hy: number): SimEvent => ({
  kind: 'lightningStruck',
  target: target as Entity,
  at: { hx, hy },
});

describe('BoltCracks', () => {
  it('cracks for the bolt nearest the middle of the view and shares one crack among close ones', () => {
    const cracks = new BoltCracks();
    const near = bolt(1, 12, 15);
    expect(cracks.take([bolt(2, 2, 2), near], view, 5)?.strikeId).toBe(1);
    expect(cracks.take([near], view, 5 + BOLT_CRACK_GAP_S / 2)).toBeNull();
    expect(cracks.take([near], view, 5 + 2 * BOLT_CRACK_GAP_S)?.strikeId).toBe(1);
    expect(cracks.take([bolt(3, 900, 900)], view, 50)).toBeNull();
  });
});

import type { Entity, SimEvent } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { BOLT_CRACK_GAP_S, BoltCracks } from '../../../src/data/weather/bolt-crack.js';
import { BOLT_SOUND_RATE, paintBoltSound } from '../../../src/data/weather/bolt-sound.js';

const view = { camera: { offsetX: 0, offsetY: 0, scale: 1 }, canvasW: 800, canvasH: 600 };
const bolt = (target: number, hx: number, hy: number): SimEvent => ({
  kind: 'lightningStruck',
  target: target as Entity,
  at: { hx, hy },
});

describe('paintBoltSound', () => {
  it('snaps at once, within full scale, and ends in silence', () => {
    const samples = paintBoltSound();
    const loudest = (part: Float32Array): number => part.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
    expect(loudest(samples.slice(0, 0.02 * BOLT_SOUND_RATE))).toBeGreaterThan(0.7);
    expect(loudest(samples)).toBeLessThanOrEqual(1);
    expect(Math.abs(samples.at(-1) ?? 1)).toBeLessThan(0.01);
  });
});

describe('BoltCracks', () => {
  it('cracks for the bolt nearest the middle of the view and shares one crack among close ones', () => {
    const cracks = new BoltCracks();
    const near = bolt(1, 12, 15);
    const alone = new BoltCracks().take([near], view, 5);
    expect(alone).not.toBeNull();
    expect(cracks.take([bolt(2, 2, 2), near], view, 5)).toEqual(alone);
    expect(cracks.take([near], view, 5 + BOLT_CRACK_GAP_S / 2)).toBeNull();
    expect(cracks.take([near], view, 5 + 2 * BOLT_CRACK_GAP_S)).toEqual(alone);
    expect(cracks.take([bolt(3, 900, 900)], view, 50)).toBeNull();
  });
});

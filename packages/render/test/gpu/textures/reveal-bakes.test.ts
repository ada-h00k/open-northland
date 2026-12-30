import { Texture } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { evictOldBakes, type RevealBake } from '../../../src/gpu/textures/reveal-bakes.js';

describe('evictOldBakes', () => {
  it('spares what this frame and the last one bound, however many sites stand at different progress', () => {
    const FRAME = 10;
    const bake = (stamp: number): RevealBake => ({ texture: new Texture(), stamp });
    const stale = [4, 8].map((threshold) => [threshold, bake(FRAME - 2)] as const);
    const live = [12, 16, 20, 24, 28].map((threshold) => [threshold, bake(FRAME - 1)] as const);
    const byThreshold = new Map([...stale, ...live, [32, bake(FRAME)] as const]);
    evictOldBakes(byThreshold, FRAME);
    expect([...byThreshold.keys()]).toEqual([12, 16, 20, 24, 28, 32]);
    expect(stale.every(([, old]) => old.texture.destroyed)).toBe(true);
  });
});

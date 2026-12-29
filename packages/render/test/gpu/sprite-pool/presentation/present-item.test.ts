import { describe, expect, it } from 'vitest';
import type { DrawItem } from '../../../../src/data/scene/index.js';
import {
  createPresentationTrack,
  presentItem,
} from '../../../../src/gpu/sprite-pool/presentation/present-item.js';

describe('presentItem - a thrown good on its launch tick', () => {
  const LAUNCH_TICK = 10;
  const missile: DrawItem = { kind: 'projectile', ref: 1, x: 100, y: 50, depth: 0, lift: 20 };

  function drawnAt(item: DrawItem, alpha: number): { x: number; y: number } {
    const track = createPresentationTrack('projectile');
    presentItem(track, item, LAUNCH_TICK, 0, undefined);
    presentItem(track, item, LAUNCH_TICK, alpha, undefined);
    return { x: track.motion.drawX, y: track.motion.drawY };
  }

  it('moves out of the hand from its first frame, where an arrow stands at its anchor', () => {
    const thrown = { ...missile, releasedFrom: { x: 60, y: 10 } };
    expect(drawnAt(thrown, 0)).toEqual({ x: 60, y: 10 });
    expect(drawnAt(thrown, 0.5)).toEqual({ x: 80, y: 20 });
    expect(drawnAt(thrown, 1)).toEqual({ x: 100, y: 30 });
    expect(drawnAt(missile, 0)).toEqual({ x: 100, y: 30 });
  });
});

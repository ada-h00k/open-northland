import { Container, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { STUN_STARS } from '../../../../src/data/effects/stun-stars.js';
import { StunStarLayer } from '../../../../src/gpu/overlays/body-effects/stun-star-layer.js';
import { drawnGeometry, snapshotOf } from '../../../support/fixtures.js';

const BODY = 7;
const DEPTH = 500;
const VIEW_ALL = { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 };
const frame = { x: 0, y: 0, width: 64, height: 32, offsetX: -30, offsetY: -19 };
const STAR_ART = { source: new TextureSource({ width: 256, height: 32 }), frameByTier: [frame, frame] };
const standing = drawnGeometry({ anchorOf: () => ({ x: 50, y: 80 }), depthOf: () => DEPTH });

describe('StunStarLayer', () => {
  it('turns the stars round a stunned head over and under the body without re-sorting the sprites', () => {
    const world = new Container();
    const layer = new StunStarLayer(world);
    layer.setGfx(STAR_ART);
    const snapshot = snapshotOf([
      { id: BODY, components: { CurrentAtomic: { effect: { kind: 'stunned' } } } },
    ]);
    const sides = new Set<number>();
    let depths: number[] | undefined;
    for (let renderTime = 0; renderTime < 24; renderTime += 2) {
      layer.draw({
        snapshot,
        walkers: [{ ref: BODY, marksGround: true }],
        drawn: standing,
        viewport: VIEW_ALL,
        renderTime,
      });
      const lit = world.children.filter((star) => star.alpha > 0);
      expect(lit).toHaveLength(STUN_STARS);
      for (const star of lit) sides.add(Math.sign(star.zIndex - DEPTH));
      depths ??= world.children.map((star) => star.zIndex);
      expect(world.children.map((star) => star.zIndex)).toEqual(depths);
    }
    expect([...sides].sort()).toEqual([-1, 1]);
    layer.destroy();
  });
});

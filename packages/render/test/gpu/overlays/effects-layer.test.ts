import type { Entity, SimEvent } from '@open-northland/sim';
import { Container, type Sprite, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import {
  BONES_LIFETIME_TICKS,
  boneAlpha,
  foldWreckMarks,
  WRECK_LIFETIME_TICKS,
} from '../../../src/data/effects/index.js';
import { halfCellToScreenX, halfCellToScreenY } from '../../../src/data/projection/index.js';
import { CombatEffectsLayer, type GroundMarksFrame } from '../../../src/gpu/overlays/effects-layer.js';
import { FallingSkeletons } from '../../../src/gpu/overlays/falling-skeletons.js';
import { TextureCache } from '../../../src/gpu/textures/texture-cache.js';
import { cameraViewport, makeElevationField } from '../../../src/index.js';
import { snapshotOf } from '../../support/fixtures.js';

const wrecked = (ruins: { hx: number; hy: number }[], entity = 9): SimEvent => ({
  kind: 'vehicleDestroyed',
  entity: entity as Entity,
  player: 0,
  vehicleType: 5,
  tribe: 1,
  cause: 'destroyed',
  at: { hx: 6, hy: 6 },
  ruins,
});

const pile = (id: number, tick: number) => ({ id, components: { BonePile: { hx: 8, hy: 10, tick } } });

describe('wreck debris', () => {
  it('leaves one debris mark per ruin node and none for a ruinless removal', () => {
    const ruins = [
      { hx: 6, hy: 6 },
      { hx: 7, hy: 6 },
      { hx: 6, hy: 7 },
    ];
    const marks = foldWreckMarks([], [wrecked(ruins), wrecked([])], 3);
    expect(marks.map(({ hx, hy }) => ({ hx, hy }))).toEqual(ruins);
    expect(new Set(marks.map((e) => e.seed)).size).toBe(3);
    expect(foldWreckMarks(marks, [], WRECK_LIFETIME_TICKS + 2)).toHaveLength(3);
    expect(foldWreckMarks(marks, [], WRECK_LIFETIME_TICKS + 3)).toEqual([]);
  });
});

describe('bone piles', () => {
  it('lie whole, then fade slowly when bones fade, and stay whole for good otherwise', () => {
    expect(boneAlpha(0, true)).toBe(1);
    expect(boneAlpha(BONES_LIFETIME_TICKS / 3, true)).toBe(1);
    expect(boneAlpha((BONES_LIFETIME_TICKS * 2) / 3, true)).toBeCloseTo(0.5);
    expect(boneAlpha(BONES_LIFETIME_TICKS, true)).toBe(0);
    expect(boneAlpha(BONES_LIFETIME_TICKS * 100, false)).toBe(1);
  });

  const flat = makeElevationField(undefined, 0, 0);
  const viewport = cameraViewport({ offsetX: 400, offsetY: 300, scale: 1 }, 800, 600, 512);

  it('draws the saved piles of the snapshot and retires a faded one', () => {
    const layer = new CombatEffectsLayer();
    const snapshot = snapshotOf([pile(2, 0)]);
    layer.draw({ snapshot, elevation: flat, viewport, renderTime: 0 });
    const node = layer.groundContainer.children[0];
    expect(node?.alpha).toBe(1);
    layer.draw({ snapshot, elevation: flat, viewport, renderTime: BONES_LIFETIME_TICKS });
    expect(node?.destroyed).toBe(true);
    expect(layer.groundContainer.children).toHaveLength(0);
    layer.setBonesFade(false);
    layer.draw({ snapshot, elevation: flat, viewport, renderTime: BONES_LIFETIME_TICKS * 10 });
    expect(layer.groundContainer.children[0]?.alpha).toBe(1);
    layer.destroy();
  });

  it('shows a pile on explored ground and hides it on unexplored ground', () => {
    const layer = new CombatEffectsLayer();
    const snapshot = snapshotOf([pile(2, 0)]);
    let explored = false;
    const frame = { snapshot, elevation: flat, viewport, renderTime: 1, fogExplored: () => explored };
    layer.draw(frame);
    expect(layer.groundContainer.children).toHaveLength(0);
    explored = true;
    layer.draw(frame);
    expect(layer.groundContainer.children).toHaveLength(1);
    layer.destroy();
  });

  describe('of a fresh death', () => {
    const FALL_TICKS = 3;
    const DEATH = 50;
    const atlas = new TextureSource({ width: 256, height: 256 });
    /** Clip `look`'s frames, each at its own place in the atlas: `x` tells the tick, `y` the clip. */
    const clipOf = (look: number) => {
      const frames = Array.from({ length: FALL_TICKS }, (_, tick) => ({
        bobId: tick,
        x: tick * 10,
        y: look * 40,
        width: 8,
        height: 30,
        offsetX: -4 - tick,
        offsetY: -28,
      }));
      return { frames, shadowFrames: frames };
    };
    const staged = (scale = 1) => {
      const sprites = new Container();
      const textures = new TextureCache();
      const layer = new CombatEffectsLayer(new FallingSkeletons(sprites, textures));
      const clips = [clipOf(0), clipOf(1)];
      const falling = { source: atlas, shadowSource: atlas, clips };
      const frames = clips.map((clip) => clip.frames[FALL_TICKS - 1]).filter((f) => f !== undefined);
      layer.setBonesGfx({ source: atlas, frames, scale, textures, falling });
      const draw = (age: number, over: Partial<GroundMarksFrame> = {}, id = 2) => {
        const snapshot = snapshotOf([pile(id, DEATH)]);
        layer.draw({ snapshot, elevation: flat, viewport, renderTime: DEATH + age, ...over });
        const [shadow, bones] = sprites.children as Sprite[];
        return { pile: layer.groundContainer.children[0]?.alpha ?? 0, shadow, bones };
      };
      return { layer, sprites, draw };
    };

    it('shows its skeleton fall among the fighters a frame a tick, then the pile it rests as', () => {
      const { layer, draw } = staged();
      for (const [age, tick] of [
        [0, 0],
        [1.5, 1],
        [FALL_TICKS - 0.01, 2],
      ] as const) {
        const { pile: laid, shadow, bones } = draw(age);
        expect(bones?.texture.frame.x, `age ${age}`).toBe(tick * 10);
        expect(bones?.x).toBe(halfCellToScreenX(8, 10) - 4 - tick);
        expect(bones?.y).toBe(halfCellToScreenY(10) - 28);
        expect(shadow?.zIndex).toBeLessThan(bones?.zIndex ?? 0);
        // Too faint to see, yet laid, so blood lands on it.
        expect(laid).toBeGreaterThan(0);
        expect(laid).toBeLessThan(1 / 255);
      }
      expect(draw(FALL_TICKS)).toEqual({ pile: 1, shadow: undefined, bones: undefined });
      layer.destroy();
    });

    it('falls into the look and the size its pile rests in', () => {
      const { layer, draw } = staged(2);
      for (const id of [2, 3]) {
        const { bones } = draw(FALL_TICKS - 1, {}, id);
        const falling = { frame: bones?.texture.frame.clone(), width: bones?.width, x: bones?.x };
        draw(FALL_TICKS, {}, id);
        const node = layer.groundContainer.children[0];
        const resting = node?.children[0] as Sprite;
        expect(falling.frame).toEqual(resting.texture.frame);
        expect(falling.width).toBe(resting.width);
        expect(falling.x).toBe((node?.x ?? 0) + resting.x);
      }
      layer.destroy();
    });

    it('lies there at once on ground nobody watches, and shows nothing on unexplored ground', () => {
      const { layer, sprites, draw } = staged();
      expect(draw(1, { fogExplored: () => true, fogVisible: () => false }).pile).toBe(1);
      expect(sprites.children).toHaveLength(0);
      expect(draw(1, { fogExplored: () => false, fogVisible: () => false }).pile).toBe(0);
      expect(sprites.children).toHaveLength(0);
      layer.destroy();
    });

    it('drops the skeleton with a pile that leaves the picture', () => {
      const { layer, sprites, draw } = staged();
      draw(1);
      draw(1, { snapshot: snapshotOf([]) });
      expect(sprites.children).toHaveLength(0);
      layer.destroy();
    });
  });
});

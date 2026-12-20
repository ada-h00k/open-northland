import { describe, expect, it } from 'vitest';
import {
  BURST_TICKS,
  burstPose,
  flameFrame,
  GROUND_FIRE_FLAMES,
  groundFireFlame,
  groundFireStrength,
} from '../../../src/data/effects/burning-shots.js';
import { TILE_HALF_H, TILE_HALF_W } from '../../../src/data/projection/index.js';

const FIRE_TICKS = 60;
const FLAME_LOOP = 24;

describe('burning shot looks', () => {
  it('a ground fire flares up, burns at full height and is out by its last tick', () => {
    expect(groundFireStrength(0, FIRE_TICKS)).toBe(0);
    expect(groundFireStrength(FIRE_TICKS / 2, FIRE_TICKS / 2)).toBe(1);
    expect(groundFireStrength(FIRE_TICKS, 0)).toBe(0);
    const dying = groundFireStrength(FIRE_TICKS - 4, 4);
    expect(dying).toBeGreaterThan(0);
    expect(dying).toBeLessThan(1);
  });

  it('a ground fire stands on its landing point and the six points round it', () => {
    const flame = { x: 0, y: 0, scale: 0 };
    const sides = new Set<string>();
    for (let i = 0; i < GROUND_FIRE_FLAMES; i++) {
      groundFireFlame(7, i, flame);
      expect(Math.abs(flame.x)).toBeLessThan(TILE_HALF_W * 1.5);
      expect(Math.abs(flame.y)).toBeLessThan(TILE_HALF_H);
      sides.add(
        `${Math.sign(Math.round(flame.x / TILE_HALF_W))},${Math.sign(Math.round(flame.y / TILE_HALF_H))}`,
      );
    }
    groundFireFlame(7, 0, flame);
    expect(flame).toEqual({ x: 0, y: 0, scale: 1 });
    expect(sides.size).toBeGreaterThanOrEqual(3);
  });

  it('a fireball swells and is gone when its time is up', () => {
    const pose = { scale: 0, alpha: 0 };
    const young = burstPose(0, pose).scale;
    expect(burstPose(BURST_TICKS / 2, pose).scale).toBeGreaterThan(young);
    expect(burstPose(BURST_TICKS, pose).alpha).toBe(0);
  });

  it('a flame loop stays inside its frames for any seed and clock', () => {
    for (const time of [-3.5, 0, 17.25, 9000]) {
      const frame = flameFrame(time * 31, time, FLAME_LOOP);
      expect(frame).toBeGreaterThanOrEqual(0);
      expect(frame).toBeLessThan(FLAME_LOOP);
    }
  });
});

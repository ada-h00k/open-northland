import { describe, expect, it } from 'vitest';
import { paintPlayerRange, synthesizePlayerSource } from '../src/player-palette.js';
import { solidPalette as solid } from './fixtures/palette.js';

/**
 * Player-colour maths over synthetic palettes: the tone synthesiser (hue changes, greys stay neutral,
 * shade darkens or lifts, entries outside the team ranges untouched) and the slot table.
 */

/** Colour ranges 1, 2, 14 and 15 of a `playerNN.pcx`, the team colour. */
const TEAM_INDICES = (i: number): boolean => (i >= 16 && i < 48) || i >= 224;

describe('synthesizePlayerSource', () => {
  it('tones the team ranges while keeping saturation/value; leaves the rest untouched', () => {
    const ref = solid(255, 0, 0); // pure red everywhere (hue 0, s=1, v=1)
    const out = synthesizePlayerSource(ref, { hue: 240 }); // team ranges → pure blue
    for (let i = 0; i < 256; i++) {
      const o = i * 3;
      if (TEAM_INDICES(i)) {
        expect([out[o], out[o + 1], out[o + 2]]).toEqual([0, 0, 255]);
      } else {
        expect([out[o], out[o + 1], out[o + 2]]).toEqual([255, 0, 0]); // outside the ramp unchanged
      }
    }
  });

  it('tones the emblem range by its own tone when one is named', () => {
    const ref = solid(255, 0, 0);
    const out = synthesizePlayerSource(ref, { hue: 240, emblem: { hue: 120 } });
    const at = (i: number): number[] => [out[i * 3] ?? 0, out[i * 3 + 1] ?? 0, out[i * 3 + 2] ?? 0];
    for (let i = 0; i < 256; i++) {
      if (TEAM_INDICES(i)) expect(at(i)).toEqual([0, 0, 255]);
      else if (i >= 64 && i < 80) expect(at(i)).toEqual([0, 255, 0]);
      else expect(at(i)).toEqual([255, 0, 0]);
    }
  });
});

describe('paintPlayerRange', () => {
  it('paints the named range in the colour of the player, shade for shade, and nothing else', () => {
    const player = solid(0, 0, 0);
    for (let shade = 0; shade < 16; shade++) player.set([shade, 0, 200], (32 + shade) * 3);
    const out = paintPlayerRange(solid(255, 0, 0), player, 4);
    for (let i = 0; i < 256; i++) {
      const painted = i >= 64 && i < 80;
      expect([...out.subarray(i * 3, i * 3 + 3)]).toEqual(painted ? [i - 64, 0, 200] : [255, 0, 0]);
    }
  });
});

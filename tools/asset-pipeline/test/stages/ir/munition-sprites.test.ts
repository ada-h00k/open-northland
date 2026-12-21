import { ParticleGfx } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { withMunitionSprites } from '../../../src/stages/ir/munition-sprites.js';

const ARROW_MUNITION = 1;
const JAVELIN_MUNITION = 4;
const ARROW_SLOT = 2;
const HEADINGS = 32;

const arrow = ParticleGfx.parse({
  index: ARROW_SLOT,
  name: 'arrow',
  frames: [{ valency: 0, bobIds: [0] }],
  loop: true,
  valencyIsDirection: true,
  munitionType: ARROW_MUNITION,
});
const sprite = (munitionType: number, frames = HEADINGS, spin = 1) => ({
  name: 'javelin',
  munitionType,
  palette: 'munition_javelin',
  bmd: 'data/engine2d/bin/bobs/munition_javelin.bmd',
  frames,
  spin,
});

describe('withMunitionSprites', () => {
  it("appends a pack-drawn missile as a directional particle after the pack's own slots", () => {
    const out = withMunitionSprites([arrow], [sprite(JAVELIN_MUNITION)]);
    expect(out[0]).toEqual(arrow);
    expect(out[1]).toMatchObject({
      index: ARROW_SLOT + 1,
      bmd: 'data/engine2d/bin/bobs/munition_javelin.bmd',
      paletteName: 'munition_javelin',
      valencyIsDirection: true,
      munitionType: JAVELIN_MUNITION,
    });
    expect(out[1]?.frames).toHaveLength(HEADINGS);
    expect(out[1]?.frames[8]).toEqual({ valency: 8, bobIds: [8] });
  });

  it('gives each heading of a spinning missile its run of spin frames', () => {
    const out = withMunitionSprites([arrow], [sprite(JAVELIN_MUNITION, 4, 8)]);
    expect(out[1]?.frames).toHaveLength(4);
    expect(out[1]?.frames[2]).toEqual({ valency: 2, bobIds: [16, 17, 18, 19, 20, 21, 22, 23] });
  });

  it("keeps the pack's own particle for a munition type it already draws", () => {
    expect(withMunitionSprites([arrow], [sprite(ARROW_MUNITION)])).toEqual([arrow]);
  });
});

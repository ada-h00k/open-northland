import { describe, expect, it } from 'vitest';
import { extractMunitionGraphics, extractMunitionSprites, parseIniSections } from '../../../src/ini.js';

const SRC = { file: 'rules/particles/munitions.ini' };
const JAVELIN =
  '[munition]\nname "javelin"\nmunitiontype 4\npalette "Munition_Javelin"\nbobmanager "data\\engine2d\\bin\\bobs\\munition_javelin.bmd"\nframes 32\n';

const AXE =
  '[munition]\nname "throwing_axe"\nmunitiontype 5\npalette "Munition_Axe"\nbobmanager "munition_axe.bmd"\nframes 4\nspin 8\n';

const sprites = (text: string) => extractMunitionSprites(parseIniSections(text), SRC);

describe('extractMunitionSprites', () => {
  it('reads a missile as its munition type, palette, bob set and heading count', () => {
    expect(sprites(JAVELIN)).toEqual([
      {
        name: 'javelin',
        munitionType: 4,
        palette: 'munition_javelin',
        bmd: 'data/engine2d/bin/bobs/munition_javelin.bmd',
        frames: 32,
        spin: 1,
      },
    ]);
  });

  it('reads the spin frames each heading owns', () => {
    expect(sprites(AXE)).toEqual([expect.objectContaining({ munitionType: 5, frames: 4, spin: 8 })]);
  });

  it('binds the bob set to its palette for the atlas', () => {
    expect(extractMunitionGraphics(parseIniSections(JAVELIN))).toEqual([
      expect.objectContaining({
        bmd: 'data/engine2d/bin/bobs/munition_javelin.bmd',
        paletteName: 'munition_javelin',
      }),
    ]);
  });

  it.each([
    ['a missing bob manager', '[munition]\nname "a"\nmunitiontype 4\npalette "p"\nframes 32\n'],
    ['no munition type', '[munition]\nname "a"\npalette "p"\nbobmanager "a.bmd"\nframes 32\n'],
    ['no frames', '[munition]\nname "a"\nmunitiontype 4\npalette "p"\nbobmanager "a.bmd"\n'],
    ['a munition type drawn twice', `${JAVELIN}${JAVELIN}`],
    ['a spin of no frames', `${JAVELIN}spin 0\n`],
  ])('rejects %s', (_case, text) => {
    expect(() => sprites(text)).toThrow(/malformed munition sprites/);
  });
});

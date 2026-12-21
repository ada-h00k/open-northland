import type { BmdPaletteBinding } from '../bindings/bmd-palette.js';
import type { RuleSection } from '../grammar.js';
import { normalizeAssetPath, normalizePaletteName, type SourceRef } from '../ir-fields.js';
import { getInt, getStr } from '../props.js';

const MUNITION_SECTION = 'munition';
/** The optional list of flying sprites a pack draws for the missiles the engine adds. */
export const MUNITION_SPRITES_INI = 'rules/particles/munitions.ini';

/** One `[munition]` record of `rules/particles/munitions.ini`: the flying sprite a pack draws for a
 *  missile the engine adds. Its bob set holds `frames` headings: heading 0 points down the screen and the
 *  headings turn counter-clockwise, as the pack's arrow does. Each heading owns `spin` bobs, heading `h`
 *  the ids `h * spin` to `h * spin + spin - 1`, one turn of a missile that spins in flight; `spin`
 *  defaults to 1, a missile that flies still. */
export interface MunitionSprite {
  readonly name: string;
  readonly munitionType: number;
  readonly palette: string;
  readonly bmd: string;
  readonly frames: number;
  readonly spin: number;
}

const STILL = 1;

export function extractMunitionSprites(sections: readonly RuleSection[], src: SourceRef): MunitionSprite[] {
  const problems: string[] = [];
  const sprites: MunitionSprite[] = [];
  for (const [at, sec] of sections.entries()) {
    if (sec.name !== MUNITION_SECTION) continue;
    const name = getStr(sec, 'name');
    const munitionType = getInt(sec, 'munitiontype');
    const palette = getStr(sec, 'palette');
    const bmd = getStr(sec, 'bobmanager');
    const frames = getInt(sec, 'frames');
    const spin = getInt(sec, 'spin') ?? STILL;
    if (name === undefined || palette === undefined || bmd === undefined) {
      problems.push(`record ${at} lacks a name, a palette or a bob manager`);
    } else if (munitionType === undefined || munitionType <= 0) {
      problems.push(`munition "${name}" names no munition type`);
    } else if (frames === undefined || frames <= 0) {
      problems.push(`munition "${name}" lists no frames`);
    } else if (spin <= 0) {
      problems.push(`munition "${name}" spins through no frames`);
    } else if (sprites.some((sprite) => sprite.munitionType === munitionType)) {
      problems.push(`munition type ${munitionType} is drawn twice`);
    } else {
      sprites.push({
        name,
        munitionType,
        palette: normalizePaletteName(palette),
        bmd: normalizeAssetPath(bmd),
        frames,
        spin,
      });
    }
  }
  if (problems.length > 0)
    throw new Error(`ini: malformed munition sprites in ${src.file}:\n  ${problems.join('\n  ')}`);
  return sprites;
}

/** The `(bmd, palette)` atlases the munition records draw from. */
export function extractMunitionGraphics(sections: readonly RuleSection[]): BmdPaletteBinding[] {
  return extractMunitionSprites(sections, { file: MUNITION_SPRITES_INI }).map(({ bmd, palette }) => ({
    bmd,
    shadowBmd: undefined,
    paletteName: palette,
    tribeId: undefined,
    jobId: undefined,
  }));
}

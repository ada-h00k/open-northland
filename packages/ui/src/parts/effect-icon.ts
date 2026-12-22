import { GLYPH } from '../icons.js';

const glyph = (shapes: string): string =>
  `<svg aria-hidden="true" class="on-glyph" viewBox="0 0 24 24">${shapes}</svg>`;

/** The line glyph of each state acting on a person, drawn small on a wax seal: few strokes, no detail
 *  under two units. */
const EFFECT_GLYPHS = {
  /* A crystal of ice with its facets. */
  frozen: glyph('<path d="M12 2.5 19.5 8v8.5L12 21.5 4.5 16.5V8ZM12 11.5V21.5M4.5 8 12 11.5 19.5 8"/>'),
  /* Stars before the eyes. */
  stunned: glyph(
    '<path fill="currentColor" d="M9.5 6.5 11.5 12l5.5 2-5.5 2-2 5.5-2-5.5L2 14l5.5-2Z"/><path d="M18.5 2.5v6M15.5 5.5h6"/>',
  ),
  starving: GLYPH.bowl,
  /* The moon with a sleeper's Z. */
  spent: glyph('<path d="M11 4a8.5 8.5 0 1 0 9.5 11.5A7.5 7.5 0 0 1 11 4ZM15.5 4H21l-5.5 6H21"/>'),
  tired: glyph('<path d="M13 3.5a9 9 0 1 0 8 12.5A8 8 0 0 1 13 3.5Z"/>'),
  chilled: glyph('<path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8M9 4l3 2.5L15 4M9 20l3-2.5 3 2.5"/>'),
  /* The holy fire gone out. */
  faithless: glyph(
    '<path d="M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-6 1-9.5ZM3.5 4.5l17 16"/>',
  ),
  blessed: GLYPH.flame,
  relief: GLYPH.mug,
  /* A blade with a snowflake at its point. */
  frostBlows: glyph(
    '<path d="M14 10 5.5 18.5M4 14.5 9.5 20M3 21l2.5-2.5M18 2.5v8M14.5 4.5l7 4M21.5 4.5l-7 4"/>',
  ),
  needsNothing: GLYPH.infinity,
  unharmable: GLYPH.armor,
  /* A ball on a chain. */
  slow: glyph(
    '<circle fill="currentColor" cx="15.5" cy="15.5" r="5"/><circle cx="8.8" cy="8.8" r="2"/><path d="M7 7 3.5 3.5"/>',
  ),
  fast: glyph('<path d="m4 5 7 7-7 7M12.5 5l7 7-7 7"/>'),
  /* A star of experience struck out. */
  noExperience: glyph(
    '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9ZM3.5 3.5l17 17"/>',
  ),
  shoesLast: GLYPH.boot,
  /* A seedling. */
  ageless: glyph(
    '<path d="M12 21v-9.5M12 11.5C12 7 9 4.5 4 4.5c0 4.5 3 7 8 7ZM12 14.5c0-3.5 3-5.5 8-5.5 0 4-3 5.5-8 5.5Z"/>',
  ),
} as const;

export type EffectIcon = keyof typeof EFFECT_GLYPHS;

export function effectIconMarkup(icon: EffectIcon): string {
  return EFFECT_GLYPHS[icon];
}

import { GLYPH } from '../icons.js';

function glyph(shapes: string): string {
  return `<svg aria-hidden="true" class="on-glyph" viewBox="0 0 24 24">${shapes}</svg>`;
}

/** The line glyphs of the states acting on a person, in the hand of the HUD's other glyphs. */
export const EFFECT_GLYPH = {
  /* Icicles. */
  frozen: glyph('<path d="M2.5 4h19M4.5 4 7 13 9.5 4M9.5 4 12 21l2.5-17M14.5 4 17 15l2.5-11"/>'),
  /* A lightning bolt. */
  shocked: glyph('<path d="M13.5 2.5 5 13.5h6l-1.5 8L19 10h-6.5Z"/>'),
  /* A dizzy spiral under a star. */
  stunned: glyph(
    '<path d="M10.5 13a2 2 0 0 1 4 0 4.2 4.2 0 0 1-8.4 0 6.5 6.5 0 0 1 13 0 8.5 8.5 0 0 1-8.5 8.5M5 2.5v5M2.5 5h5"/>',
  ),
  /* A skull. */
  poisoned: glyph(
    '<path d="M12 3a8 8 0 0 0-8 8c0 2.8 1.5 4.6 3.5 5.8V21h9v-4.2c2-1.2 3.5-3 3.5-5.8a8 8 0 0 0-8-8ZM8.7 11.5v.5M15.3 11.5v.5M12 17.5V21"/>',
  ),
  /* A man with his head in flames. */
  ablaze: glyph(
    '<path d="M12 1.5c.7 2.7 4 3.9 4 6.9a4 4 0 0 1-8 0c0-1.6.9-2.7 1.6-3.4.1 1.4.7 2.1 1.4 2.1 0-2-.2-3.7 1-5.6Z"/><circle cx="12" cy="14.5" r="2.5"/><path d="M5.5 22c.6-3.2 3.2-4.3 6.5-4.3s5.9 1.1 6.5 4.3"/>',
  ),
  /* A flame. */
  burning: glyph(
    '<path d="M12 2.5c1 4.5 7 6.5 7 12a7 7 0 0 1-14 0c0-2.8 1.5-4.8 2.8-6 0 2.5 1.2 3.8 2.5 3.8 0-3.5-.5-6.5 1.7-9.8Z"/>',
  ),
  /* A fish picked to the bone. */
  starving: glyph(
    '<path d="M8 7.5C4.5 8 2.5 12 2.5 12s2 4 5.5 4.5ZM8 12h10M11 8.5v7M14.5 9.5v5M18 12l3.5-3.5v7Z"/>',
  ),
  /* Drops of sweat. */
  spent: glyph(
    '<path d="M9 3.5c3.3 4.5 5 7.2 5 9.9a5 5 0 0 1-10 0c0-2.7 1.7-5.4 5-9.9ZM18 11.5c1.7 2.4 2.5 3.7 2.5 5.1a2.5 2.5 0 0 1-5 0c0-1.4.8-2.7 2.5-5.1Z"/>',
  ),
  /* A blade sinking. */
  weakened: glyph(
    '<path d="M7 2.5 9.5 6v9h-5V6ZM2.5 15h9M7 15v6.5M14.5 8.5 18 12l3.5-3.5M14.5 14.5 18 18l3.5-3.5"/>',
  ),
  /* The moon and a snore. */
  tired: glyph('<path d="M11 4a8.5 8.5 0 1 0 9.5 11.5A7.5 7.5 0 0 1 11 4ZM15.5 4H21l-5.5 6H21"/>'),
  /* A snowflake. */
  chilled: glyph('<path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8M9 4l3 2.5L15 4M9 20l3-2.5 3 2.5"/>'),
  /* A gust blowing grains of sand off a dune. */
  sandBlown: glyph(
    '<path d="M2.5 10H16a3.8 3.8 0 1 0-3.8-3.8M2 21.5C6.5 15 11 15 14.5 19c2.5 2.8 5 2.8 7.5 2.5M19.5 14.5h.1M15.5 14h.1"/>',
  ),
  /* A candle gone out. */
  faithless: glyph('<path d="M8.5 12.5h7V21h-7ZM5 21h14M12 12.5V10M12 7.5c-2.5-1.7 2.5-3 0-5"/>'),
  /* A hooded cloak with nobody's face in it. */
  hidden: glyph(
    '<path d="M12 2.5c-3.7 0-6 2.8-6 6.5 0 3-1.5 7-3.5 12h19c-2-5-3.5-9-3.5-12 0-3.7-2.3-6.5-6-6.5ZM12 6c-2 0-3.3 1.5-3.3 3.7S10.2 14 12 14s3.3-2.1 3.3-4.3S14 6 12 6ZM12 14v7"/>',
  ),
  /* A blade and the flash of its blow. */
  ambush: glyph(
    '<path d="M7 2.5 9.5 6v9h-5V6ZM2.5 15h9M7 15v6.5M17.5 4v3.5M17.5 13v3.5M12.8 10.2h2.5M19.7 10.2h2M14.3 7l1.5 1.5M20.7 7l-1.5 1.5M14.3 13.5l1.5-1.5M20.7 13.5l-1.5-1.5"/>',
  ),
  /* A sun. */
  blessed: glyph(
    '<circle cx="12" cy="12" r="4"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/>',
  ),
  /* Two hands held over a head. */
  cared: glyph(
    '<path d="M12 3.5c-4.5 0-8 3-9 7.5M12 3.5c4.5 0 8 3 9 7.5M3 11l3-.5M21 11l-3-.5"/><circle cx="12" cy="12" r="3"/><path d="M5.5 21c.6-3.4 3.2-5 6.5-5s5.9 1.6 6.5 5"/>',
  ),
  /* A blade rising. */
  raging: glyph(
    '<path d="M7 2.5 9.5 6v9h-5V6ZM2.5 15h9M7 15v6.5M14.5 9.5 18 6l3.5 3.5M14.5 15.5 18 12l3.5 3.5"/>',
  ),
  /* An arrow flying past a bent body. */
  agile: glyph(
    '<circle cx="8" cy="5" r="2.5"/><path d="M9.5 9.5C5 12 5 16 8 21M12 18.5 21 9.5M15.5 9.5H21V15"/>',
  ),
  /* Two strides forward. */
  hastened: glyph('<path d="m4 5 7 7-7 7M12.5 5l7 7-7 7"/>'),
  /* A flask with a healing cross. */
  potionMending: glyph(
    '<path d="M9.5 2.5h5M10.5 2.5v6L5 18.4a2.1 2.1 0 0 0 1.8 3.1h10.4a2.1 2.1 0 0 0 1.8-3.1L13.5 8.5v-6M12 12.5v5.5M9.3 15.2h5.4"/>',
  ),
  /* A healing cross. */
  mending: glyph('<path d="M9 3.5h6V9h5.5v6H15v5.5H9V15H3.5V9H9Z"/>'),
  /* A foaming tankard. */
  relief: glyph(
    '<path d="M5 10v11h10.5V10M15.5 12.5H18a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2.5M5 10a2.3 2.3 0 0 1 .5-4.5 3.2 3.2 0 0 1 5.7-1.5 2.8 2.8 0 0 1 4.3 2.5A1.8 1.8 0 0 1 15.5 10ZM8.5 13.5v4M12 13.5v4"/>',
  ),
  /* A smile. */
  merry: glyph(
    '<circle cx="12" cy="12" r="9"/><path d="M8 14c1 1.7 2.4 2.5 4 2.5s3-.8 4-2.5M9 9v.5M15 9v.5"/>',
  ),
  /* A scholar's cap. */
  practised: glyph('<path d="M2.5 9 12 4.5 21.5 9 12 13.5ZM6.5 11v5.5c2.5 2.3 8.5 2.3 11 0V11M21.5 9v6.5"/>'),
  /* A blade beside a snowflake. */
  frostBlows: glyph('<path d="M7 2.5 9.5 6v9h-5V6ZM2.5 15h9M7 15v6.5M18 8v8M14.5 10l7 4M21.5 10l-7 4"/>'),
  needsNothing: GLYPH.infinity,
  /* A shield that holds. */
  unharmable: glyph('<path d="M12 3 19 5.5V12c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V5.5ZM8.5 12l2.5 2.5 4.5-5"/>'),
  /* A snail. */
  slow: glyph(
    '<circle cx="9.5" cy="11.5" r="6"/><path d="M12 12.5a2.5 2.5 0 1 1-2.5-3M2.5 20.5H17a4 4 0 0 0 4-4V10M21 10l1-3.5M21 10l-3-2.5"/>',
  ),
  /* A boot at a run. */
  fast: glyph('<path d="M10.5 4h4.5v9l5.5 2.5a2 2 0 0 1 1 2V20h-11ZM10.5 16.5H15M2 7h5M3.5 11.5H7M2 16h5"/>'),
  /* A star struck out. */
  noExperience: glyph(
    '<path d="M9.5 9 12 3.5 14.5 9l6 .6-4.5 4M17.3 19.5 12 16.5l-5.3 3 1.3-5.9-4.5-4 2.5-.3M3 3l18 18"/>',
  ),
  /* A shining boot. */
  shoesLast: glyph(
    '<path d="M4 7h5v7l6 2.5a2 2 0 0 1 1.5 2V21H4ZM4 17.5h5M17 2.5c.4 2.6 1.4 3.6 4 4-2.6.4-3.6 1.4-4 4-.4-2.6-1.4-3.6-4-4 2.6-.4 3.6-1.4 4-4Z"/>',
  ),
  /* A seedling. */
  ageless: glyph(
    '<path d="M12 21v-9.5M12 11.5C12 7 9 4.5 4 4.5c0 4.5 3 7 8 7ZM12 14.5c0-3.5 3-5.5 8-5.5 0 4-3 5.5-8 5.5Z"/>',
  ),
} as const satisfies Readonly<Record<string, string>>;

export type EffectIcon = keyof typeof EFFECT_GLYPH;

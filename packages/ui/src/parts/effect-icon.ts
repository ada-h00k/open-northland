/** The silhouettes of the states acting on a person, in the order of their cells along the sheet
 *  (`assets/effects/icons.webp`, one row of square cells): a new name adds a cell at the end. */
export const EFFECT_ICONS = [
  'frozen',
  'stunned',
  'starving',
  'spent',
  'tired',
  'chilled',
  'faithless',
  'blessed',
  'relief',
  'frostBlows',
  'needsNothing',
  'unharmable',
  'slow',
  'fast',
  'noExperience',
  'shoesLast',
  'ageless',
] as const;

export type EffectIcon = (typeof EFFECT_ICONS)[number];

const FULL_PCT = 100;

/** The silhouette of `icon`, filled with the text colour of the box it fills. */
export function effectIconMarkup(icon: EffectIcon): string {
  const cells = EFFECT_ICONS.length;
  const x = (EFFECT_ICONS.indexOf(icon) / (cells - 1)) * FULL_PCT;
  return `<span class="on-effect-icon" style="mask-size:${cells * FULL_PCT}% 100%;mask-position:${x}% 0"></span>`;
}

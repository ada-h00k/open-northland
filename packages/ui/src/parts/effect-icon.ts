import { escapeHtml } from './dom.js';

/** The pictures of the effects acting on a person, in the order of their cells along the sheet
 *  (`assets/effects/icons.webp`, one row of square cells): a new name adds a cell at the end. */
export const EFFECT_ICONS = ['relief', 'tired', 'starving', 'chill', 'frozen', 'map'] as const;

export type EffectIcon = (typeof EFFECT_ICONS)[number];

const FULL_PCT = 100;

/** The picture of `icon`: a box `className` sizes, showing its cell of the sheet. */
export function effectIconMarkup(icon: EffectIcon, className: string): string {
  const cells = EFFECT_ICONS.length;
  const x = (EFFECT_ICONS.indexOf(icon) / (cells - 1)) * FULL_PCT;
  const style = `background-size:${cells * FULL_PCT}% 100%;background-position:${x}% 0`;
  return `<span class="${escapeHtml(className)} on-effect-icon" style="${style}"></span>`;
}

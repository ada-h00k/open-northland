import { TICKS_PER_SECOND } from '@open-northland/sim';
import { RAGE_UNIT } from './rage.js';

/** A drawn body under an arrow ward (`DrawItem.warded`). */
export interface BarkSource {
  readonly warded?: boolean;
}

/** The span of the packed frost and rage values (`packedRage`): the bark rides above them in `aFrost`. */
export const BARK_UNIT = RAGE_UNIT * 32;
/** The sheen levels a bark skin breathes through, 1..BARK_SHEEN_STEPS. */
export const BARK_SHEEN_STEPS = 15;
/** The sheen never drops below this share. Authored. */
const SHEEN_FLOOR = 0.35;
/** One breath of the sheen, in ticks. Authored. */
const BREATH_TICKS = TICKS_PER_SECOND * 2;

/** The bark part of a body's `aFrost` value at `time` ticks: a slowly breathing sheen level under a
 *  ward, or 0 without one. */
export function packedBark(source: BarkSource, time: number): number {
  if (source.warded !== true) return 0;
  const breath = (1 + Math.sin((2 * Math.PI * time) / BREATH_TICKS)) / 2;
  const level = Math.round((SHEEN_FLOOR + (1 - SHEEN_FLOOR) * breath) * BARK_SHEEN_STEPS);
  return Math.max(1, level) * BARK_UNIT;
}

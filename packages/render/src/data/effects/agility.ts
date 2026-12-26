import { TICKS_PER_SECOND } from '@open-northland/sim';
import { RAGE_UNIT } from './rage.js';

/** A drawn body under an agility draught (`DrawItem.agile`). */
export interface AgilitySource {
  readonly agile?: boolean;
}

/** The span of the packed frost and rage values (`packedRage`): the agility rides above them in `aFrost`. */
export const AGILITY_UNIT = RAGE_UNIT * 32;
/** The sheen levels an agile body breathes through, 1..AGILITY_SHEEN_STEPS. */
export const AGILITY_SHEEN_STEPS = 15;
/** The sheen never drops below this share. Authored. */
const SHEEN_FLOOR = 0.35;
/** One breath of the sheen, in ticks. Authored. */
const BREATH_TICKS = TICKS_PER_SECOND * 2;

/** The agility part of a body's `aFrost` value at `time` ticks: a slowly breathing sheen level while a
 *  draught is at work, or 0 without one. */
export function packedAgility(source: AgilitySource, time: number): number {
  if (source.agile !== true) return 0;
  const breath = (1 + Math.sin((2 * Math.PI * time) / BREATH_TICKS)) / 2;
  const level = Math.round((SHEEN_FLOOR + (1 - SHEEN_FLOOR) * breath) * AGILITY_SHEEN_STEPS);
  return Math.max(1, level) * AGILITY_UNIT;
}

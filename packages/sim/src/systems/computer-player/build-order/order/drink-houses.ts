import type { StepHold } from './entries.js';

export const BREWERY = 'work_brewery';
/** It makes spices of honey and herbs for a nation without mead. */
export const DRYING_HOUSE = 'work_drying_house';

/** The houses of the adults' drink. A nation raises one of them, so a list naming both names its own. */
export const DRINK_HOUSES = [BREWERY, DRYING_HOUSE] as const;

/** The seat's drink house stands: spread into an `all`, where the hold on the other house drops out. */
export const DRINK_STANDS: readonly StepHold[] = DRINK_HOUSES.map((building) => ({
  kind: 'built',
  building,
}));

/** Copy caps holding the seat to `cap` drink houses. */
export function drinkHouseCaps(cap: number): Readonly<Record<string, number>> {
  return Object.fromEntries(DRINK_HOUSES.map((id) => [id, cap]));
}

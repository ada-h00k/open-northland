import { z } from 'zod';

/** The kinds of country a map's ground is told apart by, for the game that lives there (our rule). A lane of
 *  them holds each cell's index in this list; `temperate` is any ground of no other kind. */
export const GROUND_CLIMATES = ['temperate', 'desert', 'snow', 'mountain'] as const;
export const GroundClimate = z.enum(GROUND_CLIMATES);
export type GroundClimate = z.infer<typeof GroundClimate>;

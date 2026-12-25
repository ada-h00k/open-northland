/**
 * Artistic approximation, independent of sim state: wind in a ship's set sail. The original draws one rigid
 * frame per heading, so the paletted shader moves the sail's own pixels instead: a travelling wave slides
 * the cloth, more toward its foot than at its yard, its free edge with it, and lights its crests. A sail
 * works harder the more way its ship has on, and hangs almost still at rest. Periods are ticks of the water
 * clock at the 12 Hz base rate, lengths native sprite pixels.
 */

import { lerp } from '../../data/math.js';
import type { WindSway } from '../../data/weather/climate.js';

/** Two inclusive palette-index ranges `[loA, hiA, loB, hiB]` that are cloth in an indexed atlas. */
export type ClothIndexRanges = readonly [number, number, number, number];

/** One frame's wind through a paletted sprite's cloth pixels. */
export interface ClothWind {
  readonly ranges: ClothIndexRanges;
  /** The wave's phase, radians. */
  readonly phase: number;
  /** How far the cloth slides at a crest at the sail's foot. */
  readonly displacementPx: number;
  /** The crest-to-mean brightness swing, as a fraction of the colour. */
  readonly shadeDepth: number;
  /** Radians per pixel along x and y: the wave runs down and across the sail. */
  readonly freqX: number;
  readonly freqY: number;
}

const WAVE_PERIOD_TICKS = 16;
const WAVELENGTH_X_PX = 58;
const WAVELENGTH_Y_PX = 74;
const FULL_WAY_DISPLACEMENT_PX = 3;
const FULL_WAY_SHADE_DEPTH = 0.12;
const AT_REST_DISPLACEMENT_PX = 1.2;
const AT_REST_SHADE_DEPTH = 0.05;
/** The wind comes in puffs, each filling and easing the sail by this share. */
const PUFF_PERIOD_TICKS = 130;
const PUFF_SHARE = 0.25;
/** How much more a full weather wind fills the sail: extra slide and extra shading, as shares of the
 *  calm ripple. Tuned by eye. */
const WIND_DISPLACEMENT_GAIN = 0.8;
const WIND_SHADE_GAIN = 0.8;
/** The phase from one ship to the next, radians, so a fleet's sails never ripple in step. */
const PHASE_PER_SHIP = 2.4;
const TAU = Math.PI * 2;

/** The wind in the sails of ship `ref` with `way` of its full way on, 0..1. */
export function sailWind(
  ranges: ClothIndexRanges,
  tick: number,
  ref: number,
  way: number,
  wind?: WindSway,
): ClothWind {
  const offset = ref * PHASE_PER_SHIP;
  const puff = 1 + PUFF_SHARE * Math.sin((tick / PUFF_PERIOD_TICKS) * TAU + offset);
  const strength = wind?.strength ?? 0;
  return {
    ranges,
    phase: ((tick / WAVE_PERIOD_TICKS) * TAU + offset) % TAU,
    displacementPx:
      lerp(AT_REST_DISPLACEMENT_PX, FULL_WAY_DISPLACEMENT_PX, way) *
      puff *
      (1 + WIND_DISPLACEMENT_GAIN * strength),
    shadeDepth:
      lerp(AT_REST_SHADE_DEPTH, FULL_WAY_SHADE_DEPTH, way) * puff * (1 + WIND_SHADE_GAIN * strength),
    freqX: TAU / WAVELENGTH_X_PX,
    freqY: TAU / WAVELENGTH_Y_PX,
  };
}

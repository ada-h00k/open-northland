// Job efficiency: how a worker's experience percent and worn tool turn into strokes and build steps. Our rule,
// a departure from the original, whose divisions truncate and leave stretches of experience that change nothing:
// he works `tool * (1 + experience)` times as fast as a bare-handed novice, counted in hundredths of a stroke,
// and what a finished unit leaves over goes toward his next (`credit.ts`).

const PERCENT = 100;

/** The parts a stroke and a building step are counted in. */
export const STROKE_HUNDREDTHS = 100;

/** The experience percent of a worker who has learned nothing yet. */
export const NOVICE_EXPERIENCE_PCT = 0;

/** Hundredths of a stroke (a chop, a strike, a cast) one unit costs a worker: the trade's `base` count over his
 *  tool's work factor and his experience, never below a whole stroke. */
export function unitStrokeHundredths(base: number, experiencePct: number, toolWorkFactorPct: number): number {
  const novice = base * STROKE_HUNDREDTHS * PERCENT * PERCENT;
  return Math.max(STROKE_HUNDREDTHS, Math.floor(novice / (toolWorkFactorPct * (PERCENT + experiencePct))));
}

/** The whole strokes a unit of `hundredths` takes a worker who has `spare` hundredths of a stroke done. */
export function strokesPerUnit(hundredths: number, spare = 0): number {
  return Math.max(1, Math.ceil((hundredths - spare) / STROKE_HUNDREDTHS));
}

/** Hundredths of a construction step one hammer swing is worth: a whole step to a bare-handed novice. */
export function swingStepHundredths(experiencePct: number, toolWorkFactorPct: number): number {
  return Math.floor(((PERCENT + experiencePct) * toolWorkFactorPct) / PERCENT);
}

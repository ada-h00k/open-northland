import { seededRandom } from './thunder.js';

/**
 * The sound of a thunder amulet's bolt, shaped from noise as the weather's sounds are: a ragged snap, a short
 * boom under it, and the sputter of electricity for as long as the bolt holds its victim. Our addition, every
 * number an approximation.
 */

/** Samples a second: enough for the snap's highs at half the work of a full-rate buffer. */
export const BOLT_SOUND_RATE = 24_000;
const SEED = 1;
const LENGTH_S = 1.2;
const PEAK = 0.95;
const FADE_OUT_S = 0.04;
/** Drive into the soft clip that fuses the strokes of the snap and lifts what follows them. */
const DRIVE = 1.6;

/** The snap: a first full stroke, then weaker ones inside the spread, each a burst of noise dying away. */
const STROKES = 8;
const STROKE_SPREAD_S = 0.11;
const STROKE_MIN_DECAY_S = 0.002;
const STROKE_MAX_DECAY_S = 0.01;
const STROKE_MIN_LEVEL = 0.35;
/** The tearing tail that joins the strokes. */
const TEAR_LEVEL = 0.4;
const TEAR_DECAY_S = 0.08;
/** What is under this only dulls the snap and the sputter. */
const SNAP_HIGHPASS_HZ = 700;

const BOOM_LEVEL = 5;
const BOOM_LOWPASS_HZ = 260;
const BOOM_ATTACK_S = 0.008;
const BOOM_DECAY_S = 0.2;

/** The sputter: ticks at uneven gaps, weaker to the end. */
const SPUTTER_FROM_S = 0.14;
const SPUTTER_MIN_GAP_S = 0.005;
const SPUTTER_MAX_GAP_S = 0.03;
const SPUTTER_TICK_DECAY_S = 0.0012;
const SPUTTER_LEVEL = 0.55;
const SPUTTER_END_SHARE = 0.3;
/** A burst is inaudible past this many of its decay times. */
const DECAY_TAIL = 7;

/** The mono samples of the bolt at {@link BOLT_SOUND_RATE}. */
export function paintBoltSound(): Float32Array<ArrayBuffer> {
  const rate = BOLT_SOUND_RATE;
  const random = seededRandom(SEED);
  const noise = (): number => random() * 2 - 1;
  const length = Math.round(LENGTH_S * rate);
  const bright = new Float32Array(length);
  const burst = (atS: number, level: number, decayS: number): void => {
    const from = Math.round(atS * rate);
    const to = Math.min(length, from + Math.round(decayS * DECAY_TAIL * rate));
    for (let i = from; i < to; i++) {
      bright[i] = (bright[i] ?? 0) + level * noise() * Math.exp(-(i - from) / (decayS * rate));
    }
  };
  const decay = (): number => STROKE_MIN_DECAY_S + random() * (STROKE_MAX_DECAY_S - STROKE_MIN_DECAY_S);
  burst(0, 1, STROKE_MAX_DECAY_S);
  for (let i = 1; i < STROKES; i++) {
    burst(random() * STROKE_SPREAD_S, STROKE_MIN_LEVEL + random() * (1 - STROKE_MIN_LEVEL), decay());
  }
  burst(0, TEAR_LEVEL, TEAR_DECAY_S);
  const sputterS = LENGTH_S - SPUTTER_FROM_S;
  for (let at = SPUTTER_FROM_S; at < LENGTH_S; ) {
    const share = (at - SPUTTER_FROM_S) / sputterS;
    const level = SPUTTER_LEVEL * (1 - share * (1 - SPUTTER_END_SHARE));
    burst(at, level * (0.4 + 0.6 * random()), SPUTTER_TICK_DECAY_S);
    at += SPUTTER_MIN_GAP_S + random() ** 2 * (SPUTTER_MAX_GAP_S - SPUTTER_MIN_GAP_S);
  }

  const out = new Float32Array(length);
  const highKeep = Math.exp((-2 * Math.PI * SNAP_HIGHPASS_HZ) / rate);
  const lowPass = 1 - Math.exp((-2 * Math.PI * BOOM_LOWPASS_HZ) / rate);
  let high = 0;
  let previous = 0;
  let low = 0;
  let lower = 0;
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const sample = bright[i] ?? 0;
    high = highKeep * (high + sample - previous);
    previous = sample;
    low += lowPass * (noise() - low);
    lower += lowPass * (low - lower);
    const t = i / rate;
    const boom = lower * BOOM_LEVEL * Math.min(1, t / BOOM_ATTACK_S) * Math.exp(-t / BOOM_DECAY_S);
    const value = Math.tanh(DRIVE * (high + boom)) * Math.min(1, (LENGTH_S - t) / FADE_OUT_S);
    out[i] = value;
    peak = Math.max(peak, Math.abs(value));
  }
  for (let i = 0; i < length; i++) out[i] = ((out[i] ?? 0) * PEAK) / peak;
  return out;
}

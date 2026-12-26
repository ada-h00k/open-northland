import { TICKS_PER_SECOND } from '@open-northland/sim';
import { frac } from '../effects/random.js';
import { clamp01, lerp, smoothstep } from '../math.js';

/** Game ticks the work lights of a house take to come up once someone crafts in it, and to go out after.
 *  Tuned by eye. */
export const WORK_LIGHT_UP_TICKS = 15;
export const WORK_LIGHT_OUT_TICKS = 40;

/** Game seconds from one work colour to the next, a share either way by house, and the share of them the
 *  colour spends turning into the next. Tuned by eye. */
const COLOUR_SECONDS = 3.6;
const COLOUR_SECONDS_SPREAD = 0.2;
const TURN_SHARE = 0.6;
/** How far each opening of a house runs ahead of the one before it, in colours: a change passes through the
 *  house, which shows a few of its colours at a time and never one alone. */
const OPENING_STEP = 0.55;
const ROUND_DRAW = 8;
const PACE_DRAW = 9;

const RED_SHIFT = 16;
const GREEN_SHIFT = 8;
const CHANNEL = 0xff;

/** How far a house's work lights are up, 0 out to 1, and the game second they play at. */
export interface WorkLight {
  readonly share: number;
  readonly seconds: number;
}

export const NO_WORK: WorkLight = { share: 0, seconds: 0 };

/** A drawn house whose body carries work lights, and whether a batch of its product is begun. */
export interface WorkHouse {
  readonly ref: number;
  readonly working: boolean;
}

function peakOf(colour: number): number {
  return Math.max((colour >> RED_SHIFT) & CHANNEL, (colour >> GREEN_SHIFT) & CHANNEL, colour & CHANNEL, 1);
}

/** The colour `t` of the way from `from` to `to`, as bright as they are: two far apart would meet in a dull
 *  one. */
function mixed(from: number, to: number, t: number): number {
  const mix = (shift: number): number => lerp((from >> shift) & CHANNEL, (to >> shift) & CHANNEL, t);
  const [r, g, b] = [mix(RED_SHIFT), mix(GREEN_SHIFT), mix(0)];
  const gain = lerp(peakOf(from), peakOf(to), t) / Math.max(r, g, b, 1);
  return (Math.round(r * gain) << RED_SHIFT) | (Math.round(g * gain) << GREEN_SHIFT) | Math.round(b * gain);
}

/** What work opening `opening` of the house seeded `seed` shines in at `seconds`: each of its `colours` in
 *  turn, the openings of one house out of step. Of game time, so a pause holds it. */
export function workColour(
  colours: readonly number[],
  seed: number,
  opening: number,
  seconds: number,
): number {
  const pace = COLOUR_SECONDS * (1 + COLOUR_SECONDS_SPREAD * (2 * frac(seed, PACE_DRAW) - 1));
  const ahead = frac(seed, ROUND_DRAW) * colours.length + opening * OPENING_STEP;
  const at = Math.max(0, seconds) / pace + ahead;
  const shown = Math.floor(at);
  const from = colours[shown % colours.length] ?? 0;
  const to = colours[(shown + 1) % colours.length] ?? from;
  return mixed(from, to, smoothstep(1 - TURN_SHARE, 1, at - shown));
}

/** The work lights of the houses in view. A house that comes into view at work is already lit. */
export class WorkLights {
  private shares = new Map<number, number>();
  private spare = new Map<number, number>();
  private tick = 0;

  /** Move the lights of `houses` on to `tick`, those of a house someone is `tended` by toward full and the
   *  rest out. A begun batch waits while its worker is away, so a house needs both. */
  advance(houses: readonly WorkHouse[], tended: ReadonlyMap<number, number>, tick: number): void {
    const elapsed = Math.max(0, tick - this.tick);
    this.tick = tick;
    const next = this.spare;
    next.clear();
    for (const { ref, working } of houses) {
      const target = working && tended.has(ref) ? 1 : 0;
      const held = this.shares.get(ref) ?? target;
      const step = target === 1 ? elapsed / WORK_LIGHT_UP_TICKS : -elapsed / WORK_LIGHT_OUT_TICKS;
      next.set(ref, clamp01(held + step));
    }
    this.spare = this.shares;
    this.shares = next;
  }

  of(ref: number): WorkLight {
    const share = this.shares.get(ref) ?? 0;
    return share === 0 ? NO_WORK : { share, seconds: this.tick / TICKS_PER_SECOND };
  }
}

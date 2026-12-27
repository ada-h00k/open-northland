import { TICKS_PER_SECOND } from '@open-northland/sim';
import { clamp, smoothstep } from '../math.js';

/** One flash, in game ticks, tuned by eye: it bursts up, glows for a share of its length and dies away, to
 *  dark before the next. A short batch draws its flashes in, down to the shortest. */
export const FLASH_BURST_TICKS = 6;
export const FLASH_TICKS = 4 * TICKS_PER_SECOND;
export const SHORTEST_FLASH_TICKS = 2.5 * TICKS_PER_SECOND;
const FLASH_GLOW_SHARE = 0.35;
/** Game ticks a full flash takes to go out when its batch is left halfway. Tuned by eye. */
export const FLASH_CUT_TICKS = 6;

/** The part of a batch being worked right now: the game tick it counts from and how many it takes. */
export interface WorkedBatch {
  readonly from: number;
  readonly ticks: number;
}

/** What the openings of a house shine in at work, all together: the `flash` of its batch, counted from 0,
 *  and how far it is up, 0 out to 1. */
export interface WorkLight {
  readonly share: number;
  readonly flash: number;
}

export const NO_WORK: WorkLight = { share: 0, flash: 0 };

/** A drawn house whose body carries work lights, how many colours they flash through, and its batch while
 *  someone works one. */
export interface WorkHouse {
  readonly ref: number;
  readonly colours: number;
  readonly batch: WorkedBatch | undefined;
}

/** The flash of `batch` at `tick`: one per colour, spread evenly over it as if each were an ingredient going
 *  into the cauldron, and dark once the last is out. A batch too short for them all drops the last ones. */
export function flashAt({ from, ticks }: WorkedBatch, colours: number, tick: number): WorkLight {
  const flashes = clamp(Math.floor(ticks / SHORTEST_FLASH_TICKS), 1, colours);
  const each = ticks / flashes;
  const done = clamp(tick - from, 0, ticks);
  const flash = Math.min(flashes - 1, Math.floor(done / each));
  const at = done - flash * each;
  const length = Math.min(each, FLASH_TICKS);
  const share =
    smoothstep(0, FLASH_BURST_TICKS, at) * (1 - smoothstep(FLASH_GLOW_SHARE * length, length, at));
  return { share, flash };
}

/** What an opening with these `colours` shines in during `flash`. */
export function flashColour(colours: readonly number[], flash: number): number {
  return colours[flash % colours.length] ?? 0;
}

/** The work lights of the houses in view. They follow the game's tick, so a pause holds them. */
export class WorkLights {
  private lights = new Map<number, WorkLight>();
  private spare = new Map<number, WorkLight>();
  private tick = 0;

  /** Move the lights of `houses` on to `tick`; one whose batch is left halfway dies away in its colour. */
  advance(houses: readonly WorkHouse[], tick: number): void {
    const cut = Math.max(0, tick - this.tick) / FLASH_CUT_TICKS;
    this.tick = tick;
    const next = this.spare;
    next.clear();
    for (const { ref, colours, batch } of houses) {
      const { share, flash } = this.of(ref);
      next.set(
        ref,
        batch === undefined ? { share: Math.max(0, share - cut), flash } : flashAt(batch, colours, tick),
      );
    }
    this.spare = this.lights;
    this.lights = next;
  }

  of(ref: number): WorkLight {
    return this.lights.get(ref) ?? NO_WORK;
  }
}

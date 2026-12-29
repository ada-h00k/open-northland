import type { CpuUse } from '@open-northland/platform/desktop-faults';

const MS_PER_SECOND = 1000;

/** `app.getAppMetrics()` at one moment, its CPU time in seconds since each process started. */
export interface CpuReading {
  readonly atMs: number;
  readonly processes: readonly {
    readonly pid: number;
    readonly type: string;
    readonly cpu: { readonly cumulativeCPUUsage?: number };
  }[];
}

/** The part of {@link CpuUse} a process of each type counts under; any other is the shell's. */
const PART_OF_TYPE: Readonly<Record<string, 'pageMs' | 'gpuMs'>> = { Tab: 'pageMs', GPU: 'gpuMs' };

/**
 * Two readings further apart have a sleeping machine between them. A machine merely short of CPU or memory
 * delays the shell's timer by less (an approximation, the freeze watchdog's limit too). Where it delays it
 * by more, the gap's CPU time is left out along with its length, so the other gaps still tell the share.
 */
export const MACHINE_AWAY_MS = 30_000;

/** Regular readings of the CPU time the game's processes used, to say afterwards who computed during a
 *  freeze and whether anybody did. */
export class CpuLog {
  private readonly readings: CpuReading[] = [];

  constructor(private readonly keep: number) {}

  add(reading: CpuReading): void {
    this.readings.push(reading);
    if (this.readings.length > this.keep) this.readings.shift();
  }

  /** The use from the reading nearest `sinceMs` to `now`; null before the first reading, or on a system
   *  that tells no CPU time. Summed from reading to reading, so a process that ended counts up to the
   *  last one it was in. */
  use(sinceMs: number, now: CpuReading): CpuUse | null {
    if (!Number.isFinite(sinceMs)) return null;
    const from = this.readings.reduce<CpuReading | null>(
      (nearest, reading) =>
        nearest === null || Math.abs(reading.atMs - sinceMs) < Math.abs(nearest.atMs - sinceMs)
          ? reading
          : nearest,
      null,
    );
    if (from === null) return null;
    const use = { wallMs: 0, pageMs: 0, gpuMs: 0, otherMs: 0 };
    let earlier = from;
    for (const later of [...this.readings.slice(this.readings.indexOf(from) + 1), now]) {
      const gapMs = later.atMs - earlier.atMs;
      const before = new Map(earlier.processes.map(({ pid, cpu }) => [pid, cpu.cumulativeCPUUsage ?? 0]));
      earlier = later;
      if (gapMs > MACHINE_AWAY_MS) continue;
      use.wallMs += gapMs;
      for (const { pid, type, cpu } of later.processes) {
        if (cpu.cumulativeCPUUsage === undefined) return null;
        const usedMs = (cpu.cumulativeCPUUsage - (before.get(pid) ?? 0)) * MS_PER_SECOND;
        use[PART_OF_TYPE[type] ?? 'otherMs'] += Math.max(0, usedMs);
      }
    }
    return {
      wallMs: use.wallMs,
      pageMs: Math.round(use.pageMs),
      gpuMs: Math.round(use.gpuMs),
      otherMs: Math.round(use.otherMs),
    };
  }
}

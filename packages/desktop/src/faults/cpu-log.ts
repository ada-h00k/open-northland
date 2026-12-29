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

/** Regular readings of the CPU time the game's processes used, to say afterwards who computed during a
 *  freeze and whether anybody did. */
export class CpuLog {
  private readonly readings: CpuReading[] = [];

  /** Two readings over `asleepMs` apart had nothing running between them, a sleeping machine: that gap is
   *  no time in which the game could have computed. */
  constructor(
    private readonly keep: number,
    private readonly asleepMs: number,
  ) {}

  add(reading: CpuReading): void {
    this.readings.push(reading);
    if (this.readings.length > this.keep) this.readings.shift();
  }

  /** The use from the reading nearest `sinceMs` to `now`; null before the first reading, or on a system
   *  that tells no CPU time. */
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
    const before = new Map(from.processes.map(({ pid, cpu }) => [pid, cpu.cumulativeCPUUsage ?? 0]));
    const use = { pageMs: 0, gpuMs: 0, otherMs: 0 };
    for (const { pid, type, cpu } of now.processes) {
      if (cpu.cumulativeCPUUsage === undefined) return null;
      const usedMs = (cpu.cumulativeCPUUsage - (before.get(pid) ?? 0)) * MS_PER_SECOND;
      use[PART_OF_TYPE[type] ?? 'otherMs'] += Math.max(0, usedMs);
    }
    return {
      wallMs: this.awakeMs(from, now),
      pageMs: Math.round(use.pageMs),
      gpuMs: Math.round(use.gpuMs),
      otherMs: Math.round(use.otherMs),
    };
  }

  private awakeMs(from: CpuReading, now: CpuReading): number {
    let awakeMs = 0;
    let lastMs = from.atMs;
    for (const { atMs } of [...this.readings.slice(this.readings.indexOf(from) + 1), now]) {
      if (atMs - lastMs <= this.asleepMs) awakeMs += atMs - lastMs;
      lastMs = atMs;
    }
    return awakeMs;
  }
}

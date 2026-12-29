const KIB_PER_MIB = 1024;

/** One reading of `app.getAppMetrics()` and `process.getSystemMemoryInfo()`, whose sizes are in KiB. */
export interface VitalsReading {
  readonly atMs: number;
  readonly processes: readonly {
    readonly type: string;
    readonly memory: {
      readonly workingSetSize: number;
      readonly peakWorkingSetSize: number;
      /** Windows only. */
      readonly privateBytes?: number;
    };
  }[];
  /** `swapFree` is, on Windows, what the system can still commit: an allocation fails at 0 even while
   *  physical memory is free. */
  readonly memoryKib: { readonly free: number; readonly swapFree?: number };
}

const mib = (kib: number): number => Math.round(kib / KIB_PER_MIB);

/** The largest process of a type: Windows runs a second, small GPU process now and then. */
function memoryOf(reading: VitalsReading, type: string): VitalsReading['processes'][number]['memory'] | null {
  const sizes = reading.processes.filter((entry) => entry.type === type).map((entry) => entry.memory);
  return sizes.reduce<(typeof sizes)[number] | null>(
    (largest, memory) =>
      largest === null || memory.workingSetSize > largest.workingSetSize ? memory : largest,
    null,
  );
}

/**
 * The last reading before a process died, as a report's facts. A dead process has no size left to
 * read, and on Windows every native crash under the game's scripts ends with one exit code
 * (`0xFFFF7003`), running out of memory included: only these sizes tell the two apart.
 */
export function vitalsFact(
  reading: VitalsReading,
  nowMs: number,
  uptimeSeconds: number,
): Record<string, number> {
  const page = memoryOf(reading, 'Tab');
  const gpu = memoryOf(reading, 'GPU');
  const { free, swapFree } = reading.memoryKib;
  return {
    readBeforeMs: nowMs - reading.atMs,
    shellUptimeS: Math.round(uptimeSeconds),
    ...(page === null
      ? {}
      : { pageMib: mib(page.workingSetSize), pagePeakMib: mib(page.peakWorkingSetSize) }),
    ...(page?.privateBytes === undefined ? {} : { pagePrivateMib: mib(page.privateBytes) }),
    ...(gpu === null ? {} : { gpuMib: mib(gpu.workingSetSize) }),
    ...(gpu?.privateBytes === undefined ? {} : { gpuPrivateMib: mib(gpu.privateBytes) }),
    systemFreeMib: mib(free),
    ...(swapFree === undefined ? {} : { systemSwapFreeMib: mib(swapFree) }),
  };
}

import { describe, expect, it } from 'vitest';
import { CpuLog, type CpuReading } from '../../src/faults/cpu-log.js';

const ASLEEP_MS = 15_000;

/** One reading, each process as `[pid, type, CPU seconds since it started]`. */
const reading = (atMs: number, ...processes: [number, string, number?][]): CpuReading => ({
  atMs,
  processes: processes.map(([pid, type, seconds]) => ({
    pid,
    type,
    cpu: seconds === undefined ? {} : { cumulativeCPUUsage: seconds },
  })),
});

describe('CpuLog', () => {
  it('tells what each process computed from the reading nearest the moment asked for', () => {
    const log = new CpuLog(10, ASLEEP_MS);
    log.add(reading(5000, [1, 'Browser', 1], [2, 'Tab', 10], [3, 'GPU', 4]));
    log.add(reading(10_000, [1, 'Browser', 1.5], [2, 'Tab', 14], [3, 'GPU', 5]));
    log.add(reading(20_000, [1, 'Browser', 1.5], [2, 'Tab', 14], [3, 'GPU', 5]));
    // A GPU process started meanwhile, and the helper beside it, count from their start.
    const now = reading(30_000, [1, 'Browser', 2], [2, 'Tab', 15], [4, 'GPU', 0.5], [5, 'Utility', 0.25]);
    expect(log.use(11_000, now)).toEqual({ wallMs: 20_000, pageMs: 1000, gpuMs: 500, otherMs: 750 });
  });

  it('tells nothing before a first reading or on a system without the figures', () => {
    const log = new CpuLog(10, ASLEEP_MS);
    expect(log.use(0, reading(1000, [1, 'Tab', 1]))).toBeNull();
    log.add(reading(0, [1, 'Tab']));
    expect(log.use(0, reading(1000, [1, 'Tab']))).toBeNull();
  });

  it('leaves out the time the machine slept, so a loop it slept through still reads as a busy page', () => {
    const log = new CpuLog(10, ASLEEP_MS);
    log.add(reading(0, [1, 'Tab', 0]));
    log.add(reading(5000, [1, 'Tab', 5]));
    const wokeMs = 3_600_000;
    log.add(reading(wokeMs, [1, 'Tab', 6]));
    expect(log.use(0, reading(wokeMs + 5000, [1, 'Tab', 11]))).toMatchObject({
      wallMs: 10_000,
      pageMs: 11_000,
    });
  });
});

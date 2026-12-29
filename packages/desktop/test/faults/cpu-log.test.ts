import { describe, expect, it } from 'vitest';
import { CpuLog, type CpuReading } from '../../src/faults/cpu-log.js';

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
    const log = new CpuLog(10);
    log.add(reading(5000, [1, 'Browser', 1], [2, 'Tab', 10], [3, 'GPU', 4]));
    log.add(reading(10_000, [1, 'Browser', 1.5], [2, 'Tab', 14], [3, 'GPU', 5]));
    log.add(reading(20_000, [1, 'Browser', 1.5], [2, 'Tab', 14], [3, 'GPU', 5]));
    // A GPU process started meanwhile, and the helper beside it, count from their start.
    const now = reading(30_000, [1, 'Browser', 2], [2, 'Tab', 15], [4, 'GPU', 0.5], [5, 'Utility', 0.25]);
    expect(log.use(11_000, now)).toEqual({ wallMs: 20_000, pageMs: 1000, gpuMs: 500, otherMs: 750 });
  });

  it('tells nothing before a first reading or on a system without the figures', () => {
    const log = new CpuLog(10);
    expect(log.use(0, reading(1000, [1, 'Tab', 1]))).toBeNull();
    log.add(reading(0, [1, 'Tab']));
    expect(log.use(0, reading(1000, [1, 'Tab']))).toBeNull();
  });

  it('counts a GPU process that ended, up to the last reading it was in', () => {
    const log = new CpuLog(10);
    log.add(reading(0, [1, 'Tab', 0], [2, 'GPU', 1]));
    log.add(reading(5000, [1, 'Tab', 0], [2, 'GPU', 6]));
    log.add(reading(10_000, [1, 'Tab', 0], [2, 'GPU', 11]));
    expect(log.use(0, reading(15_000, [1, 'Tab', 0], [3, 'GPU', 0.5]))).toMatchObject({
      wallMs: 15_000,
      gpuMs: 10_500,
    });
  });

  it('leaves out the time the machine slept with the CPU time beside it, so a loop still reads as one', () => {
    const log = new CpuLog(10);
    log.add(reading(0, [1, 'Tab', 0]));
    log.add(reading(5000, [1, 'Tab', 5]));
    const wokeMs = 3_600_000;
    log.add(reading(wokeMs, [1, 'Tab', 6]));
    expect(log.use(0, reading(wokeMs + 5000, [1, 'Tab', 11]))).toMatchObject({
      wallMs: 10_000,
      pageMs: 10_000,
    });
  });

  it('counts the whole of a wait so heavy that the shell read late itself', () => {
    const log = new CpuLog(10);
    log.add(reading(0, [1, 'Tab', 0]));
    log.add(reading(5000, [1, 'Tab', 1]));
    log.add(reading(33_000, [1, 'Tab', 5]));
    log.add(reading(38_000, [1, 'Tab', 6]));
    expect(log.use(0, reading(40_000, [1, 'Tab', 6.6]))).toMatchObject({ wallMs: 40_000, pageMs: 6600 });
  });
});

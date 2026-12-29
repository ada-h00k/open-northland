import { describe, expect, it } from 'vitest';
import { vitalsFact } from '../../src/faults/vitals.js';

const GIB = 1024 * 1024;
const processOf = (type: string, workingSetSize: number, privateBytes?: number) => ({
  type,
  memory: {
    workingSetSize,
    peakWorkingSetSize: workingSetSize,
    ...(privateBytes === undefined ? {} : { privateBytes }),
  },
});

describe('vitalsFact', () => {
  it('sizes the page and the GPU process that draws, not the small second one Windows runs', () => {
    const processes = [
      processOf('Browser', GIB / 8),
      processOf('GPU', GIB / 16, GIB / 32),
      processOf('GPU', GIB, 2 * GIB),
      processOf('Tab', 3 * GIB, 4 * GIB),
    ];
    const reading = { atMs: 10_000, processes, memoryKib: { free: GIB, swapFree: GIB / 2 } };
    expect(vitalsFact(reading, 13_500, 7200.4)).toEqual({
      readBeforeMs: 3500,
      shellUptimeS: 7200,
      pageMib: 3072,
      pagePeakMib: 3072,
      pagePrivateMib: 4096,
      gpuMib: 1024,
      gpuPrivateMib: 2048,
      systemFreeMib: 1024,
      systemSwapFreeMib: 512,
    });
  });

  it('leaves out what the system does not tell and a process that is not running', () => {
    const reading = { atMs: 0, processes: [processOf('Tab', GIB)], memoryKib: { free: GIB } };
    expect(vitalsFact(reading, 0, 1)).toEqual({
      readBeforeMs: 0,
      shellUptimeS: 1,
      pageMib: 1024,
      pagePeakMib: 1024,
      systemFreeMib: 1024,
    });
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { outputDeviceAwake } from '../../src/audio/audio-context.js';

/** An audio element whose device answers a play after the next of `answersMs`; a negative one refuses. */
function deviceAnswering(answersMs: number[]): { plays: number } {
  const seen = { plays: 0 };
  vi.stubGlobal(
    'Audio',
    class {
      async play(): Promise<void> {
        const ms = answersMs[seen.plays++] ?? 0;
        if (ms < 0) throw new DOMException('no', 'NotAllowedError');
        await new Promise((resolve) => setTimeout(resolve, ms));
      }
    },
  );
  return seen;
}

describe('outputDeviceAwake', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('asks again while the device takes long to answer, and settles whatever it does', async () => {
    vi.useFakeTimers();
    const asked = async (answersMs: number[]): Promise<number> => {
      const device = deviceAnswering(answersMs);
      const awake = outputDeviceAwake();
      await vi.runAllTimersAsync();
      await awake;
      return device.plays;
    };
    expect(await asked([250])).toBe(1);
    expect(await asked([10_000, 6000, 200])).toBe(3);
    expect(await asked([-1])).toBe(1);
    expect(await asked(Array.from({ length: 50 }, () => 10_000))).toBe(5);
  });
});

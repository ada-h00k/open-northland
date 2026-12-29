import { afterEach, describe, expect, it, vi } from 'vitest';
import { outputDeviceAwake } from '../../src/audio/audio-context.js';

/** Audio elements that start at once and play through after the next of `answersMs`; a negative one is
 *  refused. */
function deviceAnswering(answersMs: number[]): { plays: number } {
  const seen = { plays: 0 };
  vi.stubGlobal(
    'Audio',
    class {
      onended: (() => void) | null = null;
      async play(): Promise<void> {
        const ms = answersMs[seen.plays++] ?? 0;
        if (ms < 0) throw new DOMException('no', 'NotAllowedError');
        if (Number.isFinite(ms)) setTimeout(() => this.onended?.(), ms);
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
    expect(await asked([700])).toBe(1);
    expect(await asked([Number.POSITIVE_INFINITY, 6000, 200])).toBe(3);
    expect(await asked([-1])).toBe(1);
    expect(await asked(Array.from({ length: 50 }, () => Number.POSITIVE_INFINITY))).toBe(5);
  });
});

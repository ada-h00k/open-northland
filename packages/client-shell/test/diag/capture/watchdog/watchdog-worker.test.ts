import type { CpuUse } from '@open-northland/platform/desktop-faults';
import { afterEach, expect, it, vi } from 'vitest';
import type { CaptureContext } from '../../../../src/diag/capture/context.js';
import type { FreezeRecord } from '../../../../src/diag/capture/watchdog/freeze-records.js';
import { FREEZE_REPORT_MS, WATCHDOG_BEAT_MS } from '../../../../src/diag/capture/watchdog/freeze-watch.js';
import type { Thaw, ToWatchdog } from '../../../../src/diag/capture/watchdog/protocol.js';

const store = vi.hoisted(() => ({ put: [] as unknown[], deleted: [] as string[], asked: [] as number[] }));
vi.mock('../../../../src/diag/capture/watchdog/freeze-records.js', () => ({
  putFreezeRecord: (record: unknown) => {
    store.put.push(record);
    return Promise.resolve();
  },
  deleteFreezeRecords: (ids: readonly string[]) => {
    store.deleted.push(...ids);
    return Promise.resolve();
  },
}));
const CPU: CpuUse = { wallMs: 9000, pageMs: 9000, gpuMs: 0, otherMs: 0 };
vi.mock('../../../../src/diag/capture/cpu-use.js', () => ({
  cpuUseSince: (sinceMs: number) => {
    store.asked.push(sinceMs);
    return Promise.resolve(CPU);
  },
}));

const PLAYING: CaptureContext = {
  entry: 'map',
  search: '?map=x',
  worldId: 'x',
  tick: 4,
  inGame: true,
  booting: false,
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('keeps the CPU figures of a freeze from its start, in its record and with the thaw that ends it', async () => {
  vi.useFakeTimers();
  const thaws: Thaw[] = [];
  let tell = (_message: ToWatchdog): void => undefined;
  vi.stubGlobal('postMessage', (thaw: Thaw) => thaws.push(thaw));
  vi.stubGlobal('addEventListener', (_type: string, listener: (event: { data: ToWatchdog }) => void) => {
    tell = (data) => listener({ data });
  });
  vi.resetModules();
  await import('../../../../src/diag/capture/watchdog/watchdog-worker.js');
  const frozenAt = Date.now();
  tell({ kind: 'start', tabId: 'a'.repeat(32) });
  tell({ kind: 'beat', visible: true, context: PLAYING });
  await vi.advanceTimersByTimeAsync(FREEZE_REPORT_MS + 2 * WATCHDOG_BEAT_MS);
  const records = store.put as FreezeRecord[];
  expect(records.map(({ cpu }) => cpu)).toEqual([CPU]);
  tell({ kind: 'beat', visible: true, context: PLAYING });
  await vi.advanceTimersByTimeAsync(0);
  expect(thaws.map(({ cpu }) => cpu)).toEqual([CPU]);
  expect(store.asked).toEqual([frozenAt, frozenAt]);
  expect(store.deleted).toEqual(records.map(({ id }) => id));
});

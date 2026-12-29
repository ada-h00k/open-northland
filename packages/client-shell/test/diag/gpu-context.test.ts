// @vitest-environment jsdom

import type { DesktopFault, DesktopFaults } from '@open-northland/platform/desktop-faults';
import { DiagLog } from '@open-northland/platform/log';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTEXT_RESTORE_GRACE_MS,
  GPU_GONE_LEAD_MS,
  type GpuLossDeps,
  logGpuContextLoss,
} from '../../src/diag/gpu-context.js';
import type { Problem } from '../../src/diag/report/problem.js';

const LOST_AT_TICK = 50_017;
/** Windows' access violation (`0xC0000005`), as a crashed process's exit code reads. */
const ACCESS_VIOLATION = -1_073_741_819;
/** What Electron says of WebGL once Chromium restarts the GPU process, and once it no longer does. */
const RESTARTED = { webgl: 'enabled' };
const GIVEN_UP = { webgl: 'disabled_off' };
const LOSS_AT = Date.parse('2026-10-30T09:22:48.000Z');

function gpuGone(id: string, atMs: number): DesktopFault {
  return {
    id: id.repeat(32),
    trigger: 'gpu-gone',
    at: new Date(atMs).toISOString(),
    reason: 'crashed',
    exitCode: ACCESS_VIOLATION,
    durationMs: null,
    stack: null,
    url: null,
    gpuStatus: RESTARTED,
    vitals: null,
    cpu: null,
  };
}

function shellFaults(pending: readonly DesktopFault[]): DesktopFaults & { readonly cleared: string[] } {
  const cleared: string[] = [];
  return {
    cleared,
    pending: () => Promise.resolve(pending.filter((fault) => !cleared.includes(fault.id))),
    clear: (ids) => {
      cleared.push(...ids);
      return Promise.resolve();
    },
    versions: () => Promise.resolve({}),
  };
}

function watch(deps: Partial<GpuLossDeps>): { readonly canvas: EventTarget; readonly problems: Problem[] } {
  const problems: Problem[] = [];
  const canvas = new EventTarget();
  logGpuContextLoss(canvas, () => LOST_AT_TICK, new AbortController().signal, {
    log: new DiagLog({ consoleLevel: 'silent' }),
    report: (problem) => problems.push(problem),
    freshContext: () => true,
    faults: undefined,
    ...deps,
  });
  return { canvas, problems };
}

describe('GPU context loss logging', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(LOSS_AT);
  });
  afterEach(() => vi.useRealTimers());

  it('reports a loss the browser does not restore within the grace, and not one it does', async () => {
    const { canvas, problems } = watch({});
    canvas.dispatchEvent(new Event('webglcontextlost'));
    vi.advanceTimersByTime(CONTEXT_RESTORE_GRACE_MS - 1);
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    await vi.advanceTimersByTimeAsync(CONTEXT_RESTORE_GRACE_MS);
    expect(problems).toEqual([]);
    canvas.dispatchEvent(new Event('webglcontextlost'));
    await vi.advanceTimersByTimeAsync(CONTEXT_RESTORE_GRACE_MS);
    expect(problems.map(({ trigger, facts }) => ({ trigger, tick: facts?.tick }))).toEqual([
      { trigger: 'context-lost', tick: LOST_AT_TICK },
    ]);
  });

  it('says whether a new context could be made when the old one never came back', async () => {
    const { canvas, problems } = watch({ freshContext: () => false });
    canvas.dispatchEvent(new Event('webglcontextlost'));
    await vi.advanceTimersByTimeAsync(CONTEXT_RESTORE_GRACE_MS);
    expect(problems[0]?.facts?.freshContext).toBe(false);
  });

  it("folds the shell's GPU process death into the report of a context that never came back", async () => {
    const hang: DesktopFault = { ...gpuGone('d', LOSS_AT + 50), trigger: 'renderer-unresponsive' };
    const faults = shellFaults([
      gpuGone('a', LOSS_AT - GPU_GONE_LEAD_MS - 1),
      hang,
      gpuGone('b', LOSS_AT + 100),
    ]);
    const { canvas, problems } = watch({ faults });
    canvas.dispatchEvent(new Event('webglcontextlost'));
    await vi.advanceTimersByTimeAsync(CONTEXT_RESTORE_GRACE_MS);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.trigger).toBe('context-lost');
    expect(problems[0]?.facts?.gpuGone).toEqual([
      {
        reason: 'crashed',
        exitCode: ACCESS_VIOLATION,
        at: new Date(LOSS_AT + 100).toISOString(),
        gpuStatus: RESTARTED,
        vitals: null,
      },
    ]);
    expect(faults.cleared).toEqual(['b'.repeat(32)]);
  });

  it("reports a GPU process Chromium gave up on with this page's log, though the context came back", async () => {
    const log = new DiagLog({ consoleLevel: 'silent' });
    const faults = shellFaults([{ ...gpuGone('c', LOSS_AT + 100), gpuStatus: GIVEN_UP }]);
    const { canvas, problems } = watch({ log, faults });
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    await vi.advanceTimersByTimeAsync(0);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.trigger).toBe('gpu-gone');
    expect(problems[0]?.earlier?.previousSession).toBe(false);
    expect(problems[0]?.earlier?.log?.entries.map(({ message }) => message)).toEqual([
      'webgl context lost',
      'webgl context restored',
    ]);
    expect(faults.cleared).toEqual(['c'.repeat(32)]);
  });

  it('only logs a GPU process death Chromium made good once the context is back', async () => {
    const log = new DiagLog({ consoleLevel: 'silent' });
    const vitals = { readBeforeMs: 1200, gpuPrivateMib: 3100 };
    const faults = shellFaults([{ ...gpuGone('e', LOSS_AT + 100), vitals }]);
    const { canvas, problems } = watch({ log, faults });
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    await vi.advanceTimersByTimeAsync(0);
    expect(problems).toEqual([]);
    expect(log.entries().at(-1)).toMatchObject({
      message: 'the desktop shell recorded gpu-gone (crashed), not reported by itself',
      data: { vitals },
    });
    expect(faults.cleared).toEqual(['e'.repeat(32)]);
  });
});

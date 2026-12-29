// @vitest-environment jsdom

import {
  type CpuUse,
  type DesktopFault,
  type DesktopFaults,
  STACK_AFTER_FACT,
} from '@open-northland/platform/desktop-faults';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureContext } from '../../../../src/diag/capture/context.js';
import type { Thaw } from '../../../../src/diag/capture/watchdog/protocol.js';
import type { Problem } from '../../../../src/diag/report/problem.js';

/** Past the watchdog's 8 s threshold, short of a stuck boot's. */
const FREEZE_MS = 20_000;
/** Past the wait the watchdog gives the shell to note the hang. */
const SHELL_SETTLE_MS = 3000;
const HANG_ID = 'a'.repeat(32);

/** Memory read back from a slow disk: every thread waits. */
const WAITED: CpuUse = { wallMs: FREEZE_MS, pageMs: 2000, gpuMs: 500, otherMs: 1500 };

const IN_GAME: CaptureContext = {
  entry: 'map',
  search: '?map=x',
  worldId: 'x',
  tick: 4,
  inGame: true,
  booting: false,
};

/** The watchdog worker the subject starts: the test posts its thaw. */
class FakeWorker {
  static last: FakeWorker | null = null;
  private listener: ((event: MessageEvent<Thaw>) => void) | null = null;
  constructor() {
    FakeWorker.last = this;
  }
  addEventListener(type: string, listener: (event: MessageEvent<Thaw>) => void): void {
    if (type === 'message') this.listener = listener;
  }
  postMessage(): void {}
  thaw(thaw: Thaw): void {
    this.listener?.(new MessageEvent('message', { data: thaw }));
  }
}

vi.resetModules();
const { openWatchdog } = await import('../../../../src/diag/capture/watchdog/watchdog.js');
const { setProblemSink } = await import('../../../../src/diag/report/problem.js');

const problems: Problem[] = [];
setProblemSink((problem) => problems.push(problem));

function hang(): DesktopFault {
  return {
    id: HANG_ID,
    trigger: 'renderer-unresponsive',
    at: new Date(Date.now() - FREEZE_MS / 2).toISOString(),
    reason: 'unresponsive',
    exitCode: null,
    durationMs: FREEZE_MS / 2,
    stack: 'at frame (app.js:1:1)',
    url: null,
    gpuStatus: null,
    vitals: null,
    cpu: null,
  };
}

function shellWith(pending: readonly DesktopFault[], cleared: string[] = []): DesktopFaults {
  return {
    pending: () => Promise.resolve(pending),
    clear: (ids) => {
      cleared.push(...ids);
      return Promise.resolve();
    },
    versions: () => Promise.resolve({}),
  };
}

async function thawAfterFreeze(cpu: CpuUse | null = null): Promise<void> {
  openWatchdog('0'.repeat(32));
  const frozenAt = Date.now() - FREEZE_MS;
  FakeWorker.last?.thaw({
    kind: 'thawed',
    freezeMs: FREEZE_MS,
    frozenAt,
    context: IN_GAME,
    afterWake: false,
    cpu,
  });
  await vi.advanceTimersByTimeAsync(SHELL_SETTLE_MS);
}

describe('a freeze the page came back from', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('Worker', FakeWorker);
    problems.length = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, 'desktop');
  });

  it('is not reported in a browser', async () => {
    await thawAfterFreeze();
    expect(problems).toEqual([]);
  });

  it('is not reported on the desktop when the shell saw no hang', async () => {
    Object.assign(window, { desktop: { faults: shellWith([]) } });
    await thawAfterFreeze();
    expect(problems).toEqual([]);
  });

  it("reports the desktop shell's record of the hang, which carries its stack", async () => {
    Object.assign(window, { desktop: { faults: shellWith([hang()]) } });
    await thawAfterFreeze();
    expect(problems.map((problem) => problem.trigger)).toEqual(['renderer-unresponsive']);
  });

  it('leaves unreported, and lets the shell forget, a freeze in which nothing of the game computed', async () => {
    const cleared: string[] = [];
    Object.assign(window, { desktop: { faults: shellWith([hang()], cleared) } });
    await thawAfterFreeze(WAITED);
    expect(problems).toEqual([]);
    expect(cleared).toEqual([HANG_ID]);
    // An endless loop on a machine another program keeps busy too.
    await thawAfterFreeze({ wallMs: FREEZE_MS, pageMs: 14_000, gpuMs: 0, otherMs: 0 });
    expect(problems.map((problem) => problem.facts?.cpu)).toEqual([
      expect.objectContaining({ pageMs: 14_000 }),
    ]);
  });

  it("judges the hang by the shell's own figures where the watchdog got none", async () => {
    const cleared: string[] = [];
    Object.assign(window, { desktop: { faults: shellWith([{ ...hang(), cpu: WAITED }], cleared) } });
    await thawAfterFreeze(null);
    expect(problems).toEqual([]);
    expect(cleared).toEqual([HANG_ID]);
  });

  it('reports a loop that got little of a crowded processor, told by its stack coming at once', async () => {
    const answering = (afterMs: number): DesktopFault => ({
      ...hang(),
      vitals: { [STACK_AFTER_FACT]: afterMs },
    });
    // A page that waited answers when it goes on.
    Object.assign(window, { desktop: { faults: shellWith([answering(4000)]) } });
    await thawAfterFreeze(WAITED);
    expect(problems).toEqual([]);
    Object.assign(window, { desktop: { faults: shellWith([answering(1)]) } });
    await thawAfterFreeze(WAITED);
    expect(problems.map((problem) => problem.trigger)).toEqual(['renderer-unresponsive']);
  });
});

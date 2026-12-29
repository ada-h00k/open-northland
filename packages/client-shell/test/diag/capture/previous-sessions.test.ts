// @vitest-environment jsdom

import {
  type DesktopFault,
  type DesktopFaults,
  STACK_AFTER_FACT,
} from '@open-northland/platform/desktop-faults';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureContext } from '../../../src/diag/capture/context.js';
import { MARKER_STALE_MS } from '../../../src/diag/capture/marker-verdict.js';
import type { FreezeRecord } from '../../../src/diag/capture/watchdog/freeze-records.js';
import { BOOT_FREEZE_REPORT_MS, FREEZE_REPORT_MS } from '../../../src/diag/capture/watchdog/freeze-watch.js';
import type { Problem } from '../../../src/diag/report/problem.js';

const store = vi.hoisted(() => ({
  records: [] as unknown[],
  deleted: [] as string[],
  renderer: null as string | null,
}));
vi.mock('@open-northland/platform/hardware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@open-northland/platform/hardware')>()),
  detectedWebglRenderer: () => store.renderer,
  detectedWebglInfo: () =>
    store.renderer === null ? null : { vendor: null, renderer: store.renderer, webgl: 2 },
}));
vi.mock('../../../src/diag/capture/watchdog/freeze-records.js', () => ({
  readFreezeRecords: () => Promise.resolve(store.records),
  deleteFreezeRecords: (ids: readonly string[]) => {
    store.deleted.push(...ids);
    return Promise.resolve();
  },
}));

// Test files share one module registry, so the fakes above only reach the subject when it is imported
// into a registry cleared of the real modules; its marker store and problem sink come from that graph.
vi.resetModules();
const { reportPreviousSessions } = await import('../../../src/diag/capture/previous-sessions.js');
const { markerKept, writeMarker } = await import('../../../src/diag/capture/session-marker.js');
const { setProblemSink } = await import('../../../src/diag/report/problem.js');

const NOW = 10_000_000;
const LONG_AGO = NOW - 100 * MARKER_STALE_MS;
const OWN = { id: '0'.repeat(32), startedAt: NOW - 1000 };
const BOOTING: CaptureContext = {
  entry: 'map',
  search: '?map=x',
  worldId: null,
  tick: null,
  inGame: false,
  booting: true,
};

function bootFreeze(id: string, lastedMs: number): FreezeRecord {
  return { id, tabId: id, frozenAt: LONG_AGO, seenAt: LONG_AGO + lastedMs, context: BOOTING, cpu: null };
}

function shellFault(id: string, trigger: DesktopFault['trigger'], atMs: number): DesktopFault {
  return {
    id,
    trigger,
    at: new Date(atMs).toISOString(),
    reason: trigger,
    exitCode: null,
    durationMs: null,
    stack: null,
    url: null,
    gpuStatus: null,
    vitals: null,
    cpu: null,
  };
}

const hang = (id: string, atMs: number): DesktopFault => shellFault(id, 'renderer-unresponsive', atMs);

function shellWith(pending: readonly DesktopFault[], cleared: string[] = []): void {
  const faults: DesktopFaults = {
    pending: () => Promise.resolve(pending),
    clear: (ids) => {
      cleared.push(...ids);
      return Promise.resolve();
    },
    versions: () => Promise.resolve({}),
  };
  Object.defineProperty(window, 'desktop', { value: { faults }, configurable: true });
}

let problems: Problem[];

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  problems = [];
  setProblemSink((problem) => problems.push(problem));
  store.records = [];
  store.deleted = [];
  store.renderer = null;
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, 'desktop');
});

describe('reportPreviousSessions', () => {
  it('reports a boot closed while frozen only once it froze for long, for as long as it froze', async () => {
    const short = bootFreeze('a'.repeat(32), BOOT_FREEZE_REPORT_MS / 4);
    const stuck = bootFreeze('b'.repeat(32), BOOT_FREEZE_REPORT_MS + 5000);
    store.records = [short, stuck];
    await reportPreviousSessions(OWN, null);
    expect(problems.map((problem) => [problem.earlier?.id, problem.facts?.freezeMs])).toEqual([
      [stuck.id, BOOT_FREEZE_REPORT_MS + 5000],
    ]);
    expect(store.deleted.sort()).toEqual([short.id, stuck.id]);
  });

  it('forgets a game freeze on a software renderer unless it lasted as long as a stuck boot', async () => {
    store.renderer = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)';
    const playing = { ...BOOTING, inGame: true, booting: false };
    const baked = { ...bootFreeze('7'.repeat(32), 2 * FREEZE_REPORT_MS), context: playing };
    const stuck = { ...bootFreeze('8'.repeat(32), BOOT_FREEZE_REPORT_MS + 5000), context: playing };
    store.records = [baked, stuck];
    await reportPreviousSessions(OWN, null);
    expect(problems.map((problem) => problem.earlier?.id)).toEqual([stuck.id]);
    expect(store.deleted.sort()).toEqual([baked.id, stuck.id]);
  });

  it('forgets a freeze the game only waited through, with the hang the shell saw, but not an endless loop', async () => {
    const playing = { ...BOOTING, inGame: true, booting: false };
    const wallMs = 4 * FREEZE_REPORT_MS;
    const waited = {
      ...bootFreeze('d'.repeat(32), wallMs),
      context: playing,
      cpu: { wallMs, pageMs: wallMs / 10, gpuMs: wallMs / 20, otherMs: wallMs / 10 },
    };
    const looped = {
      ...bootFreeze('e'.repeat(32), wallMs),
      context: playing,
      cpu: { wallMs, pageMs: (wallMs * 3) / 4, gpuMs: 0, otherMs: 0 },
    };
    store.records = [waited, looped];
    writeMarker({
      id: waited.id,
      startedAt: LONG_AGO - 1000,
      beatAt: waited.frozenAt,
      visible: true,
      context: playing,
    });
    const seen = hang('1'.repeat(32), waited.frozenAt + 2 * FREEZE_REPORT_MS);
    const cleared: string[] = [];
    shellWith([seen], cleared);
    await reportPreviousSessions(OWN, null);
    expect(problems.map((problem) => [problem.earlier?.id, problem.facts?.cpu])).toEqual([
      [looped.id, looped.cpu],
    ]);
    expect(cleared).toEqual([seen.id]);
  });

  it('forgets a hang the game only waited through whose page closed right after it went on', async () => {
    // Its marker went with the page, so nothing but the shell's own figures judges the hang.
    const wallMs = 2 * FREEZE_REPORT_MS;
    const idle = { wallMs, pageMs: wallMs / 10, gpuMs: 0, otherMs: 0 };
    const waited = { ...hang('1'.repeat(32), LONG_AGO), cpu: idle };
    const looped = { ...hang('2'.repeat(32), LONG_AGO + 1), cpu: { ...idle, pageMs: wallMs } };
    const cleared: string[] = [];
    shellWith([waited, looped], cleared);
    await reportPreviousSessions(OWN, null);
    expect(problems.map((problem) => problem.earlier?.id)).toEqual([looped.id]);
    expect(cleared.sort()).toEqual([waited.id, looped.id]);
  });

  it("judges a freeze the watchdog got no figures for by those of the shell's hang", async () => {
    const wallMs = 4 * FREEZE_REPORT_MS;
    const playing = { ...BOOTING, inGame: true, booting: false };
    const freeze = { ...bootFreeze('d'.repeat(32), wallMs), context: playing };
    store.records = [freeze];
    const cpu = { wallMs, pageMs: wallMs / 10, gpuMs: 0, otherMs: 0 };
    shellWith([{ ...hang('1'.repeat(32), freeze.frozenAt + 2 * FREEZE_REPORT_MS), cpu }]);
    await reportPreviousSessions(OWN, null);
    expect(problems).toEqual([]);
    expect(store.deleted).toEqual([freeze.id]);
  });

  it('reports a hang whose stack came at once, though the freeze used little of the processor', async () => {
    const wallMs = 4 * FREEZE_REPORT_MS;
    const playing = { ...BOOTING, inGame: true, booting: false };
    const cpu = { wallMs, pageMs: wallMs / 3, gpuMs: 0, otherMs: 0 };
    const freeze = { ...bootFreeze('d'.repeat(32), wallMs), context: playing, cpu };
    store.records = [freeze];
    writeMarker({
      id: freeze.tabId,
      startedAt: LONG_AGO - 1000,
      beatAt: freeze.frozenAt,
      visible: true,
      context: playing,
    });
    const looped = {
      ...hang('1'.repeat(32), freeze.frozenAt + 2 * FREEZE_REPORT_MS),
      cpu,
      vitals: { [STACK_AFTER_FACT]: 1 },
    };
    shellWith([looped]);
    await reportPreviousSessions(OWN, null);
    expect(problems.map((problem) => problem.earlier?.id)).toEqual([looped.id]);
  });

  it('forgets a game that ended without a fault, after or in a short boot freeze, with its marker', async () => {
    const played = bootFreeze('5'.repeat(32), BOOT_FREEZE_REPORT_MS / 4);
    const booted = bootFreeze('6'.repeat(32), BOOT_FREEZE_REPORT_MS / 4);
    const frozen = bootFreeze('4'.repeat(32), BOOT_FREEZE_REPORT_MS / 4);
    store.records = [played, booted, frozen];
    const marker = { startedAt: LONG_AGO - 1000, beatAt: LONG_AGO + 30_000, visible: true };
    const inGame = { ...BOOTING, inGame: true };
    writeMarker({ id: played.id, ...marker, context: { ...inGame, booting: false } });
    writeMarker({ id: booted.id, ...marker, context: BOOTING });
    // Its last beat came before the freeze: the page was closed frozen, as a slow load is.
    writeMarker({ id: frozen.id, ...marker, beatAt: frozen.frozenAt, context: inGame });
    await reportPreviousSessions(OWN, null);
    expect(problems).toEqual([]);
    expect(store.deleted.sort()).toEqual([frozen.id, played.id, booted.id].sort());
    expect([played, booted, frozen].some((record) => markerKept(record.id))).toBe(false);
  });

  it("forgets the shell's hang of a short boot freeze, and leaves this page's own hang to it", async () => {
    const freeze = bootFreeze('c'.repeat(32), BOOT_FREEZE_REPORT_MS / 4);
    store.records = [freeze];
    writeMarker({
      id: freeze.id,
      startedAt: LONG_AGO - 1000,
      beatAt: LONG_AGO,
      visible: true,
      context: BOOTING,
    });
    const theirs = hang('d'.repeat(32), LONG_AGO + 1000);
    const ours = hang('e'.repeat(32), OWN.startedAt + 1);
    const cleared: string[] = [];
    shellWith([theirs, ours], cleared);
    await reportPreviousSessions(OWN, null);
    expect(problems).toEqual([]);
    expect(cleared).toEqual([theirs.id]);
  });

  it("tells the shell's faults of a previous session from those of this page", async () => {
    const before = shellFault('f'.repeat(32), 'error', OWN.startedAt - 1);
    const since = shellFault('1'.repeat(32), 'gpu-gone', OWN.startedAt + 1);
    shellWith([before, since]);
    await reportPreviousSessions(OWN, null);
    expect(problems.map((problem) => [problem.trigger, problem.earlier?.previousSession])).toEqual([
      ['error', true],
      ['gpu-gone', false],
    ]);
  });

  it("keeps a fault of a page just closed frozen for the later sweep, which reports it with that page's log", async () => {
    const tab = '2'.repeat(32);
    const frozenAt = OWN.startedAt - 2 * FREEZE_REPORT_MS;
    const playing = { ...BOOTING, inGame: true, booting: false };
    const freeze: FreezeRecord = {
      id: '3'.repeat(32),
      tabId: tab,
      frozenAt,
      seenAt: OWN.startedAt - 1000,
      context: playing,
      cpu: null,
    };
    store.records = [freeze];
    writeMarker({ id: tab, startedAt: LONG_AGO, beatAt: frozenAt, visible: true, context: playing });
    const gpu = shellFault('9'.repeat(32), 'gpu-gone', frozenAt - 200);
    shellWith([gpu]);
    await reportPreviousSessions(OWN, null);
    expect(problems).toEqual([]);

    vi.spyOn(Date, 'now').mockReturnValue(NOW + MARKER_STALE_MS + 5000);
    await reportPreviousSessions(OWN, null);
    expect(
      problems.map((problem) => [problem.trigger, problem.facts?.freezeMs, problem.earlier?.route?.entry]),
    ).toEqual([['gpu-gone', freeze.seenAt - freeze.frozenAt, 'map']]);
  });

  it('tells whether a page the shell saw hang was visible, how long it ran and when it last beat', async () => {
    const tab = '4'.repeat(32);
    const playing = { ...BOOTING, inGame: true, booting: false };
    const beatAt = LONG_AGO;
    const silentMs = MARKER_STALE_MS - 1000;
    writeMarker({ id: tab, startedAt: beatAt - 1000, beatAt, visible: false, context: playing });
    shellWith([hang('5'.repeat(32), beatAt + silentMs)]);
    await reportPreviousSessions(OWN, null);
    expect(
      problems.map((problem) => [
        problem.trigger,
        problem.facts?.visible,
        problem.facts?.pageUptimeMs,
        problem.facts?.lastBeatBeforeFaultMs,
      ]),
    ).toEqual([['renderer-unresponsive', false, silentMs + 1000, silentMs]]);
  });

  it('reports a page the player ended from outside as the freeze it was ended in, or not at all', async () => {
    const killed = (id: string, atMs: number): DesktopFault => ({
      ...shellFault(id, 'renderer-gone', atMs),
      reason: 'killed',
      exitCode: 1,
    });
    const playing = { ...BOOTING, inGame: true, booting: false };
    const quiet = '6'.repeat(32);
    writeMarker({ id: quiet, startedAt: LONG_AGO - 1000, beatAt: LONG_AGO, visible: true, context: playing });
    const frozen: FreezeRecord = {
      id: '7'.repeat(32),
      tabId: '8'.repeat(32),
      frozenAt: LONG_AGO + 2000,
      seenAt: LONG_AGO + 2000 + 2 * BOOT_FREEZE_REPORT_MS,
      context: playing,
      cpu: null,
    };
    store.records = [frozen];
    writeMarker({
      id: frozen.tabId,
      startedAt: LONG_AGO,
      beatAt: frozen.frozenAt,
      visible: true,
      context: playing,
    });
    const ended = [killed('a'.repeat(32), LONG_AGO + 1000), killed('b'.repeat(32), frozen.seenAt)];
    const cleared: string[] = [];
    shellWith(ended, cleared);
    await reportPreviousSessions(OWN, null);
    expect(
      problems.map((problem) => [problem.trigger, problem.earlier?.id, problem.facts?.pageUptimeMs]),
    ).toEqual([['main-freeze', frozen.id, frozen.frozenAt - LONG_AGO]]);
    expect(cleared.sort()).toEqual(ended.map((fault) => fault.id).sort());
  });

  it("reports an earlier session's GPU process death only where WebGL left the GPU with it", async () => {
    const gone = (id: string, reason: string, exitCode: number, webgl: string): DesktopFault => ({
      ...shellFault(id.repeat(32), 'gpu-gone', LONG_AGO),
      reason,
      exitCode,
      gpuStatus: { webgl },
    });
    const madeGood = [
      gone('a', 'crashed', 34, 'enabled_readback'),
      // The same exit as Linux gives it, and Windows' second GPU process that could not start.
      gone('b', 'abnormal-exit', 34 << 8, 'enabled'),
      gone('c', 'launch-failed', 63, 'enabled'),
    ];
    const givenUp = gone('d', 'crashed', 34, 'disabled_off');
    const cleared: string[] = [];
    shellWith([...madeGood, givenUp], cleared);
    await reportPreviousSessions(OWN, null);
    expect(problems.map((problem) => problem.earlier?.id)).toEqual([givenUp.id]);
    expect(cleared.sort()).toEqual([...madeGood, givenUp].map((fault) => fault.id).sort());
  });

  it('raises no dialog over the graphics notice of a page that started without WebGL', async () => {
    const gone = {
      ...shellFault('d'.repeat(32), 'gpu-gone', LONG_AGO),
      gpuStatus: { webgl: 'disabled_off' },
    };
    shellWith([gone]);
    await reportPreviousSessions(OWN, null);
    store.renderer = 'ANGLE (NVIDIA)';
    await reportPreviousSessions(OWN, null);
    expect(problems.map((problem) => problem.quiet === true)).toEqual([true, false]);
  });

  it('carries what the shell last read of the memory of a crashed page', async () => {
    const vitals = { readBeforeMs: 1200, pagePrivateMib: 4300 };
    shellWith([{ ...shellFault('e'.repeat(32), 'renderer-gone', LONG_AGO), vitals }]);
    await reportPreviousSessions(OWN, null);
    expect(problems.map((problem) => problem.facts?.vitals)).toEqual([vitals]);
  });
});

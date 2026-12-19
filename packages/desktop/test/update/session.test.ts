import { describe, expect, it } from 'vitest';
import type { DownloadResult } from '../../src/update/download.js';
import type { UpdateStage } from '../../src/update/screen.js';
import { type SessionSetup, startUpdateSession } from '../../src/update/session.js';

interface Harness {
  readonly stages: UpdateStage[];
  readonly opened: string[];
  readonly setup: SessionSetup;
  /** Ends the running download. */
  finish: (result: DownloadResult) => void;
  signal: AbortSignal | null;
}

function harness(over: Partial<SessionSetup> = {}): Harness {
  const h: Harness = {
    stages: [],
    opened: [],
    finish: () => {},
    signal: null,
    setup: {
      totalBytes: 100,
      canReplaceItself: true,
      platform: 'windows',
      download: (signal) => {
        h.signal = signal;
        return new Promise((resolve) => {
          h.finish = resolve;
        });
      },
      apply: async () => {},
      openPage: (page) => h.opened.push(page),
      show: (stage) => h.stages.push(stage),
      ...over,
    },
  };
  return h;
}

const kinds = (h: Harness): string[] => h.stages.map((stage) => stage.kind);
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('startUpdateSession', () => {
  it('ends with the running version when the player declines the offer', async () => {
    const h = harness();
    const session = startUpdateSession(h.setup);
    session.act('play');
    expect(await session.ended).toBe('play');
    expect(kinds(h)).toEqual(['offer']);
  });

  it('downloads, hands the file over and ends by leaving for the new version', async () => {
    const applied: string[] = [];
    const h = harness({ apply: async (path) => void applied.push(path) });
    const session = startUpdateSession(h.setup);
    session.act('update');
    h.finish({ ok: true, path: '/updates/setup.exe' });
    expect(await session.ended).toBe('installing');
    expect(applied).toEqual(['/updates/setup.exe']);
    expect(kinds(h)).toEqual(['offer', 'downloading', 'installing']);
  });

  it('offers another try after a failed download, and still lets the player play', async () => {
    const h = harness();
    const session = startUpdateSession(h.setup);
    session.act('update');
    h.finish({ ok: false, reason: 'download' });
    await settle();
    expect(h.stages.at(-1)).toEqual({ kind: 'failed', reason: 'download', totalBytes: 100 });
    session.act('update');
    expect(h.stages.at(-1)?.kind).toBe('downloading');
    session.act('play');
    expect(await session.ended).toBe('play');
  });

  it('cancels the download when the player leaves during it', async () => {
    const h = harness();
    const session = startUpdateSession(h.setup);
    session.act('update');
    session.act('play');
    expect(h.signal?.aborted).toBe(true);
    expect(await session.ended).toBe('play');
    h.finish({ ok: false, reason: 'cancelled' });
    await settle();
    expect(h.stages.at(-1)?.kind).toBe('downloading');
  });

  it('keeps the running version when the installer does not start', async () => {
    const h = harness({
      apply: async () => {
        throw new Error('EACCES');
      },
    });
    const session = startUpdateSession(h.setup);
    session.act('update');
    h.finish({ ok: true, path: '/updates/setup.exe' });
    await settle();
    expect(h.stages.at(-1)).toEqual({ kind: 'failed', reason: 'install', totalBytes: 100 });
    // The same file would fail the same way: only the website and the running version are left.
    session.act('update');
    expect(h.stages.at(-1)?.kind).toBe('failed');
    session.act('play');
    expect(await session.ended).toBe('play');
  });

  it('starts nothing from a window that outlives the choice to play', async () => {
    const h = harness();
    const session = startUpdateSession(h.setup);
    session.act('play');
    await session.ended;
    session.act('update');
    session.act('notes');
    expect(h.signal).toBeNull();
    expect(kinds(h)).toEqual(['offer']);
    expect(h.opened).toEqual([]);
  });

  it('shows a download that throws as a failed one', async () => {
    const h = harness({
      download: async () => {
        throw new Error('EBUSY');
      },
    });
    startUpdateSession(h.setup).act('update');
    await settle();
    expect(h.stages.at(-1)).toEqual({ kind: 'failed', reason: 'download', totalBytes: 100 });
  });

  it('ignores every button once the file is handed over', async () => {
    let handedOver: () => void = () => {};
    const h = harness({ apply: () => new Promise<void>((resolve) => (handedOver = resolve)) });
    const session = startUpdateSession(h.setup);
    session.act('update');
    h.finish({ ok: true, path: '/updates/setup.exe' });
    await settle();
    session.act('play');
    handedOver();
    expect(await session.ended).toBe('installing');
  });

  it('only points a copy that cannot replace itself at the website', async () => {
    const h = harness({ canReplaceItself: false, platform: 'linux' });
    const session = startUpdateSession(h.setup);
    session.act('update');
    session.act('downloadPage');
    session.act('notes');
    expect(h.stages).toEqual([{ kind: 'manual', platform: 'linux' }]);
    expect(h.opened).toEqual(['downloadPage', 'notes']);
  });

  it('shows download progress a megabyte at a time and at the end', async () => {
    const megabyte = 1024 * 1024;
    const total = 3 * megabyte;
    const h = harness({
      totalBytes: total,
      download: async (_signal, onProgress) => {
        for (const received of [1000, megabyte, megabyte + 10, total]) onProgress(received);
        return { ok: false, reason: 'download' };
      },
    });
    startUpdateSession(h.setup).act('update');
    await settle();
    const shown = h.stages.flatMap((stage) => (stage.kind === 'downloading' ? [stage.receivedBytes] : []));
    expect(shown).toEqual([0, megabyte, total]);
  });
});

import type { DownloadResult } from './download.js';
import type { UpdateAction, UpdateStage } from './screen.js';

/** How a session ends: the player goes on with the running version, or this process leaves for the new one. */
export type SessionEnd = 'play' | 'installing';

export interface SessionSetup {
  /** The signed size of the release file. */
  readonly totalBytes: number;
  /** False for a copy that cannot replace its own files; the session then only points at the website. */
  readonly canReplaceItself: boolean;
  readonly platform: 'windows' | 'linux';
  readonly download: (
    signal: AbortSignal,
    onProgress: (receivedBytes: number) => void,
  ) => Promise<DownloadResult>;
  /** Hands the verified file over; a rejection leaves the running version in place. */
  readonly apply: (path: string) => Promise<void>;
  readonly openPage: (page: 'notes' | 'downloadPage') => void;
  readonly show: (stage: UpdateStage) => void;
}

export interface UpdateSession {
  readonly act: (action: UpdateAction) => void;
  readonly ended: Promise<SessionEnd>;
}

/** Progress reaches the window once per this many bytes, not once per network chunk. */
const PROGRESS_STEP_BYTES = 1024 * 1024;

/** One pass through the update window, from the offer to the player's choice or the handover. */
export function startUpdateSession(setup: SessionSetup): UpdateSession {
  let stage: UpdateStage = setup.canReplaceItself
    ? { kind: 'offer' }
    : { kind: 'manual', platform: setup.platform };
  let download: AbortController | null = null;
  // Once ended, the window may stay up for a moment; none of its buttons may start anything then.
  let over = false;
  let resolveEnded: (end: SessionEnd) => void = () => {};
  const ended = new Promise<SessionEnd>((resolve) => {
    resolveEnded = resolve;
  });
  const finish = (end: SessionEnd): void => {
    over = true;
    resolveEnded(end);
  };
  const enter = (next: UpdateStage): void => {
    stage = next;
    setup.show(stage);
  };

  const run = async (): Promise<void> => {
    const controller = new AbortController();
    download = controller;
    const { totalBytes } = setup;
    enter({ kind: 'downloading', receivedBytes: 0, totalBytes });
    let shownBytes = 0;
    let result: DownloadResult;
    try {
      result = await setup.download(controller.signal, (receivedBytes) => {
        if (receivedBytes - shownBytes < PROGRESS_STEP_BYTES && receivedBytes < totalBytes) return;
        shownBytes = receivedBytes;
        if (!controller.signal.aborted) enter({ kind: 'downloading', receivedBytes, totalBytes });
      });
    } catch {
      result = { ok: false, reason: controller.signal.aborted ? 'cancelled' : 'download' };
    }
    download = null;
    if (over) return;
    if (!result.ok) {
      if (result.reason !== 'cancelled') enter({ kind: 'failed', reason: result.reason, totalBytes });
      return;
    }
    enter({ kind: 'installing' });
    try {
      await setup.apply(result.path);
      finish('installing');
    } catch {
      enter({ kind: 'failed', reason: 'install', totalBytes });
    }
  };

  setup.show(stage);
  return {
    ended,
    act: (action) => {
      if (over || stage.kind === 'installing') return;
      if (action === 'notes' || action === 'downloadPage') {
        setup.openPage(action);
        return;
      }
      if (action === 'play') {
        download?.abort();
        finish('play');
        return;
      }
      const startable = stage.kind === 'offer' || (stage.kind === 'failed' && stage.reason !== 'install');
      if (startable) void run();
    },
  };
}

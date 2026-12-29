import { release } from 'node:os';
import { setTimeout } from 'node:timers/promises';
import { CHANGED_FILES_FACT, type CpuUse } from '@open-northland/platform/desktop-faults';
import { app, type BrowserWindow, dialog, type IpcMainInvokeEvent, ipcMain, session } from 'electron';
import { CLEAR_FAULTS_CHANNEL, FAULT_VERSIONS_CHANNEL, PENDING_FAULTS_CHANNEL } from './channels.js';
import { CpuLog } from './cpu-log.js';
import { crashPromptFor } from './crash-prompt.js';
import { hungStack, STACK_AFTER_FACT } from './hung-stack.js';
import { machineFacts } from './machine-facts.js';
import { createCrashReloadGuard } from './reload-guard.js';
import { changedFilesFact, changedShippedFiles } from './shipped-files.js';
import type { FaultStore, FaultUpdate, NewFault, ShellFault } from './store.js';
import { type VitalsReading, vitalsFact } from './vitals.js';

/** Button order of the repeated-crash dialog. */
const RESTART_BUTTON = 0;
const QUIT_BUTTON = 1;

/** Recording a fault must never become a second fault. */
function safely<T>(action: () => T): T | undefined {
  try {
    return action();
  } catch (failure) {
    console.error('Could not record a shell fault:', failure);
    return undefined;
  }
}

/** A reading takes about 0.1 ms (measured on Windows). */
const VITALS_INTERVAL_MS = 5000;
let lastReading: VitalsReading | undefined;
/** Ten minutes of readings: past the longest freeze a player sits through. */
const CPU_READINGS = 120;
/** Readings this far apart have a machine asleep between them. */
const ASLEEP_MS = 3 * VITALS_INTERVAL_MS;
const cpuLog = new CpuLog(CPU_READINGS, ASLEEP_MS);

/** How long Chromium leaves an input unanswered before it calls the page hung. */
const HANG_TIMEOUT_MS = 15_000;

function readVitals(): void {
  safely(() => {
    const atMs = Date.now();
    const processes = app.getAppMetrics();
    lastReading = { atMs, processes, memoryKib: process.getSystemMemoryInfo() };
    cpuLog.add({ atMs, processes });
  });
}

/** What the game's processes computed since `sinceMs`, epoch milliseconds; null when it cannot be told. */
export function cpuUseSince(sinceMs: number): CpuUse | null {
  return safely(() => cpuLog.use(sinceMs, { atMs: Date.now(), processes: app.getAppMetrics() })) ?? null;
}

function lastVitals(): NewFault['vitals'] {
  return lastReading === undefined ? null : vitalsFact(lastReading, Date.now(), process.uptime());
}

function errorFault(error: unknown): NewFault {
  const named = error instanceof Error;
  return {
    trigger: 'error',
    reason: named ? error.name : typeof error,
    exitCode: null,
    durationMs: null,
    stack: named ? (error.stack ?? `${error.name}: ${error.message}`) : String(error),
    url: null,
    gpuStatus: null,
    vitals: null,
    cpu: null,
  };
}

/**
 * Main-process errors and GPU process deaths. The exception monitor leaves
 * Electron's own handler, which shows its error dialog, in charge. Electron only warns about an
 * unhandled rejection, and a listener silences that warning, so this one prints it instead.
 */
export function recordProcessFaults(store: FaultStore): void {
  app.on('will-quit', () => {
    // Chromium writes localStorage to disk on a delay. The windows have closed by now, so this pushes
    // their last writes (a setting, a session marker's removal) out before the process ends.
    if (app.isReady()) session.defaultSession.flushStorageData();
  });
  process.on('uncaughtExceptionMonitor', (error) => safely(() => store.record(errorFault(error))));
  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled rejection in the main process:', reason);
    safely(() => store.record(errorFault(reason)));
  });
  void app.whenReady().then(() => setInterval(readVitals, VITALS_INTERVAL_MS).unref());
  app.on('child-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit' || details.type !== 'GPU') return;
    safely(() =>
      store.record({
        trigger: 'gpu-gone',
        reason: details.reason,
        exitCode: details.exitCode,
        durationMs: null,
        stack: null,
        url: null,
        // Tells a GPU process Chromium gave up on (WebGL off or in software) from one it restarts.
        gpuStatus: { ...app.getGPUFeatureStatus() },
        vitals: lastVitals(),
        cpu: null,
      }),
    );
  });
}

/** How long a report's facts wait for the check of the shipped files; a slow disk leaves it to the next report. */
const CHANGED_FILES_WAIT_MS = 3000;
let changedFiles: Promise<string | null> | undefined;

/** The shipped files the player changed, checked once, when the first report asks. */
function changedFilesInTime(): Promise<string | null> {
  changedFiles ??= changedShippedFiles(process.resourcesPath).then(changedFilesFact, () => null);
  return Promise.race([changedFiles, setTimeout(CHANGED_FILES_WAIT_MS, null)]);
}

/**
 * Build and machine facts for a report; `osRelease` is the kernel's, `osVersion` the system's own
 * number. Free memory is read when the page builds the report, the moment the player saw the problem.
 */
async function shellVersions(): Promise<Readonly<Record<string, string>>> {
  const changed = await changedFilesInTime();
  return {
    ...(changed === null ? {} : { [CHANGED_FILES_FACT]: changed }),
    app: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    osRelease: release(),
    osVersion: process.getSystemVersion(),
    ...machineFacts({
      // Electron declares it only on macOS and Windows.
      arm64Translation: app.runningUnderARM64Translation === true,
      memoryKib: process.getSystemMemoryInfo(),
    }),
  };
}

export interface WindowFaultSetup {
  readonly store: FaultStore;
  /** Where a crashed page reloads to: the shell's first page, so the player lands in the menu. */
  readonly startUrl: string;
  readonly fromGame: (event: IpcMainInvokeEvent) => boolean;
}

/** The game window's renderer crashes and hangs, and the `window.desktop.faults` channels. */
export function watchWindowFaults(win: BrowserWindow, { store, startUrl, fromGame }: WindowFaultSetup): void {
  const contents = win.webContents;
  const guard = createCrashReloadGuard();
  let hang: { readonly id: string; readonly sinceMs: number } | undefined;
  const update = (id: string, patch: FaultUpdate): void => {
    safely(() => store.update(id, patch));
  };

  contents.on('render-process-gone', (_event, details) => {
    const url = contents.getURL();
    hang = undefined;
    safely(() =>
      store.record({
        trigger: 'renderer-gone',
        reason: details.reason,
        exitCode: details.exitCode,
        durationMs: null,
        stack: null,
        url,
        gpuStatus: null,
        vitals: lastVitals(),
        cpu: null,
      }),
    );
    if (win.isDestroyed()) return;
    if (guard.reloadWithoutAsking(Date.now())) {
      void win.loadURL(startUrl);
      return;
    }
    const prompt = crashPromptFor(url, app.getLocale());
    void dialog
      .showMessageBox(win, {
        type: 'error',
        title: prompt.title,
        message: prompt.message,
        buttons: [prompt.restart, prompt.quit],
        defaultId: RESTART_BUTTON,
        cancelId: QUIT_BUTTON,
      })
      .then(({ response }) => {
        if (response === QUIT_BUTTON) app.quit();
        else if (!win.isDestroyed()) void win.loadURL(startUrl);
      });
  });

  // Chromium reports a hang only after its own hang timeout, so the duration counts from that report.
  // The page's events, not the window's: the window adds a hang 5 s after any close the page has not
  // finished, which the leave prompt causes whenever the player stays or answers slowly.
  contents.on('unresponsive', () => {
    if (hang !== undefined) return;
    const fault: ShellFault | undefined = safely(() =>
      store.record({
        trigger: 'renderer-unresponsive',
        reason: 'unresponsive',
        exitCode: null,
        durationMs: null,
        stack: null,
        url: contents.getURL(),
        gpuStatus: null,
        vitals: lastVitals(),
        cpu: cpuUseSince(Date.now() - HANG_TIMEOUT_MS),
      }),
    );
    if (fault === undefined) return;
    const sinceMs = Date.now();
    hang = { id: fault.id, sinceMs };
    void hungStack(contents).then((stack) => {
      if (stack === undefined) return;
      update(fault.id, { stack, vitals: { ...fault.vitals, [STACK_AFTER_FACT]: Date.now() - sinceMs } });
    });
  });
  contents.on('responsive', () => {
    if (hang === undefined) return;
    const { id, sinceMs } = hang;
    // The page may be gone before it can ask: a close the player clicked meanwhile comes first.
    update(id, { durationMs: Date.now() - sinceMs, cpu: cpuUseSince(sinceMs - HANG_TIMEOUT_MS) });
    hang = undefined;
  });

  ipcMain.handle(PENDING_FAULTS_CHANNEL, (event) => {
    if (!fromGame(event)) throw new Error('Refused');
    return store.pending();
  });
  ipcMain.handle(CLEAR_FAULTS_CHANNEL, (event, ids: unknown) => {
    if (!fromGame(event)) throw new Error('Refused');
    store.clear(ids);
  });
  ipcMain.handle(FAULT_VERSIONS_CHANNEL, (event) => {
    if (!fromGame(event)) throw new Error('Refused');
    return shellVersions();
  });
}

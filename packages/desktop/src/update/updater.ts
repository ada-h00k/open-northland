import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, net, shell } from 'electron';
import { externalPageUrl } from '../protocol/routing.js';
import { shellLocaleFor } from '../window/leave-prompt.js';
import type { UpdatableBuild } from './build.js';
import { updateChannel } from './channel.js';
import { UPDATE_ACT_CHANNEL, UPDATE_SCREEN_CHANGED_CHANNEL, UPDATE_SCREEN_CHANNEL } from './channels.js';
import { checkForUpdate, type Fetch } from './check.js';
import { LANGUAGE_TAG, UPDATE_COPY } from './copy.js';
import { clearLeftovers, downloadUpdate } from './download.js';
import { applyUpdate, canReplaceItself, downloadDir, downloadName } from './install.js';
import type { ReleaseUpdate } from './release.js';
import { isUpdateAction, type UpdateContext, type UpdateScreen, updateScreen } from './screen.js';
import { type SessionEnd, startUpdateSession, type UpdateSession } from './session.js';

/** scripts/bundle.mjs emits both beside main.cjs. */
const PAGE_FILE = 'update.html';
const PRELOAD_FILE = 'update-preload.cjs';
const WINDOW_SIZE = { width: 560, height: 420 } as const;

export interface UpdaterSetup {
  readonly build: UpdatableBuild;
  /** The website that serves the update document and the pages the window links to. */
  readonly site: string;
  /** True for a site the environment named, which may be a plain-HTTP test feed. */
  readonly siteOverridden: boolean;
  readonly runningVersion: string;
  /** The profile folder a Windows update is downloaded to. */
  readonly updatesDir: string;
  /** Replaces the channel's key in a test; undefined in every packaged build. */
  readonly publicKey: string | undefined;
}

export interface Updater {
  /**
   * Checks once and, when a newer release is out, shows the window until the player decides. Resolves
   * `installing` when this process is about to leave for the new version, else `play`; the caller then
   * opens the game and calls {@link Updater.dismiss}.
   */
  readonly atStartup: () => Promise<SessionEnd>;
  /** Closes the window a start left open, once another window keeps the app alive. */
  readonly dismiss: () => void;
  /** The same window over the game's menu; false when no newer release could be confirmed. */
  readonly openOver: (parent: BrowserWindow) => Promise<boolean>;
  /** Brings an open update window to the front; false when none is open. */
  readonly focus: () => boolean;
}

interface OpenWindow {
  readonly win: BrowserWindow;
  readonly session: UpdateSession;
  readonly screen: () => UpdateScreen | null;
}

export function createUpdater(setup: UpdaterSetup): Updater {
  const { build, site, runningVersion, updatesDir } = setup;
  const channel = updateChannel(runningVersion);
  const dir = downloadDir(build, updatesDir);
  const fetchOver: Fetch = (url, init) => net.fetch(url, { signal: init.signal, cache: 'no-store' });
  let open: OpenWindow | null = null;

  const fromOpenWindow = (sender: Electron.WebContents): OpenWindow | null =>
    open !== null && !open.win.isDestroyed() && sender === open.win.webContents ? open : null;
  ipcMain.handle(UPDATE_SCREEN_CHANNEL, (event) => fromOpenWindow(event.sender)?.screen() ?? null);
  ipcMain.on(UPDATE_ACT_CHANNEL, (event, action: unknown) => {
    if (isUpdateAction(action)) fromOpenWindow(event.sender)?.session.act(action);
  });

  const check = (): Promise<ReleaseUpdate | null> =>
    checkForUpdate(
      site,
      channel.documentPath,
      {
        target: build.target,
        runningVersion,
        allowInsecureUrls: setup.siteOverridden,
        publicKey: setup.publicKey ?? channel.publicKey,
      },
      fetchOver,
    );

  /** A finished installer of an earlier update, and whatever an interrupted download left. */
  const clearOldDownloads = async (): Promise<void> => {
    if (build.kind === 'installer') await rm(updatesDir, { recursive: true, force: true }).catch(() => {});
    else await clearLeftovers(dir);
  };

  const present = async (
    update: ReleaseUpdate,
    context: UpdateContext,
    parent: BrowserWindow | null,
  ): Promise<SessionEnd> => {
    const locale = shellLocaleFor(parent?.webContents.getURL() ?? '', app.getLocale());
    const copy = UPDATE_COPY[locale];
    const replaceable = await canReplaceItself(build);
    const win = new BrowserWindow({
      ...WINDOW_SIZE,
      useContentSize: true,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      show: false,
      title: 'Open Northland',
      backgroundColor: '#1d1a15',
      ...(parent === null ? {} : { parent, modal: true, minimizable: false }),
      webPreferences: {
        preload: join(__dirname, PRELOAD_FILE),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.removeMenu();
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());

    let screen: UpdateScreen | null = null;
    const session = startUpdateSession({
      totalBytes: update.file.size,
      canReplaceItself: replaceable,
      platform: build.target.platform,
      download: (signal, onProgress) =>
        downloadUpdate({
          file: update.file,
          dir,
          keepAs: downloadName(build, update.file.name),
          fetchFile: fetchOver,
          signal,
          onProgress,
        }),
      apply: async (path) => {
        const relaunch = await applyUpdate(build, path);
        // The installer starts the game itself; a swapped AppImage is started from its own path.
        if (relaunch.kind === 'image') app.relaunch({ execPath: relaunch.execPath });
      },
      openPage: (page) => {
        const url = externalPageUrl(
          page === 'notes'
            ? (channel.notesPage?.(site, locale, update.version) ?? '')
            : channel.downloadPage(site, locale),
        );
        if (url !== null) void shell.openExternal(url);
      },
      show: (stage) => {
        screen = updateScreen(
          stage,
          {
            version: update.version,
            current: runningVersion,
            context,
            lang: LANGUAGE_TAG[locale],
            notes: channel.notesPage !== null,
          },
          copy,
        );
        if (win.isDestroyed()) return;
        win.setProgressBar(screen.progress?.fraction ?? -1);
        win.webContents.send(UPDATE_SCREEN_CHANGED_CHANNEL, screen);
      },
    });
    open = { win, session, screen: () => screen };

    // Leaving the window any way is the choice to go on with the running version.
    let closing = false;
    win.on('close', (event) => {
      if (closing) return;
      event.preventDefault();
      session.act('play');
    });
    win.once('ready-to-show', () => win.show());
    // A page that does not load would never be shown, and its player never asked: play on.
    win.webContents.once('did-fail-load', () => session.act('play'));
    void win.loadFile(join(__dirname, PAGE_FILE));

    const end = await session.ended;
    const close = (): void => {
      closing = true;
      if (!win.isDestroyed()) win.destroy();
      if (open?.win === win) open = null;
    };
    if (end === 'installing') {
      // Closed first: the window's own close handler would otherwise hold the quit back.
      close();
      app.quit();
      return end;
    }
    if (context === 'game') close();
    else dismissStartup = close;
    return end;
  };

  let dismissStartup: (() => void) | null = null;
  let opening = false;
  return {
    atStartup: async () => {
      const [update] = await Promise.all([check(), clearOldDownloads()]);
      return update === null ? 'play' : present(update, 'startup', null);
    },
    dismiss: () => {
      dismissStartup?.();
      dismissStartup = null;
    },
    openOver: async (parent) => {
      if (open !== null) {
        open.win.focus();
        return true;
      }
      // A second press while the first is still asking the site opens nothing more.
      if (opening) return true;
      opening = true;
      const update = await check();
      if (update === null || parent.isDestroyed()) {
        opening = false;
        return update !== null;
      }
      const shown = present(update, 'game', parent);
      void shown
        .catch(() => {})
        .finally(() => {
          opening = false;
        });
      return true;
    },
    focus: () => {
      if (open === null || open.win.isDestroyed()) return false;
      if (open.win.isMinimized()) open.win.restore();
      open.win.focus();
      return true;
    },
  };
}

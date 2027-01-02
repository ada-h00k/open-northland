import type { UpdateCopy } from './copy.js';
import { type DownloadFailure, FREE_SPACE_FACTOR } from './download.js';

/** Where the window was opened: before the game at a start, or over the game's menu. */
export type UpdateContext = 'startup' | 'game';

export type UpdateStage =
  | { readonly kind: 'offer' }
  /** A copy that cannot replace its own files: the player installs the release by hand. */
  | { readonly kind: 'manual'; readonly platform: 'windows' | 'linux' }
  | { readonly kind: 'downloading'; readonly receivedBytes: number; readonly totalBytes: number }
  | { readonly kind: 'installing' }
  | { readonly kind: 'failed'; readonly reason: DownloadFailure | 'install'; readonly totalBytes: number };

export const UPDATE_ACTIONS = ['update', 'play', 'notes', 'downloadPage'] as const;
/** What a button of the window asks for; `play` also stands for leaving the window any other way. */
export type UpdateAction = (typeof UPDATE_ACTIONS)[number];

export function isUpdateAction(value: unknown): value is UpdateAction {
  return UPDATE_ACTIONS.some((action) => action === value);
}

export interface ScreenButton {
  readonly action: UpdateAction;
  readonly label: string;
  readonly primary: boolean;
}

/** One state of the window in the player's language; the page only lays it out. */
export interface UpdateScreen {
  /** A language tag for the document. */
  readonly lang: string;
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly progress: { readonly fraction: number; readonly label: string } | null;
  readonly buttons: readonly ScreenButton[];
}

export interface ScreenFacts {
  readonly version: string;
  readonly current: string;
  readonly context: UpdateContext;
  readonly lang: string;
  /** Whether the website has notes for this version. */
  readonly notes: boolean;
}

const BYTES_PER_MB = 1024 * 1024;
const BYTES_PER_GB = 1024 * BYTES_PER_MB;

function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => String(values[key] ?? whole));
}

export function updateScreen(stage: UpdateStage, facts: ScreenFacts, copy: UpdateCopy): UpdateScreen {
  return { lang: facts.lang, ...screenBody(stage, facts, copy) };
}

function screenBody(stage: UpdateStage, facts: ScreenFacts, copy: UpdateCopy): Omit<UpdateScreen, 'lang'> {
  const text = (template: string, extra: Readonly<Record<string, string | number>> = {}): string =>
    fill(template, { version: facts.version, current: facts.current, ...extra });
  const leave: ScreenButton = {
    action: 'play',
    label: facts.context === 'startup' ? text(copy.playCurrent) : copy.notNow,
    primary: false,
  };
  const notes: readonly ScreenButton[] = facts.notes
    ? [{ action: 'notes', label: copy.notes, primary: false }]
    : [];
  const downloadPage = (primary: boolean): ScreenButton => ({
    action: 'downloadPage',
    label: copy.downloadPage,
    primary,
  });
  switch (stage.kind) {
    case 'offer':
      return {
        heading: text(copy.available),
        paragraphs: [text(copy.yours), text(copy.savesWarning)],
        progress: null,
        buttons: [{ action: 'update', label: copy.update, primary: true }, leave, ...notes],
      };
    case 'manual':
      return {
        heading: text(copy.available),
        paragraphs: [
          text(copy.yours),
          stage.platform === 'windows' ? copy.manualWindows : copy.manualLinux,
          text(copy.savesWarning),
        ],
        progress: null,
        buttons: [downloadPage(true), leave, ...notes],
      };
    case 'downloading': {
      const megabytes = (bytes: number): number => Math.floor(bytes / BYTES_PER_MB);
      return {
        heading: text(copy.downloading),
        paragraphs: [],
        progress: {
          fraction: stage.totalBytes === 0 ? 0 : Math.min(1, stage.receivedBytes / stage.totalBytes),
          label: text(copy.progress, {
            received: megabytes(stage.receivedBytes),
            total: megabytes(stage.totalBytes),
          }),
        },
        buttons: [{ action: 'play', label: copy.cancel, primary: false }],
      };
    }
    case 'installing':
      return { heading: text(copy.installing), paragraphs: [copy.restarts], progress: null, buttons: [] };
    case 'failed':
      return {
        heading: copy.failed,
        paragraphs: [failureText(stage.reason, stage.totalBytes, copy)],
        progress: null,
        buttons:
          stage.reason === 'install'
            ? [downloadPage(true), leave]
            : [{ action: 'update', label: copy.retry, primary: true }, downloadPage(false), leave],
      };
  }
}

function failureText(reason: DownloadFailure | 'install', totalBytes: number, copy: UpdateCopy): string {
  switch (reason) {
    case 'download':
      return copy.failedDownload;
    case 'damaged':
      return copy.failedDamaged;
    case 'disk':
      return fill(copy.failedDisk, { size: ((totalBytes * FREE_SPACE_FACTOR) / BYTES_PER_GB).toFixed(1) });
    case 'install':
      return copy.failedInstall;
  }
}

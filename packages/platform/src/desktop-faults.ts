/** The key of a shell's facts that names the shipped files the player changed; absent where none is. */
export const CHANGED_FILES_FACT = 'changedFiles';

/**
 * The key of a hang's {@link DesktopFault.vitals} with the milliseconds the page took to answer for its
 * stack. Running JavaScript answers at once, so the stack is what hung the page. A page that waits, or sits
 * in native code, answers once it runs JavaScript again: a late stack, or none, names no cause.
 */
export const STACK_AFTER_FACT = 'stackAfterMs';

/** A fault the desktop shell saw from outside the page: the page crashed, was killed or hung. */
export interface DesktopFault {
  /** 32 lowercase hex characters; becomes the report's id. */
  readonly id: string;
  readonly trigger: 'renderer-gone' | 'renderer-unresponsive' | 'gpu-gone' | 'error';
  /** ISO time the shell saw it. */
  readonly at: string;
  /** Electron's `render-process-gone` reason, `unresponsive`, or the main-process error's name. */
  readonly reason: string;
  readonly exitCode: number | null;
  /** How long a hung page stayed unresponsive; null while unknown. */
  readonly durationMs: number | null;
  /** The hung page's JavaScript call stack, or the main-process error's stack. */
  readonly stack: string | null;
  /** The page's URL when it happened. */
  readonly url: string | null;
  /** Chromium's GPU feature status when the GPU process died, else null. */
  readonly gpuStatus: Readonly<Record<string, string>> | null;
  /** The game's processes and the machine's memory shortly before it, else null. */
  readonly vitals: Readonly<Record<string, number>> | null;
  /** What the game's processes computed while the page hung, else null. */
  readonly cpu: CpuUse | null;
}

/** The shell keeps faults across a restart until the page reports or dismisses them. */
export interface DesktopFaults {
  /** Faults recorded and not yet cleared, oldest first. */
  pending(): Promise<readonly DesktopFault[]>;
  clear(ids: readonly string[]): Promise<void>;
  /** App, Electron, Chrome and OS versions, x64 translation and system memory, for a report, with
   *  {@link CHANGED_FILES_FACT} where it holds. */
  versions(): Promise<Readonly<Record<string, string>>>;
}

/** CPU time the game's processes used over a stretch of time, as the desktop shell counts it. */
export interface CpuUse {
  /** The stretch's length without the time the machine slept. */
  readonly wallMs: number;
  /** The page's process, its workers included. */
  readonly pageMs: number;
  readonly gpuMs: number;
  /** The shell and Chromium's helper processes. */
  readonly otherMs: number;
}

/** Where the shell answers with the {@link CpuUse} since the epoch milliseconds of the query's
 *  {@link CPU_SINCE_PARAM}. Fetched instead of called over the bridge, which the page's workers lack. */
export const CPU_USE_PATH = '/__shell/cpu-use';
export const CPU_SINCE_PARAM = 'since';

/** A {@link CpuUse} from outside: the shell's answer, or a record an earlier run left. */
export function parseCpuUse(value: unknown): CpuUse | null {
  if (typeof value !== 'object' || value === null) return null;
  const { wallMs, pageMs, gpuMs, otherMs } = value as Record<string, unknown>;
  return typeof wallMs === 'number' &&
    typeof pageMs === 'number' &&
    typeof gpuMs === 'number' &&
    typeof otherMs === 'number'
    ? { wallMs, pageMs, gpuMs, otherMs }
    : null;
}

import {
  CPU_SINCE_PARAM,
  CPU_USE_PATH,
  type CpuUse,
  parseCpuUse,
} from '@open-northland/platform/desktop-faults';
import { inDesktopShell } from '@open-northland/platform/host';

/** The shell answers from memory; on a machine this slow to answer the freeze is judged without it. */
const ANSWER_TIMEOUT_MS = 2000;

/** An endless loop takes one whole core, and still about half of one beside other busy programs. */
const COMPUTING_CORES = 0.5;

/** What the game's processes computed since `sinceMs`, epoch milliseconds; null in a browser, which
 *  tells nobody. Runs in the page and in its workers. */
export async function cpuUseSince(sinceMs: number): Promise<CpuUse | null> {
  if (!inDesktopShell()) return null;
  try {
    const answer = await fetch(`${CPU_USE_PATH}?${CPU_SINCE_PARAM}=${sinceMs}`, {
      signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
    });
    return answer.ok ? parseCpuUse(await answer.json()) : null;
  } catch {
    return null;
  }
}

/**
 * Whether the game's threads only waited through a silence: together its processes took too little CPU
 * time for any of them to have been computing. The machine stood still then (memory read back from a
 * slow disk, a driver or an audio device that did not answer), and there is nothing in the game to fix.
 */
export function gameOnlyWaited(use: CpuUse | null): boolean {
  if (use === null) return false;
  return use.pageMs + use.gpuMs + use.otherMs < COMPUTING_CORES * use.wallMs;
}

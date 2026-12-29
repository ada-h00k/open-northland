import { REPORT_LIMITS } from '@open-northland/data';
import { diag } from '@open-northland/platform/log';
import { errorText } from '../../error-text.js';
import { type CaptureContext, captureContext, contextRoute, drawnInSoftware } from '../context.js';
import {
  clearDesktopFaults,
  faultOfNoOne,
  noteFaultsOfNoOne,
  pendingDesktopFaults,
  reportDesktopFaults,
} from '../desktop-faults.js';
import { reportLogOf } from '../session-marker.js';
import { freezeWorthReport } from './freeze-watch.js';
import type { Thaw, ToWatchdog } from './protocol.js';

/** How long after a thaw the desktop shell has to note its own view of the hang: it records the
 *  hang's length when the page answers again, which is the moment the page thaws. */
const DESKTOP_HANG_SETTLE_MS = 2000;

export interface Watchdog {
  beat(visible: boolean, context: CaptureContext): void;
}

/**
 * The page's freeze watchdog: a worker of its own that the main thread beats, which keeps a record of
 * a freeze while it lasts and says when it ended. Null where no worker can start.
 */
export function openWatchdog(tabId: string): Watchdog | null {
  let worker: Worker;
  try {
    worker = new Worker(new URL('./watchdog-worker.ts', import.meta.url), { type: 'module' });
  } catch (error) {
    diag.warn('freeze', `the freeze watchdog did not start: ${errorText(error)}`);
    return null;
  }
  worker.addEventListener('message', (event: MessageEvent<Thaw>) => thawed(event.data));
  worker.addEventListener('error', () => diag.warn('freeze', 'the freeze watchdog failed'));
  const post = (message: ToWatchdog): void => worker.postMessage(message);
  post({ kind: 'start', tabId });
  return { beat: (visible, context) => post({ kind: 'beat', visible, context }) };
}

function thawed(thaw: Thaw): void {
  const { freezeMs, context, afterWake, cpu } = thaw;
  diag.warn('freeze', `the page was frozen for ${Math.round(freezeMs)} ms`, {
    freezeMs,
    context,
    afterWake,
    cpu,
  });
  // A freeze the page came back from is only logged: without a stack it names no cause, and the
  // player already has the game back. One the player ended by closing the tab leaves its record to the
  // next start.
  const faults = window.desktop?.faults;
  if (faults === undefined) return;
  const facts = {
    freezeMs: Math.round(freezeMs),
    ...(cpu === null ? {} : { cpu }),
    ...(context === null ? {} : { entry: context.entry, worldId: context.worldId, tick: context.tick }),
  };
  const slow = afterWake || context?.booting === true || captureContext().booting || drawnInSoftware();
  const longEnough = freezeWorthReport(freezeMs, slow);
  // The shell records a hang only once it lasted about twice the watchdog's threshold: when it did,
  // its record with the hung call stack is the report, and the page's facts join it.
  setTimeout(() => {
    void pendingDesktopFaults(faults).then(async (pending) => {
      const nowMs = Date.now();
      const hangs = pending.filter((fault) => {
        const atMs = Date.parse(fault.at);
        return fault.trigger === 'renderer-unresponsive' && atMs >= thaw.frozenAt && atMs <= nowMs;
      });
      // The worker's figures cover the whole freeze; where it got none, the shell's own judge the hang.
      const ofNoOne = hangs.filter((fault) => faultOfNoOne({ ...fault, cpu: cpu ?? fault.cpu }));
      if (longEnough) noteFaultsOfNoOne(ofNoOne);
      // A freeze this page leaves unreported takes the shell's record of it along.
      const dismissed = longEnough ? ofNoOne : hangs;
      await clearDesktopFaults(faults, dismissed);
      const reported = hangs.filter((fault) => !dismissed.includes(fault));
      if (reported.length === 0) return;
      // The shell's record reads as an earlier page's, whose log the report takes: this page's is it.
      const log = reportLogOf(diag, REPORT_LIMITS.logEntries);
      await reportDesktopFaults(faults, reported, {
        previousSession: false,
        facts,
        ...(log === null ? {} : { log }),
        ...(context === null ? {} : { route: contextRoute(context) }),
      });
    });
  }, DESKTOP_HANG_SETTLE_MS);
}

import type { ReportError, ReportLog } from '@open-northland/data';
import {
  type DesktopFault,
  type DesktopFaults,
  STACK_AFTER_FACT,
} from '@open-northland/platform/desktop-faults';
import { detectedWebglInfo } from '@open-northland/platform/hardware';
import { type DiagLog, diag } from '@open-northland/platform/log';
import { routeIdOf } from '../../page/route.js';
import { errorText } from '../error-text.js';
import { type Problem, reportProblem } from '../report/problem.js';
import { gameOnlyWaited } from './cpu-use.js';
import { reportErrorOf } from './report-error.js';

export type ProblemRoute = NonNullable<Problem['earlier']>['route'];

/** What the page itself knew of the moment the shell recorded. */
export interface FaultExtras {
  /** The fault ended a previous page, or happened before this page started. */
  readonly previousSession: boolean;
  readonly log?: ReportLog;
  readonly route?: ProblemRoute;
  readonly facts?: Readonly<Record<string, unknown>>;
}

/** WebGL still drawn by the GPU, in Electron's `getGPUFeatureStatus()`: `enabled`, or `enabled_readback`
 *  where only the page is composed in software. Chromium settles the status before the shell hears of
 *  the death, so where it gives up after repeated GPU process crashes this reads `disabled_off`. */
const WEBGL_STATUS = 'webgl';
const WEBGL_ON_GPU = /^enabled/;
/** How Windows reports a process ended from outside, by the task manager or `taskkill`. */
const KILLED_FROM_OUTSIDE_EXIT_CODE = 1;

/** A loop answers for its stack within 1 ms (measured), a waiting page only when it goes on; the rest is
 *  room for a crowded processor. */
const STACK_AT_ONCE_MS = 250;

/** The hung page was running JavaScript, whatever share of a crowded processor it got. */
function stackCameAtOnce(fault: DesktopFault): boolean {
  const afterMs = fault.vitals?.[STACK_AFTER_FACT];
  return afterMs !== undefined && afterMs <= STACK_AT_ONCE_MS;
}

/**
 * A shell record that leads to no fault: a hang in which the game only waited, a GPU process Chromium
 * replaced, or a process ended from outside. The game may still have a part in the first, as when its own
 * memory makes the machine swap, but the record cannot show it.
 */
export function faultOfNoOne(fault: DesktopFault): boolean {
  if (fault.trigger === 'renderer-unresponsive') return !stackCameAtOnce(fault) && gameOnlyWaited(fault.cpu);
  if (fault.trigger !== 'gpu-gone' && fault.trigger !== 'renderer-gone') return false;
  if (fault.reason === 'killed' && fault.exitCode === KILLED_FROM_OUTSIDE_EXIT_CODE) return true;
  return fault.trigger === 'gpu-gone' && WEBGL_ON_GPU.test(fault.gpuStatus?.[WEBGL_STATUS] ?? '');
}

/** Logs what the shell recorded of `faults`, which nothing reports, for a report the player sends later. */
export function noteFaultsOfNoOne(faults: readonly DesktopFault[], log: Pick<DiagLog, 'info'> = diag): void {
  for (const { trigger, reason, exitCode, at, cpu, vitals } of faults)
    log.info('crash', `the desktop shell recorded ${trigger} (${reason}), not reported by itself`, {
      exitCode,
      at,
      ...(cpu === null ? {} : { cpu }),
      ...(vitals === null ? {} : { vitals }),
    });
}

/** The first line of a stack is its error's `name: message`. */
function firstLine(text: string): string {
  const end = text.indexOf('\n');
  return end === -1 ? text : text.slice(0, end);
}

function faultError(fault: DesktopFault): ReportError | undefined {
  switch (fault.trigger) {
    case 'error':
      return reportErrorOf('desktop', {
        name: fault.reason,
        message: fault.stack === null ? fault.reason : firstLine(fault.stack),
        ...(fault.stack === null ? {} : { stack: fault.stack }),
      });
    // The hung page's call stack says where it was stuck, which is what the report groups by.
    case 'renderer-unresponsive':
      return fault.stack === null
        ? undefined
        : reportErrorOf('main', {
            name: 'Unresponsive',
            message: 'the page stopped responding',
            stack: fault.stack,
          });
    case 'renderer-gone':
    case 'gpu-gone':
      return undefined;
  }
}

function routeOfUrl(url: string | null): ProblemRoute {
  if (url === null) return undefined;
  try {
    const params = new URL(url).searchParams;
    return { entry: routeIdOf(params), params: Object.fromEntries(params) };
  } catch {
    return undefined;
  }
}

export function desktopFaultProblem(fault: DesktopFault, extras: FaultExtras): Problem {
  const error = faultError(fault);
  const route = extras.route ?? routeOfUrl(fault.url);
  return {
    trigger: fault.trigger,
    ...(error === undefined ? {} : { error }),
    // A page started without WebGL shows the graphics notice, which says it already.
    ...(fault.trigger === 'gpu-gone' && detectedWebglInfo() === null ? { quiet: true } : {}),
    facts: {
      reason: fault.reason,
      exitCode: fault.exitCode,
      durationMs: fault.durationMs,
      ...(fault.gpuStatus === null ? {} : { gpuStatus: fault.gpuStatus }),
      ...(fault.vitals === null ? {} : { vitals: fault.vitals }),
      ...(fault.cpu === null ? {} : { cpu: fault.cpu }),
      ...extras.facts,
    },
    earlier: {
      id: fault.id,
      at: fault.at,
      previousSession: extras.previousSession,
      ...(extras.log === undefined ? {} : { log: extras.log }),
      ...(route === undefined ? {} : { route }),
    },
  };
}

/**
 * Hand the faults the shell recorded of one moment to the report flow as one problem, and let the
 * shell forget them: a hang's call stack is what the report groups by, so a fault carrying one leads,
 * and the others' reasons ride along as facts. The report flow keeps its own copy.
 */
export async function reportDesktopFaults(
  faults: DesktopFaults,
  group: readonly DesktopFault[],
  extras: FaultExtras,
): Promise<void> {
  const lead = group.find((fault) => fault.stack !== null) ?? group[0];
  if (lead === undefined) return;
  const others = group.filter((fault) => fault !== lead);
  const alsoRecorded = others.map(({ trigger, reason, exitCode, at }) => ({ trigger, reason, exitCode, at }));
  reportProblem(
    desktopFaultProblem(lead, {
      ...extras,
      ...(alsoRecorded.length === 0 ? {} : { facts: { ...extras.facts, alsoRecorded } }),
    }),
  );
  await clearDesktopFaults(faults, group);
}

/** Let the shell forget `group` unreported. */
export async function clearDesktopFaults(
  faults: DesktopFaults,
  group: readonly DesktopFault[],
): Promise<void> {
  if (group.length === 0) return;
  const ids = group.map((fault) => fault.id);
  try {
    await faults.clear(ids);
  } catch (error) {
    diag.warn('crash', `the desktop shell kept faults ${ids.join(', ')}: ${errorText(error)}`);
  }
}

export async function pendingDesktopFaults(faults: DesktopFaults): Promise<readonly DesktopFault[]> {
  try {
    return await faults.pending();
  } catch (error) {
    diag.warn('crash', `the desktop shell's faults could not be read: ${errorText(error)}`);
    return [];
  }
}

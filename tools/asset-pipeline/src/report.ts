import { AsyncLocalStorage } from 'node:async_hooks';

/** A deliverable a conversion could not make: the stage that owns it, what it is, and why. */
export interface MissingDeliverable {
  readonly stage: string;
  readonly subject: string;
  readonly reason: string;
}

/**
 * What one conversion left out. A missing deliverable makes the output incomplete; a note is a warning
 * that changes nothing the output ships, such as an overlay kept out or a fallback that serves the same.
 */
export interface ConversionReport {
  readonly missing: readonly MissingDeliverable[];
  readonly notes: readonly string[];
}

/** One thing a stage reported: a missing deliverable, or a note's text. */
export type Reported = MissingDeliverable | string;

interface Collecting {
  readonly reported: Reported[];
  /** Whether the reports wait for {@link replayReports} instead of reaching the log. */
  readonly held: boolean;
}

/** The report of the conversion running in this async context; the stages record into it without
 *  threading it through every signature. */
const current = new AsyncLocalStorage<Collecting>();

/** Run `convert` and return its result with what it reported, however deep in its stages. */
export async function collectReport<T>(
  convert: () => Promise<T>,
): Promise<{ readonly result: T; readonly report: ConversionReport }> {
  const reported: Reported[] = [];
  const result = await current.run({ reported, held: false }, convert);
  return {
    result,
    report: {
      missing: reported.filter((entry) => typeof entry !== 'string'),
      notes: reported.filter((entry) => typeof entry === 'string'),
    },
  };
}

/** How `work` ended, with what it reported on the way: nothing is logged until {@link replayReports}. */
export interface HeldOutcome<T> {
  readonly outcome: PromiseSettledResult<T>;
  readonly reported: readonly Reported[];
}

/** Run `work` and hold its reports back, so work done side by side can report in its own order. */
export async function holdReports<T>(work: () => Promise<T>): Promise<HeldOutcome<T>> {
  const reported: Reported[] = [];
  const [outcome] = await Promise.allSettled([current.run({ reported, held: true }, work)]);
  return { outcome, reported };
}

/** Report `reported` in the running conversion as if its stage had just done so. */
export function replayReports(reported: readonly Reported[]): void {
  for (const entry of reported) report(entry);
}

/** Whether the conversion made every deliverable. */
export function isComplete(report: ConversionReport): boolean {
  return report.missing.length === 0;
}

/** Record a deliverable the run skipped, logged as `[pipeline] <stage>: skipped <subject>: <reason>`. */
export function reportMissing(stage: string, subject: string, reason: string): void {
  report({ stage, subject, reason });
}

/** Record a warning that leaves the output whole, logged as `[pipeline] <message>`. */
export function reportNote(message: string): void {
  report(message);
}

function report(entry: Reported): void {
  const collecting = current.getStore();
  collecting?.reported.push(entry);
  if (collecting?.held) return;
  console.warn(
    typeof entry === 'string'
      ? `[pipeline] ${entry}`
      : `[pipeline] ${entry.stage}: skipped ${entry.subject}: ${entry.reason}`,
  );
}

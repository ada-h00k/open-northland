import { COUNT_PLACEHOLDER, withFirstPlaceholder } from '@open-northland/content/map/strings';
import {
  type ContestStanding,
  type InfoLineView,
  type MatchGoalProgress,
  TICKS_PER_SECOND,
} from '@open-northland/sim';
import { formatCountdown, secondsLeft, withCountdown } from './countdown.js';

/**
 * One info line's text: the map's string with its first `%d` replaced by the live count and the
 * second by the line's `extra` (reading: the original prints through its `printf` with those two
 * arguments, a plain string getting zeros). A string the map's table lacks prints its id.
 */
export function formatInfoLine(text: string | undefined, line: InfoLineView): string {
  let out = text ?? `#${line.stringId}`;
  for (const value of [line.count, line.extra])
    out = withFirstPlaceholder(out, COUNT_PLACEHOLDER, String(value));
  return out;
}

/** A map may publish free text without a target; only explicit counts get a progress bar. */
export type MissionInfoRow =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'progress'; readonly label: string; readonly have: number; readonly need: number }
  | { readonly kind: 'contest'; readonly label: string; readonly seats: readonly ContestSeatRow[] };

/** What a player of a contest is to the reader; null for a reader who plays none of its seats. */
export type ContestRelation = 'self' | 'ally' | 'rival' | null;

/** One player's line of a contest. */
export interface ContestSeatRow {
  readonly name: string;
  readonly relation: ContestRelation;
  /** His player colour as CSS. */
  readonly colour: string;
  /** His points in the map's own words. */
  readonly score: string;
  readonly have: number;
  readonly need: number;
  /** How long he has stood on the ground that earns points, null while he does not; absent for a contest
   *  without such a ground. */
  readonly held?: string | null;
}

/** A contest's score in the map's words, parted at its count: what is counted, and the count with what
 *  follows it. A text without a count reads as `points/need`. */
export function contestScore(
  text: string | undefined,
  { points, need, extra }: Pick<ContestStanding, 'points' | 'need' | 'extra'>,
): { readonly label: string; readonly score: string } {
  const at = text?.indexOf(COUNT_PLACEHOLDER) ?? -1;
  if (text === undefined || at < 0) return { label: text ?? '', score: `${points}/${need}` };
  const counted = withFirstPlaceholder(text.slice(at), COUNT_PLACEHOLDER, String(points));
  return {
    label: labelOf(text.slice(0, at)),
    score: withFirstPlaceholder(counted, COUNT_PLACEHOLDER, String(extra))
      .trim()
      // A map that writes tens as `%d0` counts nothing as 0, not 00.
      .replace(/^0+(?=\d)/u, ''),
  };
}

const labelOf = (text: string): string =>
  text
    .trim()
    .replace(/[:：]$/u, '')
    .trim();

/** How long a player has held the contest's ground at `tick`. */
export function heldFor(sinceTick: number, tick: number): string {
  return formatCountdown(Math.floor((tick - sinceTick) / TICKS_PER_SECOND));
}

export function goalProgressRows(
  rows: readonly MatchGoalProgress[],
  naming: {
    readonly good: (typeId: number) => string | undefined;
    readonly inhabitants: string;
    readonly soldiers: string;
  },
): MissionInfoRow[] {
  return rows.map((row) => ({
    kind: 'progress',
    label:
      row.kind === 'goods'
        ? (naming.good(row.good) ?? `#${row.good}`)
        : row.soldiers
          ? naming.soldiers
          : naming.inhabitants,
    have: row.have,
    need: row.need,
  }));
}

/** Presentation convention: an authored trailing `%d/target` becomes a counter. Other templates
 * retain their complete formatted text; numbers in prose never imply a victory condition. A countdown
 * line prints its time left at `tick` at its first `%t`. */
export function infoLineRows(
  lines: readonly InfoLineView[],
  textOf: (stringId: number) => string | undefined,
  tick: number,
): MissionInfoRow[] {
  return lines.map((line) => {
    const authored = textOf(line.stringId);
    if (line.endsAtTick !== undefined) {
      const timed = withCountdown(authored ?? `#${line.stringId}`, secondsLeft(line.endsAtTick, tick));
      return { kind: 'text', text: formatInfoLine(timed, line) };
    }
    const ratio = authored?.match(/^([^%]+?)\s*%d\s*\/\s*(\d+|%d)\s*$/u);
    if (ratio !== undefined && ratio !== null) {
      const label = labelOf(ratio[1] ?? '');
      const need = ratio[2] === COUNT_PLACEHOLDER ? line.extra : Number(ratio[2]);
      if (label && Number.isSafeInteger(need) && need > 0 && line.count >= 0) {
        return { kind: 'progress', label, have: line.count, need };
      }
    }
    return { kind: 'text', text: formatInfoLine(authored, line) };
  });
}

/** A player's info lines as the goal panel's rows, then `after`: the same array while neither input
 *  changed nor a countdown among the lines passed a second, so the panel keeps its list. */
export function createInfoRows(
  textOf: (stringId: number) => string | undefined,
): (
  lines: readonly InfoLineView[],
  after: readonly MissionInfoRow[],
  tick: number,
) => readonly MissionInfoRow[] {
  let lastLines: readonly InfoLineView[] | null = null;
  let lastAfter: readonly MissionInfoRow[] | null = null;
  let lastSeconds = '';
  let rows: readonly MissionInfoRow[] = [];
  return (lines, after, tick) => {
    const seconds = lines
      .flatMap((line) => (line.endsAtTick === undefined ? [] : [secondsLeft(line.endsAtTick, tick)]))
      .join();
    if (lines !== lastLines || after !== lastAfter || seconds !== lastSeconds) {
      lastLines = lines;
      lastAfter = after;
      lastSeconds = seconds;
      rows = [...infoLineRows(lines, textOf, tick), ...after];
    }
    return rows;
  };
}

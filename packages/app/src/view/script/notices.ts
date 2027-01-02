import { formatMessage, messages } from '@open-northland/i18n';
import type { MapNotice, SimEvent } from '@open-northland/sim';
import { type CentreNoticeText, createCentreNotice } from '../../hud/dom/centre-notice.js';
import { type ContestNaming, contestNoticesOf } from './contest.js';

/** The centre-screen notices a batch of sim events raises for a viewer of `seat`, in order: a rule's
 *  for that seat or every seat. A viewer of every seat (null) sees each. */
export function mapNoticesOf(events: readonly SimEvent[], seat: number | null): MapNotice[] {
  const out: MapNotice[] = [];
  for (const event of events) {
    if (event.kind !== 'missionNotice') continue;
    if (seat === null || event.seat === null || event.seat === seat) out.push(event.notice);
  }
  return out;
}

/** The notice's words from the map's string table; null when the table lacks its title. A detail the
 *  table lacks is left out. */
function noticeText(
  notice: MapNotice,
  mapText: (stringId: number) => string | undefined,
): CentreNoticeText | null {
  const title = mapText(notice.title);
  if (title === undefined) return null;
  const detail = notice.detail === undefined ? undefined : mapText(notice.detail);
  return detail === undefined ? { title } : { title, detail };
}

/** How long one notice stands, fade in and out included; foundation.css animates over the same. */
export const NOTICE_SHOWN_MS = 5000;

/** One showing of a notice: a notice shown again is a new showing, so its fade starts over. */
interface NoticeShowing<T> {
  readonly notice: T;
  readonly sinceMs: number;
}

/** Notices shown one at a time, each for {@link NOTICE_SHOWN_MS}, the rest waiting in order. `same`
 *  tells two notices apart. */
export class NoticeQueue<T> {
  private readonly waiting: T[] = [];
  private shown: NoticeShowing<T> | null = null;

  constructor(private readonly same: (a: T, b: T) => boolean = Object.is) {}

  /** Queue `notice`, unless the same one already waits. */
  push(notice: T): void {
    if (!this.waiting.some((waiting) => this.same(waiting, notice))) this.waiting.push(notice);
  }

  /** The showing standing at `nowMs`, null while none waits. */
  current(nowMs: number): NoticeShowing<T> | null {
    if (this.shown !== null && nowMs - this.shown.sinceMs >= NOTICE_SHOWN_MS) this.shown = null;
    if (this.shown === null) {
      const next = this.waiting.shift();
      if (next !== undefined) this.shown = { notice: next, sinceMs: nowMs };
    }
    return this.shown;
  }
}

/** The centre-screen words of the sandstorms a batch of events calls over a viewer of `seat`, with who
 *  called each: his own, and one that caught his fighters. A viewer of every seat (null) reads each. */
export function stormNoticesOf(
  events: readonly SimEvent[],
  seat: number | null,
  seatName: (player: number) => string,
): CentreNoticeText[] {
  const copy = messages().hud.sandstorm;
  return events.flatMap((event) =>
    event.kind === 'sandstormCalled' && (seat === null || event.seats.includes(seat))
      ? [{ title: copy.name, detail: formatMessage(copy.notice, { player: seatName(event.player) }) }]
      : [],
  );
}

/** The centre-screen words of the rites a batch of events calls down, with who called each. Every seat reads
 *  them: a rite works all over the map, and an enemy may wait it out. */
export function riteNoticesOf(
  events: readonly SimEvent[],
  seatName: (player: number) => string,
): CentreNoticeText[] {
  const copy = messages().hud.buildingPanel.rites;
  return events.flatMap((event) =>
    event.kind === 'riteCalled'
      ? [
          {
            title: copy.names[event.rite],
            detail: formatMessage(copy.notice, { player: seatName(event.player) }),
            icon: event.rite,
          },
        ]
      : [],
  );
}

/** The centre-screen words of the players, people and computers, a batch of events saw give the match up. The
 *  viewer playing the `seat` that gave up reads none: the match's summary opens over it. */
export function surrenderNoticesOf(
  events: readonly SimEvent[],
  seat: number | null,
  seatName: (player: number) => string,
): CentreNoticeText[] {
  const title = messages().hud.seatSurrendered;
  return events.flatMap((event) =>
    event.kind === 'playerSurrendered' && event.player !== seat
      ? [{ title, detail: seatName(event.player) }]
      : [],
  );
}

export const sameNotice = (a: CentreNoticeText, b: CentreNoticeText): boolean =>
  a.title === b.title && a.detail === b.detail;

export interface ScriptNoticesDeps {
  readonly plane: HTMLElement;
  /** The map's own strings by id, in the player's map text language; the notices' words. */
  readonly mapText: (stringId: number) => string | undefined;
  readonly now: () => number;
  /** The seat whose rules' notices show; null for a viewer of every seat. */
  readonly seat: () => number | null;
  /** What a seat is called on screen: a person's nick, else the seat's own name. */
  readonly seatName: (player: number) => string;
  /** Who gained a point, in a map whose players contest them. */
  readonly contest: ContestNaming;
}

/** The centre-screen notices a map's rules, its contest's points, the sandstorms, the players' rites and their
 *  surrenders raise, one at a time in that order. */
export interface ScriptNotices {
  onEvents(events: readonly SimEvent[]): void;
  /** Once a frame. */
  frame(): void;
  dispose(): void;
}

export function mountScriptNotices(deps: ScriptNoticesDeps): ScriptNotices {
  const queue = new NoticeQueue<CentreNoticeText>(sameNotice);
  const banner = createCentreNotice(deps.plane, NOTICE_SHOWN_MS);
  let showing: NoticeShowing<CentreNoticeText> | null = null;
  return {
    onEvents(events) {
      // A notice the map has no words for takes no turn on screen.
      const seat = deps.seat();
      for (const notice of mapNoticesOf(events, seat)) {
        const text = noticeText(notice, deps.mapText);
        if (text !== null) queue.push(text);
      }
      for (const text of contestNoticesOf(events, deps.contest)) queue.push(text);
      for (const text of stormNoticesOf(events, seat, deps.seatName)) queue.push(text);
      for (const text of riteNoticesOf(events, deps.seatName)) queue.push(text);
      for (const text of surrenderNoticesOf(events, seat, deps.seatName)) queue.push(text);
    },
    frame() {
      const next = queue.current(deps.now());
      if (next !== showing) {
        showing = next;
        // A fresh object for every showing, so a notice shown again restarts its fade.
        banner.show(next === null ? null : { ...next.notice });
      }
    },
    dispose() {
      banner.dispose();
    },
  };
}

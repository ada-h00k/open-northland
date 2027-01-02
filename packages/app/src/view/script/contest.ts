import { teamColourVersion } from '@open-northland/client-shell/accessibility/team-colour';
import { formatMessage, messages } from '@open-northland/i18n';
import type { ContestStanding, SimEvent } from '@open-northland/sim';
import {
  type ContestRelation,
  type ContestSeatRow,
  contestScore,
  heldFor,
  type MissionInfoRow,
} from '@open-northland/world/game/map/info-lines';
import type { CentreNoticeText } from '../../hud/dom/centre-notice.js';

/** Who the players of a map's contest are to the one at the screen. */
export interface ContestNaming {
  /** The seat the viewer plays; null for one who only watches. */
  readonly self: () => number | null;
  readonly seatName: (player: number) => string;
  /** A seat's player colour as CSS. */
  readonly seatColour: (player: number) => string;
  readonly allied: (a: number, b: number) => boolean;
  /** The map's own string by id. */
  readonly mapText: (stringId: number) => string | undefined;
}

function relationOf(player: number, naming: ContestNaming): ContestRelation {
  const self = naming.self();
  if (self === null) return null;
  if (player === self) return 'self';
  return naming.allied(self, player) ? 'ally' : 'rival';
}

/** The contest's players for the goal list at `tick`, the viewer's own first and his allies next. */
export function contestRow(
  standings: readonly ContestStanding[],
  naming: ContestNaming,
  tick: number,
): MissionInfoRow | null {
  const [first] = standings;
  if (first === undefined) return null;
  const order: readonly ContestRelation[] = ['self', 'ally', 'rival', null];
  const seats = standings
    .map((standing): ContestSeatRow => {
      const { player, points, need, ground, heldSinceTick } = standing;
      return {
        name: naming.seatName(player),
        relation: relationOf(player, naming),
        colour: naming.seatColour(player),
        score: contestScore(naming.mapText(standing.stringId), standing).score,
        have: points,
        need,
        ...(ground ? { held: heldSinceTick === undefined ? null : heldFor(heldSinceTick, tick) } : {}),
      };
    })
    .sort((a, b) => order.indexOf(a.relation) - order.indexOf(b.relation));
  return { kind: 'contest', label: contestScore(naming.mapText(first.stringId), first).label, seats };
}

/** `rest`, the goal panel's other rows, under the contest's: the same array while the answer, the tick, the
 *  viewer and the colours stand, so the panel keeps its list. */
export function createContestRows(
  naming: ContestNaming,
): (
  standings: readonly ContestStanding[],
  rest: readonly MissionInfoRow[],
  tick: number,
) => readonly MissionInfoRow[] {
  let lastStandings: readonly ContestStanding[] | null = null;
  let lastRest: readonly MissionInfoRow[] | null = null;
  let lastTick = Number.NaN;
  let lastSelf: number | null = null;
  let lastColours = 0;
  let rows: readonly MissionInfoRow[] = [];
  return (standings, rest, tick) => {
    const self = naming.self();
    const colours = teamColourVersion();
    if (
      standings !== lastStandings ||
      rest !== lastRest ||
      tick !== lastTick ||
      self !== lastSelf ||
      colours !== lastColours
    ) {
      lastStandings = standings;
      lastRest = rest;
      lastTick = tick;
      lastSelf = self;
      lastColours = colours;
      const contest = contestRow(standings, naming, tick);
      rows = contest === null ? rest : [contest, ...rest];
    }
    return rows;
  };
}

/** The centre-screen words of the points a batch of events gave, one notice for all who gained together:
 *  whose point it is in the title, and how he stands now below. */
export function contestNoticesOf(events: readonly SimEvent[], naming: ContestNaming): CentreNoticeText[] {
  const copy = messages().hud.missionBook.contest;
  return events.flatMap((event) => {
    if (event.kind !== 'contestPoints') return [];
    const gained = event.standings.map((standing) => ({
      relation: relationOf(standing.player, naming),
      name: naming.seatName(standing.player),
      ...contestScore(naming.mapText(standing.stringId), standing),
    }));
    const [only, ...more] = gained;
    if (only === undefined) return [];
    const scoreOf = ({ relation, name, score }: (typeof gained)[number]): string =>
      formatMessage(copy.scoreOf, { player: relation === 'self' ? copy.you : name, score });
    if (more.length > 0) return [{ title: copy.pointsGained, detail: gained.map(scoreOf).join(', ') }];
    return [{ title: copy.pointGained[only.relation ?? 'watched'], detail: scoreOf(only) }];
  });
}

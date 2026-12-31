import type { ServerMessage } from '@open-northland/net-protocol';
import type { Member } from '../member.js';
import type { RankedMatchPlayer, RankedSettlement } from './match.js';

/** How long after a match its players can still be told what became of it. */
export const RESULT_KEPT_MS = 10 * 60_000;

export interface DecidedMatch {
  readonly players: readonly (Pick<Member, 'token'> & Pick<RankedMatchPlayer, 'account' | 'nick'>)[];
  /** The tokens of those who watched it to its end. */
  readonly observers: readonly string[];
  readonly verdict: Extract<ServerMessage, { kind: 'rankedDecided' }>;
}

interface KeptMatch extends DecidedMatch {
  readonly until: number;
  /** What the accounts server last said of it; null until it did. */
  result: Extract<ServerMessage, { kind: 'rankedResult' }> | null;
}

/** The matches decided in the last minutes, for what the accounts server says of them later and for their
 *  players and observers, who may have left the room or lost their link by then. */
export class RankedResults {
  private readonly matches = new Map<string, KeptMatch>();

  constructor(private readonly tell: (token: string, message: ServerMessage) => void) {}

  keep(match: DecidedMatch, now: number): void {
    this.matches.set(match.verdict.matchId, { ...match, until: now + RESULT_KEPT_MS, result: null });
  }

  settled(matchId: string, { state, changes }: RankedSettlement): void {
    const match = this.matches.get(matchId);
    if (match === undefined) return;
    const named = changes.flatMap((change) => {
      const player = match.players.find(({ account }) => account === change.account);
      return player === undefined ? [] : [{ ...change, nick: player.nick }];
    });
    match.result = {
      kind: 'rankedResult',
      matchId,
      state,
      ...(named.length === 0 ? {} : { changes: named }),
    };
    for (const token of audienceOf(match)) this.tell(token, match.result);
  }

  /** Tell somebody who is back on a new connection how the last match they were in ended, unless they are in the
   *  middle of another by now; `matchId` names the match of the room they came back to. */
  repeat(token: string, matchId: string | null): void {
    let last: KeptMatch | undefined;
    for (const match of this.matches.values()) if (audienceOf(match).includes(token)) last = match;
    if (last === undefined || (matchId !== null && matchId !== last.verdict.matchId)) return;
    this.tell(token, last.verdict);
    if (last.result !== null) this.tell(token, last.result);
  }

  forgetOld(now: number): void {
    for (const [matchId, { until }] of this.matches) if (now >= until) this.matches.delete(matchId);
  }
}

function audienceOf({ players, observers }: DecidedMatch): readonly string[] {
  return [...players.map(({ token }) => token), ...observers];
}

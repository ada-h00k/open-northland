import { canExpel, expulsionVotesNeeded } from '@open-northland/net-protocol';
import type { Member } from '../member.js';
import type { EndedVote, KickOutcome, KickTally, PassedKick } from './kick-vote.js';

/** How long a vote on a player who is there takes yeses: time for the others to read of it in the chat and find
 *  the window it is held in. A design value. */
export const EXPULSION_VOTE_MS = 2 * 60_000;
/** How long after opening a vote a player may open the next, unless the first passes. Every vote is told to the
 *  whole room, so nobody can keep asking. A design value. */
export const EXPULSION_REST_MS = 3 * 60_000;

const MS_PER_SECOND = 1000;

interface OpenVote {
  /** The token of whoever said the first yes. */
  readonly opener: string;
  readonly voters: Set<string>;
  readonly closesAt: number;
}

type Members = ReadonlyMap<string, Member>;

/**
 * The votes to put out a player who is there: one who ruins the game for the others, whom no wait ever makes
 * votable. The first yes opens a vote for `EXPULSION_VOTE_MS`. It passes once the yeses of connected players
 * reach a strict majority of all the seated ones, the target and the disconnected included: nobody is put out
 * because others were away.
 */
export class ExpulsionVotes {
  /** By target token. */
  private readonly votes = new Map<string, OpenVote>();
  /** By opener token, until when. */
  private readonly rests = new Map<string, number>();

  isOpenOn(target: Member): boolean {
    return this.votes.has(target.token);
  }

  /** `voter`'s yes to put `target` out, which opens the vote unless it is open, or with `yes` false its
   *  withdrawal; `ended` when that was the last yes. */
  cast(members: Members, voter: Member, target: Member, yes: boolean, now: number): KickOutcome {
    let vote = this.votes.get(target.token);
    if (!yes) {
      if (vote === undefined || !vote.voters.delete(voter.token))
        return { refused: { code: 'noVoteToWithdraw', nick: target.nick } };
      if (vote.voters.size === 0) {
        this.votes.delete(target.token);
        return { ended: endedOn(target) };
      }
    } else if (vote === undefined) {
      const restMs = (this.rests.get(voter.token) ?? now) - now;
      if (restMs > 0) return { refused: { code: 'voteTooSoon', seconds: Math.ceil(restMs / MS_PER_SECOND) } };
      vote = { opener: voter.token, voters: new Set([voter.token]), closesAt: now + EXPULSION_VOTE_MS };
      this.votes.set(target.token, vote);
      this.rests.set(voter.token, now + EXPULSION_REST_MS);
    } else vote.voters.add(voter.token);
    const tally = tallyOf(members, target, vote, now);
    if (!passes(tally)) return { tally, kicked: null };
    this.freeOpener(target);
    return { tally, kicked: target };
  }

  /** Count every vote again after the members changed: the tallies as they stand, the votes too few players
   *  are left for, and the first that now passes. */
  recount(
    members: Members,
    now: number,
  ): {
    readonly tallies: readonly KickTally[];
    readonly ended: readonly EndedVote[];
    readonly passed: PassedKick | null;
  } {
    const enough = canExpel(seatedCount(members));
    const ended = this.endWhere(members, ({ voters }) => !enough || voters.size === 0);
    const tallies = this.tallies(members, now);
    const passed = tallies.find(passes);
    if (passed === undefined) return { tallies, ended, passed: null };
    const target = [...members.values()].find(({ seat }) => seat === passed.player);
    if (target === undefined) throw new Error(`nobody sits in seat ${passed.player}`);
    this.freeOpener(target);
    return { tallies, ended, passed: { target, player: passed.player } };
  }

  /** End the votes whose time is up by `now`. Nothing the target does ends one, dropping out included. */
  end(members: Members, now: number): readonly EndedVote[] {
    return this.endWhere(members, ({ closesAt }) => now >= closesAt);
  }

  /** Every open vote, for a member that missed the broadcasts. */
  tallies(members: Members, now: number): readonly KickTally[] {
    return [...this.votes].flatMap(([token, vote]) => {
      const target = members.get(token);
      return target?.seat == null ? [] : [tallyOf(members, target, vote, now)];
    });
  }

  /** A token that left the game keeps neither a vote against it nor its yes in another. */
  forget(token: string): void {
    this.votes.delete(token);
    this.rests.delete(token);
    for (const { voters } of this.votes.values()) voters.delete(token);
  }

  /** The room agreed with whoever opened the vote on `target`, who may ask again at once. */
  private freeOpener({ token }: Member): void {
    const vote = this.votes.get(token);
    if (vote !== undefined) this.rests.delete(vote.opener);
  }

  private endWhere(members: Members, which: (vote: OpenVote) => boolean): readonly EndedVote[] {
    const ended: EndedVote[] = [];
    for (const [token, vote] of this.votes) {
      if (!which(vote)) continue;
      this.votes.delete(token);
      const target = members.get(token);
      if (target !== undefined && target.seat !== null) ended.push(endedOn(target));
    }
    return ended;
  }
}

export function seatedCount(members: Members): number {
  let count = 0;
  for (const { seat } of members.values()) if (seat !== null) count++;
  return count;
}

function passes({ yes, needed }: KickTally): boolean {
  return yes.length >= needed;
}

function endedOn({ seat, nick }: Member): EndedVote {
  if (seat === null) throw new Error(`${nick} has no seat to be put out of`);
  return { player: seat, nick };
}

function tallyOf(members: Members, target: Member, { voters, closesAt }: OpenVote, now: number): KickTally {
  const yes = [...voters].flatMap((token) => {
    const member = members.get(token);
    return member?.seat != null && member.connected ? [member.nick] : [];
  });
  return {
    kind: 'kickVote',
    ...endedOn(target),
    yes,
    needed: expulsionVotesNeeded(seatedCount(members)),
    closesInMs: Math.max(0, Math.ceil(closesAt - now)),
  };
}

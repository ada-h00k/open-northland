import { type ClientMessage, canExpel, type ServerMessage } from '@open-northland/net-protocol';
import { broadcast, type Member, type Refusal } from '../member.js';
import { ExpulsionVotes, seatedCount } from './expulsion-vote.js';
import {
  type EndedVote,
  type KickMessage,
  type KickOutcome,
  KickVotes,
  type PassedKick,
} from './kick-vote.js';
import { MatchEnd } from './match-end.js';
import type { GameTable, MatchResult, Referee } from './referee.js';
import { type Waited, Waiting } from './waiting.js';

/** A game among friends: any player drives the clock, the others vote on whom to wait for no longer and
 *  whom to play with no longer, and the room plays on past its result. */
export class CasualReferee implements Referee {
  readonly over = false;
  readonly mayStart = true;
  readonly strict = false;
  readonly orderRefusal = null;
  pausedBy: string | null = null;
  private readonly end: MatchEnd;
  private readonly waiting = new Waiting();
  private readonly kickVotes = new KickVotes();
  private readonly expulsions = new ExpulsionVotes();

  constructor(private readonly table: GameTable) {
    this.end = new MatchEnd(table.members, table.deliver);
  }

  get result(): MatchResult | null {
    return this.end.agreed;
  }

  settle(): Refusal {
    this.end.settle();
    return this.end.failure;
  }

  follow(waited: readonly Waited[], now: number): { readonly told: boolean; readonly held: boolean } {
    const told = this.waiting.update(waited, now);
    if (told) this.broadcast(this.waiting.message(now));
    const { members } = this.table;
    // Once a player who dropped can be voted out for that, fewer yeses do, and the room is asked anew.
    const isOverdue = (token: string): boolean =>
      this.waiting.isWaitedFor(token) && this.waiting.voteOpen(token, now);
    this.tellEnded(this.expulsions.end(members, now, isOverdue));
    for (const tally of this.kickVotes.follow(members, this.waiting)) this.broadcast(tally);
    return { told, held: waited.length > 0 || this.pausedBy !== null };
  }

  clockStarted(now: number): void {
    this.waiting.restart(now);
  }

  setPaused({ nick }: Member, paused: boolean): Refusal {
    if (paused) this.pausedBy ??= nick;
    else this.pausedBy = null;
    return null;
  }

  finish(member: Member, report: Extract<ClientMessage, { kind: 'finish' }>): Refusal {
    return this.end.report(member, report);
  }

  kick(voter: Member, { player, yes, expel }: KickMessage, now: number): KickOutcome {
    const { members, waitedNow } = this.table;
    const present = expel === true && voter.seat !== null ? this.expellable(player) : null;
    const outcome =
      present === null || present === voter
        ? this.kickVotes.cast(members, this.waiting, voter, player, yes, now, (target) =>
            waitedNow(target, now),
          )
        : this.expulsions.cast(members, voter, present, yes, now);
    if ('ended' in outcome) this.tellEnded([outcome.ended]);
    else if ('tally' in outcome) this.broadcast(outcome.tally);
    return outcome;
  }

  /** The player in seat `player` while a vote on it asks whether the room wants to play with it at all: once such
   *  a vote is open, and before that as long as the clock runs and the room does not wait for the player. */
  private expellable(player: number): Member | null {
    const { members, clock } = this.table;
    const target = [...members.values()].find(({ seat }) => seat === player);
    if (target === undefined) return null;
    if (this.expulsions.isOpenOn(target)) return target;
    const isThere = clock.running && !this.waiting.isWaitedFor(target.token);
    return isThere && canExpel(seatedCount(members)) ? target : null;
  }

  private tellEnded(ended: readonly EndedVote[]): void {
    for (const vote of ended) this.broadcast({ kind: 'kickVoteClosed', ...vote });
  }

  /** Broadcasts each tally that moved. */
  recountKickVotes(now: number): PassedKick | null {
    const { members, waitedNow } = this.table;
    const expelled = this.expulsions.recount(members, now);
    this.tellEnded(expelled.ended);
    for (const tally of expelled.tallies) this.broadcast(tally);
    if (expelled.passed !== null) return expelled.passed;
    const { moved, passed } = this.kickVotes.recount(members, this.waiting, now, (target) =>
      waitedNow(target, now),
    );
    for (const tally of moved) this.broadcast(tally);
    return passed;
  }

  welcome(member: Member, told: boolean, now: number): void {
    const { deliver } = this.table;
    if (this.end.agreed !== null) deliver(member, { kind: 'ended', ...this.end.agreed });
    // A returning client rebuilt its view with no waited set; one broadcast just now already told it.
    if (!told) deliver(member, this.waiting.message(now));
    // A returning or reloaded client rebuilt its view with no tallies, and tallies are sent as they move.
    for (const tally of this.kickVotes.openTallies()) deliver(member, tally);
    for (const tally of this.expulsions.tallies(this.table.members, now)) deliver(member, tally);
  }

  worldDropped(member: Member): void {
    this.end.forget(member.token);
  }

  diverged(member: Member): void {
    this.end.forget(member.token);
  }

  /** A former player no longer contributes held votes to the remaining players. */
  stoodUp(member: Member): void {
    this.kickVotes.forget(member.token);
    this.expulsions.forget(member.token);
    this.waiting.forget(member.token);
  }

  departed(member: Member): void {
    this.end.forget(member.token);
    this.waiting.forget(member.token);
    this.kickVotes.forget(member.token);
    this.expulsions.forget(member.token);
  }

  private broadcast(message: ServerMessage): void {
    broadcast(this.table.members.values(), this.table.deliver, message);
  }
}

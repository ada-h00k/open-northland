import { TICK_MS } from '@open-northland/net-protocol';
import { describe, expect, it } from 'vitest';
import { KICK_COUNTDOWN_MS } from '../../../src/index.js';
import { EXPULSION_REST_MS, EXPULSION_VOTE_MS } from '../../../src/relay/game/expulsion-vote.js';
import { ackThrough, type MessageStage, type Peer, SETTINGS, stage } from '../../support/message-stage.js';

/** Votes to put out a player who is there, in a running room driven message by message. */

const SECOND_MS = 1000;
const NICKS = ['Ania', 'Bartek', 'Cezary', 'Dorota', 'Edek', 'Troll'] as const;
const tokenOf = (i: number): string => `token-${i}-0123456789abcdef`;

/** `count` seated members in a running room, member i in seat i, all of them keeping up. */
function roomOf(count: number) {
  const s = stage();
  const peers = NICKS.slice(0, count).map((nick, i) => s.introduce(tokenOf(i), nick));
  const [creator] = peers;
  if (creator === undefined) throw new Error('no creator');
  creator.send({
    kind: 'createRoom',
    settings: { ...SETTINGS, kickedSeatMode: 'computer' },
    seats: peers.map((_, player) => ({
      player,
      mode: 'idle',
      claimable: true,
      offers: ['idle', 'computer', 'absent'],
      color: player,
    })),
  });
  const roomId = creator.last('room')?.room.id ?? '';
  for (const peer of peers.slice(1)) peer.send({ kind: 'joinRoom', roomId });
  peers.forEach((peer, player) => {
    peer.send({ kind: 'claimSeat', player });
  });
  for (const peer of peers) peer.send({ kind: 'setReady', ready: true });
  creator.send({ kind: 'start' });
  const away = new Set<Peer>();
  const here = (): Peer[] => peers.filter((peer) => !away.has(peer));
  const run = (ms: number): void => keepUp(s, here(), ms);
  const member = (i: number): Peer => {
    const found = peers[i];
    if (found === undefined) throw new Error(`no peer ${i}`);
    return found;
  };
  const drop = (peer: Peer): void => {
    away.add(peer);
    s.relay.disconnect(peer.handle);
  };
  return { ...s, creator, peers, member, drop, run, load: () => load(peers, run) };
}

function load(peers: readonly Peer[], run: (ms: number) => void): void {
  for (const peer of peers) peer.send({ kind: 'loaded', tick: 0, world: 0 });
  run(TICK_MS * 4);
}

function runningRoom(count: number) {
  const room = roomOf(count);
  room.load();
  return room;
}

const acked = new WeakMap<Peer, number>();
const ponged = new WeakMap<Peer, number>();

function keepUp(s: MessageStage, peers: readonly Peer[], ms: number): void {
  for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
    s.advance(TICK_MS);
    for (const peer of peers) {
      const ping = peer.last('ping');
      if (ping !== undefined && ponged.get(peer) !== ping.t) {
        ponged.set(peer, ping.t);
        peer.send({ kind: 'pong', t: ping.t });
      }
      const last = peer.last('frame')?.tick ?? 0;
      const done = acked.get(peer) ?? 0;
      if (last > done) ackThrough(peer, done + 1, last);
      acked.set(peer, last);
    }
  }
}

const expel = (voter: Peer, player: number, yes = true): void =>
  voter.send({ kind: 'kick', player, yes, expel: true });
const refusal = (peer: Peer) => peer.last('rejected')?.reason;

describe('a vote to put out a player who is there', () => {
  it('passes in a game of six on the fourth yes, and the computer takes the seat', () => {
    const s = runningRoom(6);
    const troll = s.member(5);
    expel(s.member(0), 5);
    expect(troll.last('kickVote')).toEqual({
      kind: 'kickVote',
      player: 5,
      nick: 'Troll',
      yes: ['Ania'],
      needed: 4,
      closesInMs: EXPULSION_VOTE_MS,
    });
    expel(s.member(1), 5);
    expel(s.member(2), 5);
    expect(s.creator.of('kicked')).toEqual([]);
    expel(s.member(3), 5);
    expect(s.creator.last('kicked')).toMatchObject({
      player: 5,
      nick: 'Troll',
      cause: 'vote',
      mode: 'computer',
    });
    expect(troll.of('left')).toHaveLength(1);
    const tick = s.creator.last('frame')?.tick ?? 0;
    s.run(TICK_MS * 4);
    expect(s.creator.last('frame')?.tick).toBeGreaterThan(tick);
  });

  it('takes both others in a game of three, and is not there in a game of two', () => {
    const three = runningRoom(3);
    expel(three.member(0), 2);
    expect(three.creator.last('kickVote')).toMatchObject({ yes: ['Ania'], needed: 2 });
    expel(three.member(1), 2);
    expect(three.creator.last('kicked')).toMatchObject({ nick: 'Cezary', cause: 'vote' });
    // Two are left, of whom neither can put the other out.
    expel(three.member(0), 1);
    expect(refusal(three.creator)).toEqual({ code: 'notWaitedFor', nick: 'Bartek' });
  });

  it('is out of reach of one side of two equal teams', () => {
    const s = runningRoom(4);
    expel(s.member(0), 3);
    expel(s.member(1), 3);
    expect(s.creator.last('kickVote')).toMatchObject({ yes: ['Ania', 'Bartek'], needed: 3 });
    expect(s.creator.of('kicked')).toEqual([]);
  });

  it('counts a player who is away among those it needs a majority of', () => {
    const s = runningRoom(6);
    s.drop(s.member(4));
    s.run(TICK_MS);
    for (const i of [0, 1, 2]) expel(s.member(i), 5);
    expect(s.creator.last('kickVote')).toMatchObject({ yes: ['Ania', 'Bartek', 'Cezary'], needed: 4 });
    // Without that player in the game five are left, and three yeses are most of them.
    s.run(KICK_COUNTDOWN_MS - TICK_MS * 4);
    s.member(3).send({ kind: 'leaveRoom' });
    expect(s.creator.of('kicked')).toMatchObject([
      { nick: 'Dorota', cause: 'left' },
      { nick: 'Troll', cause: 'vote' },
    ]);
  });

  it('comes to nothing after its time, and rests the player who opened it', () => {
    const s = runningRoom(4);
    expel(s.member(0), 3);
    s.run(EXPULSION_VOTE_MS + TICK_MS);
    expect(s.creator.last('kickVoteClosed')).toEqual({ kind: 'kickVoteClosed', player: 3, nick: 'Dorota' });
    expel(s.member(0), 2);
    expect(refusal(s.creator)).toMatchObject({ code: 'voteTooSoon' });
    expel(s.member(1), 3);
    expect(s.creator.last('kickVote')).toMatchObject({ yes: ['Bartek'] });
    expel(s.member(0), 3);
    expect(s.creator.last('kickVote')).toMatchObject({ yes: ['Bartek', 'Ania'] });
    s.run(EXPULSION_REST_MS);
    expel(s.member(0), 2);
    expect(s.creator.last('kickVote')).toMatchObject({ player: 2, yes: ['Ania'] });
  });

  it('lets the player whose vote passed open the next at once', () => {
    const s = runningRoom(6);
    for (const i of [0, 1, 2, 3]) expel(s.member(i), 5);
    expel(s.member(0), 4);
    expect(s.creator.last('kickVote')).toMatchObject({ player: 4, yes: ['Ania'], needed: 3 });
  });

  it('ends with the last yes withdrawn', () => {
    const s = runningRoom(4);
    expel(s.member(0), 3);
    expel(s.member(1), 3);
    expel(s.member(0), 3, false);
    expect(s.creator.last('kickVote')).toMatchObject({ yes: ['Bartek'], needed: 3 });
    expel(s.member(1), 3, false);
    expect(s.creator.last('kickVoteClosed')).toMatchObject({ player: 3 });
    expel(s.member(1), 3, false);
    expect(refusal(s.member(1))).toEqual({ code: 'noVoteToWithdraw', nick: 'Dorota' });
  });

  it('runs its whole time against a player who drops, also one the room has waited out by then', () => {
    const s = runningRoom(4);
    s.drop(s.member(3));
    s.run(KICK_COUNTDOWN_MS - SECOND_MS);
    const back = s.introduce(tokenOf(3), 'Dorota');
    back.send({ kind: 'loaded', tick: back.handle.member?.ackedTick ?? 0, world: 0 });
    s.run(TICK_MS);
    expel(s.member(0), 3);
    s.relay.disconnect(back.handle);
    // Long enough for the absence to be votable: what the player owed before is not forgiven yet.
    s.run(3 * SECOND_MS);
    s.member(1).send({ kind: 'kick', player: 3, yes: true });
    expect(s.creator.last('kickVote')).toMatchObject({ yes: ['Bartek'], needed: 2 });
    expect(s.creator.of('kickVoteClosed')).toEqual([]);
    expel(s.member(1), 3);
    expect(s.creator.last('kickVote')).toMatchObject({ yes: ['Ania', 'Bartek'], needed: 3 });
    expel(s.member(2), 3);
    expect(s.creator.last('kicked')).toMatchObject({ nick: 'Dorota', cause: 'vote' });
  });

  it('opens none on a player the room already waits for, whose absence has a vote of its own', () => {
    const s = runningRoom(4);
    s.drop(s.member(3));
    s.run(TICK_MS);
    expel(s.member(0), 3);
    expect(refusal(s.creator)).toMatchObject({ code: 'voteNotOpen' });
    s.run(KICK_COUNTDOWN_MS);
    expel(s.member(0), 3);
    expect(s.creator.last('kickVote')).toEqual({
      kind: 'kickVote',
      player: 3,
      nick: 'Dorota',
      yes: ['Ania'],
      needed: 2,
    });
  });

  it('is not opened by a yes meant for an absence, by an observer or before the clock runs', () => {
    const loading = roomOf(4);
    expel(loading.member(0), 3);
    expect(loading.creator.of('kickVote')).toEqual([]);
    const s = runningRoom(5);
    s.member(0).send({ kind: 'kick', player: 3, yes: true });
    expect(refusal(s.creator)).toEqual({ code: 'notWaitedFor', nick: 'Dorota' });
    s.member(4).send({ kind: 'claimSeat', player: null });
    expel(s.member(4), 3);
    expect(refusal(s.member(4))).toEqual({ code: 'seatRequired' });
    expel(s.member(3), 3);
    expect(refusal(s.member(3))).toEqual({ code: 'voteSelf' });
  });

  it('is told again to a player whose world loads anew, with the time it has left', () => {
    const s = runningRoom(4);
    expel(s.member(0), 3);
    s.run(TICK_MS * 10);
    const back = s.introduce(tokenOf(1), 'Bartek');
    back.send({ kind: 'loaded', tick: 0, world: 0 });
    const left = back.last('kickVote')?.closesInMs ?? 0;
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(EXPULSION_VOTE_MS);
  });
});

import {
  MAX_RANKED_OBSERVERS,
  RANKED_COUNTDOWN_MS,
  RANKED_PLAYERS,
  TICK_MS,
} from '@open-northland/net-protocol';
import { describe, expect, it } from 'vitest';
import { HALL_REFRESH_MS } from '../../../src/relay/hall/board.js';
import { RANKED_OBSERVER_GRACE_MS } from '../../../src/relay/ranked/lobby.js';
import { EMPTY_ROOM_TTL_MS } from '../../../src/relay/relay.js';
import { SNAPSHOT_REFRESH_MS, SNAPSHOT_RETRY_MS } from '../../../src/relay/snapshots/resync.js';
import { ackThrough, type Peer, stage, TOKEN_A, TOKEN_B, TOKEN_C } from '../../support/message-stage.js';
import { FakeOfficialHost } from '../../support/official-host.js';
import { endWorld, play, tickOf } from '../../support/ranked-match.js';
import {
  pairedRoom,
  rankedRoom,
  rankedView,
  readyBoth,
  refusal,
  report,
  sendSetup,
} from '../../support/ranked-room.js';

/** Those who watch a ranked match, message by message: the players let them in, and neither wait nor work for
 *  them. */

const TOKEN_D = 'token-d-0123456789ab';
const SECOND_MS = 1000;
const LOADED = { kind: 'loaded', tick: 0, world: 0 } as const;
const COPY = Buffer.from('a world').toString('base64');
const WRONG_WORD = 2;
const OTHER_MAP = 'c'.repeat(64);

/** Ania's room with Bjorn in it on a picked map, on a relay whose players all prove an account. */
function observedRoom(observersAllowed = true) {
  const host = new FakeOfficialHost();
  host.accounts = true;
  const s = stage(false, undefined, { official: host }, (nick) => host.ticket(nick));
  const room = pairedRoom({ mapId: 'zatoka' }, { ...s, host });
  room.a.send({ kind: 'setRankedRules', observersAllowed });
  const watch = (token: string, nick: string): Peer => {
    const peer = s.introduce(token, nick);
    peer.send({ kind: 'joinRoom', roomId: room.roomId, observe: true });
    return peer;
  };
  return { ...room, watch };
}

function watchedRoom() {
  const room = observedRoom();
  const c = room.watch(TOKEN_C, 'Cezary');
  report(c);
  return { ...room, c };
}

/** Both players' setups are in, and so is the observer's report. */
function watchedStart() {
  const room = watchedRoom();
  readyBoth(room.a, room.b);
  for (const peer of [room.a, room.b]) sendSetup(peer);
  return room;
}

function watchedMatch() {
  const room = watchedStart();
  for (const peer of [room.a, room.b, room.c]) peer.send(LOADED);
  play(room, [room.a, room.b, room.c], RANKED_COUNTDOWN_MS + TICK_MS);
  return room;
}

const nicksIn = (peer: Peer): string[] => rankedRoom(peer).members.map(({ nick }) => nick);
const texts = (peer: Peer): string[] => peer.of('chat').map(({ text }) => text);

describe('the observers of a ranked room', () => {
  it('come in once its creator lets them, which asks both players anew, and are never more than fit', () => {
    const { a, b, watch } = observedRoom(false);
    expect(refusal(watch(TOKEN_C, 'Cezary'))).toEqual({ code: 'noObserverSlot' });
    readyBoth(b);
    b.send({ kind: 'setRankedRules', observersAllowed: true });
    expect(refusal(b)).toEqual({ code: 'creatorOnly' });
    a.send({ kind: 'setRankedRules', observersAllowed: true });
    expect(rankedView(b)).toMatchObject({
      observersAllowed: true,
      players: [{ ready: false }, { ready: false }],
    });
    readyBoth(b);
    const c = watch(TOKEN_D, 'Dorota');
    expect(rankedView(c).players.map(({ nick, ready }) => [nick, ready])).toEqual([
      ['Ania', false],
      ['Bjorn', true],
    ]);
    const more = ['Egil', 'Frida', 'Geir', 'Helga'].map((nick) => watch(`token-${nick}-0123456789`, nick));
    expect(nicksIn(a)).toHaveLength(RANKED_PLAYERS + MAX_RANKED_OBSERVERS);
    expect(more.map(refusal)).toEqual([undefined, undefined, undefined, { code: 'noObserverSlot' }]);
  });

  it('are told in the hall beside the players', () => {
    const { advance, introduce } = watchedRoom();
    const visitor = introduce(TOKEN_D, 'Dorota');
    advance(HALL_REFRESH_MS);
    expect(visitor.last('rooms')?.rooms).toMatchObject([
      { members: ['Ania', 'Bjorn'], seats: 2, ranked: { observersAllowed: true, observers: 1 } },
    ]);
  });

  it('are all put out when the creator lets nobody watch any more', () => {
    const { a, watch } = observedRoom();
    const c = watch(TOKEN_C, 'Cezary');
    const d = watch(TOKEN_D, 'Dorota');
    a.send({ kind: 'setRankedRules', observersAllowed: false });
    for (const peer of [c, d]) {
      expect(peer.last('error')?.reason).toEqual({ code: 'noObserverSlot' });
      expect(peer.of('left')).toHaveLength(1);
    }
    expect(nicksIn(a)).toEqual(['Ania', 'Bjorn']);
  });

  it('take no account twice, playing or watching', () => {
    const { host, roomId, watch } = observedRoom();
    expect(refusal(watch(TOKEN_C, 'Bjorn'))).toEqual({ code: 'accountInRoom' });
    const c = watch(TOKEN_D, 'Cezary');
    expect(refusal(c)).toBeUndefined();
    expect(refusal(watch('token-e-0123456789ab', 'Cezary'))).toEqual({ code: 'accountInRoom' });
    c.send({ kind: 'joinRoom', roomId, ticket: host.ticket('Cezary') });
    expect(refusal(c)).toEqual({ code: 'alreadyInRoom' });
  });
});

describe('an observer before the start', () => {
  it('learns no choice of the players, and has none', () => {
    const { a, c } = watchedRoom();
    expect(rankedView(c).players.every((player) => !('nations' in player) && !('struck' in player))).toBe(
      true,
    );
    expect(rankedView(a).players[0]).toHaveProperty('nations');
    c.send({ kind: 'veto', maps: ['zatoka'] });
    expect(refusal(c)).toEqual({ code: 'seatRequired' });
    c.send({ kind: 'setRankedRules', speed: 2 });
    expect(refusal(c)).toEqual({ code: 'creatorOnly' });
  });

  it('is waited for a moment to load the map, then stays behind', () => {
    const room = observedRoom();
    const { a, b, advance } = room;
    const c = room.watch(TOKEN_C, 'Cezary');
    readyBoth(a, b);
    for (const peer of [a, b]) sendSetup(peer);
    expect(rankedView(a).phase).toBe('setup');
    advance(RANKED_OBSERVER_GRACE_MS - TICK_MS);
    expect(a.of('start')).toEqual([]);
    advance(TICK_MS);
    expect(a.of('start')).toHaveLength(1);
    expect(c.last('error')?.reason).toMatchObject({ code: 'incompatible', nick: 'Cezary', kind: 'report' });
    expect(nicksIn(a)).toEqual(['Ania', 'Bjorn']);
  });

  it('lets the match start as soon as its report is in, or it is gone', () => {
    for (const settle of [report, (peer: Peer) => peer.send({ kind: 'leaveRoom' })]) {
      const { a, b, watch } = observedRoom();
      const c = watch(TOKEN_C, 'Cezary');
      readyBoth(a, b);
      for (const peer of [a, b]) sendSetup(peer);
      expect(a.of('start')).toEqual([]);
      settle(c);
      expect(a.of('start')).toHaveLength(1);
    }
  });

  it('with other files cannot watch, and stops nobody from playing', () => {
    const { a, b, c } = watchedRoom();
    report(c, { map: OTHER_MAP });
    readyBoth(a, b);
    for (const peer of [a, b]) sendSetup(peer);
    expect(a.of('start')).toHaveLength(1);
    expect(c.last('error')?.reason).toMatchObject({ code: 'incompatible', nick: 'Cezary', kind: 'map' });
    expect(c.of('start')).toEqual([]);
  });

  it('never becomes the creator, and loses the room with the last player', () => {
    const { a, b, c, advance, relay } = watchedRoom();
    a.send({ kind: 'leaveRoom' });
    expect(rankedRoom(c).creator).toBe('Bjorn');
    b.send({ kind: 'leaveRoom' });
    advance(TICK_MS);
    expect(c.last('error')?.reason).toEqual({ code: 'leftBeforeStart', nick: 'Bjorn' });
    expect(relay.roomCount).toBe(0);
  });
});

describe('an observer of a ranked match', () => {
  it('gets the reveal, the match without a seat and every frame of it', () => {
    const { a, c } = watchedMatch();
    expect(c.last('rankedStart')).toEqual(a.last('rankedStart'));
    expect(c.last('start')?.session.localSeat).toBe('observer');
    expect(c.of('countdown')).toEqual(a.of('countdown'));
    expect(tickOf(c)).toBe(tickOf(a));
    expect(tickOf(c)).toBeGreaterThan(0);
  });

  it('holds up neither the start nor the match', () => {
    const { a, b, c, ...s } = watchedStart();
    for (const peer of [a, b]) peer.send(LOADED);
    play(s, [a, b], RANKED_COUNTDOWN_MS + SECOND_MS, [c]);
    const before = tickOf(a);
    expect(before).toBeGreaterThan(0);
    s.relay.disconnect(c.handle);
    play(s, [a, b], SECOND_MS);
    expect(tickOf(a)).toBeGreaterThan(before);
    expect(a.of('waiting').every((waiting) => waiting.for.every(({ nick }) => nick !== 'Cezary'))).toBe(true);
    const back = s.introduce(TOKEN_C, 'Cezary');
    back.send(LOADED);
    expect(back.of('frame')).toHaveLength(tickOf(a));
  });

  it('commands, pauses, resigns and ends nothing', () => {
    const { a, c } = watchedMatch();
    for (const deed of [{ kind: 'clock', paused: true }, { kind: 'resign' }, { kind: 'claimWin' }]) {
      c.send(deed);
      expect(refusal(c)).toEqual({ code: 'seatRequired' });
    }
    const refusals = c.of('rejected').length;
    endWorld(c, 0);
    expect(c.of('rejected')).toHaveLength(refusals);
    expect(a.of('rankedDecided')).toEqual([]);
  });

  it('whose world stands first or elsewhere decides nothing about the players’', () => {
    const { a, b, c } = watchedStart();
    c.send({ kind: 'loaded', tick: 3, world: 0 });
    for (const peer of [a, b]) peer.send(LOADED);
    expect(a.of('rejected')).toEqual([]);
    expect(a.of('rankedDecided')).toEqual([]);
    expect(a.last('countdown')).toMatchObject({ cause: 'start' });
    expect(refusal(c)).toEqual({ code: 'worldTickMismatch', tick: 0 });
  });

  it('whose world diverged waits for a copy the relay fetches anyway', () => {
    const { a, b, c, ...s } = watchedMatch();
    s.advance(TICK_MS * 2);
    const tick = tickOf(a);
    ackThrough(c, (c.handle.member?.ackedTick ?? 0) + 1, tick, WRONG_WORD);
    play(s, [a, b], SECOND_MS, [c]);
    expect(c.of('desync')).toHaveLength(1);
    const asked = (): number => a.of('snapshotRequest').length + b.of('snapshotRequest').length;
    expect([asked(), a.of('disputed').length, b.of('disputed').length]).toEqual([0, 0, 0]);
    c.send({ kind: 'loaded', tick: null });
    play(s, [a, b], SECOND_MS, [c]);
    expect(asked()).toBe(0);

    play(s, [a, b], SNAPSHOT_REFRESH_MS, [c]);
    expect(asked()).toBe(1);
    const donor = a.of('snapshotRequest').length > 0 ? a : b;
    const copied = tickOf(donor);
    donor.send({ kind: 'blob', type: 'snapshot', world: 0, to: null, tick: copied, bytes: COPY });
    expect(c.last('blob')).toMatchObject({ tick: copied, bytes: COPY });
  });

  it('does not keep a returning player from the held-back copy, having none to give', () => {
    const { a, b, c, ...s } = watchedMatch();
    // Ania owes the first copy, so Bjorn is asked for it.
    play(s, [a, b, c], SNAPSHOT_REFRESH_MS + SNAPSHOT_RETRY_MS + SECOND_MS);
    expect(b.of('snapshotRequest')).toHaveLength(1);
    const copied = tickOf(b);
    b.send({ kind: 'blob', type: 'snapshot', world: 0, to: null, tick: copied, bytes: COPY });
    s.advance(TICK_MS * 2);
    const tick = tickOf(a);
    const reached = (peer: Peer): number => peer.handle.member?.ackedTick ?? 0;
    // Bjorn, whose copy it is, turns out to have diverged; Ania has to load anew right then.
    for (const peer of [a, c]) ackThrough(peer, reached(peer) + 1, tick);
    ackThrough(b, reached(b) + 1, tick, WRONG_WORD);
    expect([a.of('desync').length, b.of('desync').length]).toEqual([0, 1]);
    s.relay.disconnect(a.handle);
    s.advance(TICK_MS);
    const back = s.introduce(TOKEN_A, 'Ania');
    back.send({ kind: 'loaded', tick: null });
    expect(back.last('blob')).toMatchObject({ tick: copied, bytes: COPY });
  });

  it('is no measure for a player, not even while both are away', () => {
    const { a, b, c, ...s } = watchedMatch();
    s.advance(TICK_MS * 4);
    const tick = tickOf(a);
    const reached = a.handle.member?.ackedTick ?? 0;
    ackThrough(b, (b.handle.member?.ackedTick ?? 0) + 1, tick);
    ackThrough(c, (c.handle.member?.ackedTick ?? 0) + 1, tick, WRONG_WORD);
    s.relay.disconnect(b.handle);
    s.relay.disconnect(a.handle);
    s.advance(TICK_MS);
    s.introduce(TOKEN_B, 'Bjorn').send({ kind: 'loaded', tick, world: 0 });
    const back = s.introduce(TOKEN_A, 'Ania');
    back.send({ kind: 'loaded', tick: reached, world: 0 });
    ackThrough(back, reached + 1, tick);
    expect(back.of('desync')).toEqual([]);
  });

  it('keeps no paused match from ending once both players are gone for good', () => {
    const { a, b, c, host, ...s } = watchedMatch();
    a.send({ kind: 'clock', paused: true });
    for (const peer of [a, b]) s.relay.disconnect(peer.handle);
    play(s, [], EMPTY_ROOM_TTL_MS / 2, [c]);
    // The observer's link breaks and comes back, which starts no new wait for the players.
    s.relay.disconnect(c.handle);
    const back = s.introduce(TOKEN_C, 'Cezary');
    play(s, [], EMPTY_ROOM_TTL_MS / 2 - SECOND_MS, [back]);
    expect(host.outcomes).toEqual([]);
    play(s, [], 2 * SECOND_MS, [back]);
    expect(host.outcomes).toMatchObject([[expect.anything(), { winner: null, reason: 'absent' }]]);
    expect(back.last('rankedDecided')).toMatchObject({ winner: null });
    expect(back.last('error')?.reason).toEqual({ code: 'matchRoomClosed' });
    expect(back.last('left')).toBeDefined();
  });

  it('talks to other observers alone until the match is decided, and never into its recording', () => {
    const room = observedRoom();
    const { a, b, host, watch } = room;
    const c = watch(TOKEN_C, 'Cezary');
    const d = watch(TOKEN_D, 'Dorota');
    for (const peer of [c, d]) report(peer);
    c.send({ kind: 'chat', text: 'powodzenia' });
    readyBoth(a, b);
    for (const peer of [a, b]) sendSetup(peer);
    c.send({ kind: 'chat', text: 'idzie od północy' });
    a.send({ kind: 'chat', text: 'glhf' });
    expect(texts(a)).toEqual(['powodzenia', 'glhf']);
    expect(texts(d)).toEqual(['powodzenia', 'idzie od północy', 'glhf']);
    b.send({ kind: 'resign' });
    room.advance(TICK_MS);
    c.send({ kind: 'chat', text: 'gg' });
    expect(texts(a)).toEqual(['powodzenia', 'glhf', 'gg']);
    const recorded = host.lines.map(([, line]) => line).join('\n');
    expect(recorded).toContain('glhf');
    expect(recorded).not.toContain('powodzenia');
    expect(recorded).not.toContain('północy');
  });

  it('hears how it ended and what it did to the points', () => {
    const { a, b, c, relay, advance, host } = watchedMatch();
    b.send({ kind: 'leaveRoom' });
    advance(TICK_MS);
    const { matchId } = a.last('rankedDecided') ?? { matchId: '' };
    expect(c.last('rankedDecided')).toMatchObject({ winner: 'Ania', reason: 'left' });
    c.send({ kind: 'leaveRoom' });
    relay.rankedResult(matchId, { state: 'unrated', changes: [] });
    expect(c.last('rankedResult')).toEqual({ kind: 'rankedResult', matchId, state: 'unrated' });
    expect(host.outcomes).toHaveLength(1);
    // The player who gave up by leaving is told once, as a player.
    expect(b.of('rankedResult')).toHaveLength(1);
  });

  it('does not take the opponent’s place for a player who stays alone', () => {
    const { a, b, c, ...s } = watchedMatch();
    s.relay.disconnect(b.handle);
    play(s, [a, c], SECOND_MS);
    a.send({ kind: 'leaveRoom' });
    const back = s.introduce(TOKEN_B, 'Bjorn');
    back.send({ kind: 'loaded', tick: 0, world: 0 });
    expect(back.last('rankedDecided')).toMatchObject({ winner: 'Bjorn', reason: 'left' });
    expect(s.introduce(TOKEN_A, 'Ania').last('rankedDecided')).toMatchObject({ winner: 'Bjorn' });
  });
});

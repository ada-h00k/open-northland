import { isLobbyAction } from '@open-northland/net-client';
import type { RoomSettings, RoomView, ServerMessage } from '@open-northland/net-protocol';
import { describe, expect, it } from 'vitest';
import type { ToNetWorker } from '../../../src/session/worker/net-protocol.js';
import { RelayClientMirror } from '../../../src/session/worker/net-worker-client.js';

const SETTINGS = { name: 'Wieczorem' } as RoomSettings;

it('hands each ranked request to the worker’s client by the name it has there', () => {
  const posted: ToNetWorker<never>[] = [];
  const mirror = new RelayClientMirror('Ania', (message) => posted.push(message));
  const creation = { name: 'Wieczorem', ticket: 't' };
  const rules = { choice: { kind: 'veto' }, speed: 2 } as const;
  const setup = { mapRevision: 2, settings: SETTINGS, seats: [] };
  mirror.createRankedRoom(creation);
  mirror.setNations([1, 4]);
  mirror.setColor(null);
  mirror.setRankedRules(rules);
  mirror.veto(['wyspa']);
  mirror.sendRankedSetup(setup);
  mirror.resign();
  mirror.claimWin();
  mirror.keepWaiting();
  const asked = posted.flatMap((message) => (message.kind === 'lobby' ? [message] : []));
  expect(asked.map(({ name, args }) => [name, ...args])).toEqual([
    ['createRankedRoom', creation],
    ['setNations', [1, 4]],
    ['setColor', null],
    ['setRankedRules', rules],
    ['veto', ['wyspa']],
    ['sendRankedSetup', setup],
    ['resign'],
    ['claimWin'],
    ['keepWaiting'],
  ]);
  expect(asked.every(({ name }) => isLobbyAction(name))).toBe(true);
});

describe('the votes to kick a member', () => {
  const PLAYER = 3;
  const nick = 'Dorota';
  const vote = (change: object = {}): ServerMessage => ({
    kind: 'kickVote',
    player: PLAYER,
    nick,
    yes: ['Ania'],
    needed: 3,
    ...change,
  });
  const room = {
    kind: 'room',
    room: {
      id: 'r',
      creator: 'Ania',
      members: [{ nick, seat: PLAYER, connected: true }],
    } as unknown as RoomView,
  } as const;
  const mirrorWith = (...messages: readonly ServerMessage[]): RelayClientMirror => {
    const mirror = new RelayClientMirror(
      'Ania',
      () => undefined,
      () => 1000,
    );
    for (const message of messages) mirror.apply(message);
    return mirror;
  };

  it('show the one on a player who is there before the one on the absence of the same player', () => {
    const waiting = { kind: 'waiting', for: [{ nick, reason: 'gone', voteAfterMs: 0 }] } as const;
    const mirror = mirrorWith(room, vote({ closesInMs: 5000 }), waiting, vote({ needed: 2 }));
    expect(mirror.kickTallies.get(PLAYER)).toMatchObject({ needed: 3, closesAt: 6000 });
    mirror.apply({ kind: 'kickVoteClosed', player: PLAYER, nick });
    expect(mirror.kickTallies.get(PLAYER)).toMatchObject({ needed: 2, closesAt: null });
    mirror.apply({ kind: 'waiting', for: [] });
    expect(mirror.kickTallies.size).toBe(0);
  });

  it('are forgotten with the link, as one may end before it is back', () => {
    const mirror = mirrorWith(room, vote({ closesInMs: 5000 }));
    mirror.reset(false);
    expect(mirror.kickTallies.size).toBe(0);
  });
});

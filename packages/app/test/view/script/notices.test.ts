// @vitest-environment jsdom
import { messages } from '@open-northland/i18n';
import type { Entity, SimEvent } from '@open-northland/sim';
import { afterEach, describe, expect, it } from 'vitest';
import {
  mapNoticesOf,
  NOTICE_SHOWN_MS,
  NoticeQueue,
  riteNoticesOf,
  sameNotice,
  stormNoticesOf,
  surrenderNoticesOf,
} from '../../../src/view/script/notices.js';

const ATTACK = { title: 1 };
const REINFORCEMENTS = { title: 2, detail: 3 };
const LANDING = { title: 4 };
const ATTACK_WORDS = { title: 'Attack' };
const REINFORCEMENTS_WORDS = { title: 'Reinforcements', detail: 'From the east' };

afterEach(() => document.body.replaceChildren());

describe('mapNoticesOf', () => {
  it("shows a rule's notice to its seat or every seat, and every one to a viewer of every seat", () => {
    const events: SimEvent[] = [
      { kind: 'missionNotice', seat: 0, notice: ATTACK },
      { kind: 'missionNotice', seat: 1, notice: LANDING },
      { kind: 'missionNotice', seat: null, notice: REINFORCEMENTS },
    ];
    expect(mapNoticesOf(events, 0)).toEqual([ATTACK, REINFORCEMENTS]);
    expect(mapNoticesOf(events, null)).toEqual([ATTACK, LANDING, REINFORCEMENTS]);
  });
});

describe('stormNoticesOf', () => {
  it('names who called the storm, to him and to whom it caught', () => {
    const events: SimEvent[] = [
      { kind: 'sandstormCalled', storm: 9 as Entity, player: 1, at: { hx: 4, hy: 4 }, seats: [0, 1] },
    ];
    const read = (seat: number | null) => stormNoticesOf(events, seat, (player) => `Player ${player + 1}`);
    expect(read(0)).toEqual([
      { title: messages().hud.sandstorm.name, detail: expect.stringContaining('Player 2') },
    ]);
    expect(read(1)).toEqual(read(0));
    expect(read(null)).toEqual(read(0));
    expect(read(2)).toEqual([]);
  });
});

describe('riteNoticesOf', () => {
  it('names the rite and who called it down, for every seat', () => {
    const call: SimEvent = {
      kind: 'riteCalled',
      player: 1,
      rite: 'goldenAge',
      temples: [7 as never],
    };
    const [notice, ...more] = riteNoticesOf([call], (player) => `Olaf${player}`);
    expect(more).toEqual([]);
    expect(notice).toMatchObject({
      title: messages().hud.buildingPanel.rites.names.goldenAge,
      detail: expect.stringContaining('Olaf1'),
    });
  });
});

describe('surrenderNoticesOf', () => {
  it('names each player who gave the match up to the others, and no one who was beaten', () => {
    const events: SimEvent[] = [
      { kind: 'playerSurrendered', player: 1 },
      { kind: 'playerDefeated', player: 1 },
      { kind: 'playerDefeated', player: 2 },
    ];
    const read = (seat: number | null) => surrenderNoticesOf(events, seat, (player) => `Olaf${player}`);
    expect(read(0)).toEqual([{ title: messages().hud.seatSurrendered, detail: 'Olaf1' }]);
    expect(read(null)).toEqual(read(0));
    expect(read(1)).toEqual([]);
  });
});

describe('NoticeQueue', () => {
  it('shows one notice at a time for its span, then the next, dropping a repeat that still waits', () => {
    const queue = new NoticeQueue(sameNotice);
    expect(queue.current(0)).toBeNull();
    queue.push(ATTACK_WORDS);
    queue.push(REINFORCEMENTS_WORDS);
    queue.push({ ...REINFORCEMENTS_WORDS });
    expect(queue.current(10)?.notice).toBe(ATTACK_WORDS);
    expect(queue.current(10 + NOTICE_SHOWN_MS - 1)?.notice).toBe(ATTACK_WORDS);
    expect(queue.current(10 + NOTICE_SHOWN_MS)?.notice).toBe(REINFORCEMENTS_WORDS);
    expect(queue.current(10 + 2 * NOTICE_SHOWN_MS)).toBeNull();
  });
});

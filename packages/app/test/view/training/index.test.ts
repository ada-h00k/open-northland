// @vitest-environment jsdom
import { messages } from '@open-northland/i18n';
import { RANKED_COUNTDOWN_MS } from '@open-northland/net-protocol';
import { afterEach, expect, it, vi } from 'vitest';
import { gameSpeedSpec } from '../../../src/hud/tool-panel/game-speed.js';
import { createTrainingClock } from '../../../src/view/training/clock.js';
import { mountTraining } from '../../../src/view/training/index.js';

afterEach(() => document.body.replaceChildren());

it('shows the start, refuses orders and another speed, and resumes from its banner through a countdown', () => {
  let now = 0;
  const driver = {
    paused: true,
    setPaused(next: boolean) {
      driver.paused = next;
    },
  };
  const clock = createTrainingClock(driver, true, () => now);
  const player = { nation: 'Frankowie', points: null, color: '#000000', status: null };
  const training = mountTraining(
    {
      clock,
      speed: 3,
      opening: {
        map: 'Bogata Kotlina',
        players: [
          { ...player, nick: 'Ty' },
          { ...player, nick: 'Komputer' },
        ],
        goal: null,
      },
    },
    { plane: document.body, cue: vi.fn() },
  );
  const shown = (selector: string): string | null => {
    const node = document.querySelector<HTMLElement>(selector);
    return node === null || node.hidden ? null : node.textContent;
  };
  const pass = (ms: number): void => {
    now += ms;
    training.frame(false);
  };
  const { pause } = messages().rankedGame;

  clock.begin();
  pass(0);
  expect(shown('.on-ranked-start')).toContain('Bogata Kotlina');
  expect(training.fixedSpeed.running).toBe('faster');
  expect([training.refusesSpeed('speed'), training.refusesSpeed('pause')]).toEqual([true, true]);
  expect(training.refusesOrder()).toBe(true);
  expect(document.querySelectorAll('.on-centre-notice')).toHaveLength(1);

  pass(RANKED_COUNTDOWN_MS);
  expect([shown('.on-ranked-start'), shown('.on-ranked-banner'), driver.paused]).toEqual([null, null, false]);
  expect([training.refusesOrder(), training.refusesSpeed('pause')]).toEqual([false, false]);

  training.setSpeed(gameSpeedSpec('paused'));
  pass(0);
  expect(shown('.on-ranked-banner')).toContain(pause.plain);
  expect([driver.paused, training.clockPaused(), training.ordersWait()]).toEqual([true, true, true]);
  document.querySelector<HTMLButtonElement>('.on-ranked-banner button')?.click();
  pass(0);
  expect(shown('.on-ranked-banner')).toContain(pause.resumesIn);
  expect([driver.paused, training.clockPaused()]).toEqual([true, false]);
  pass(RANKED_COUNTDOWN_MS);
  expect([driver.paused, shown('.on-ranked-banner')]).toEqual([false, null]);
});

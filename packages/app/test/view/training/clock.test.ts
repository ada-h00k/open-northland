import { RANKED_COUNTDOWN_MS } from '@open-northland/net-protocol';
import { describe, expect, it } from 'vitest';
import { createTrainingClock } from '../../../src/view/training/clock.js';

const FRAME_MS = 16;

function match(fresh: boolean, paused = fresh) {
  const at = { now: 1000 };
  const driver = {
    paused,
    setPaused(next: boolean) {
      driver.paused = next;
    },
  };
  const clock = createTrainingClock(driver, fresh, () => at.now);
  const pass = (ms: number, held = false): void => {
    at.now += ms;
    clock.frame(held);
  };
  return { driver, clock, pass };
}

describe('the clock of a training match', () => {
  it('counts down from the moment the world shows, not from its load, and takes no pause before', () => {
    const { driver, clock, pass } = match(true);
    pass(10 * RANKED_COUNTDOWN_MS);
    expect([clock.hold(), driver.paused]).toEqual([null, true]);
    clock.begin();
    expect(clock.hold()).toEqual({ kind: 'countdown', cause: 'start', seconds: 5 });
    clock.pause();
    pass(RANKED_COUNTDOWN_MS - FRAME_MS);
    expect([driver.paused, clock.running()]).toEqual([true, false]);
    pass(FRAME_MS);
    expect([driver.paused, clock.running(), clock.hold()]).toEqual([false, true, null]);
  });

  it('counts down after a pause, and a pause during the countdown stops it', () => {
    const { driver, clock, pass } = match(false);
    clock.pause();
    expect([driver.paused, clock.hold()]).toEqual([true, { kind: 'paused' }]);
    clock.resume();
    pass(1000);
    expect(clock.hold()).toEqual({ kind: 'countdown', cause: 'resume', seconds: 4 });
    clock.pause();
    pass(10 * RANKED_COUNTDOWN_MS);
    expect([driver.paused, clock.paused()]).toEqual([true, true]);
    clock.resume();
    pass(RANKED_COUNTDOWN_MS);
    expect([driver.paused, clock.running()]).toEqual([false, true]);
  });

  it('never starts the clock under something else that holds it', () => {
    const { driver, clock, pass } = match(true);
    clock.begin();
    pass(2 * RANKED_COUNTDOWN_MS, true);
    expect([driver.paused, clock.hold()]).toEqual([true, { kind: 'countdown', cause: 'start', seconds: 5 }]);
    pass(RANKED_COUNTDOWN_MS);
    expect(driver.paused).toBe(false);
  });

  it('opens a saved match in the pause it loads in, and runs on after a reload', () => {
    expect(match(false, true).clock.paused()).toBe(true);
    expect(match(false, false).clock.running()).toBe(true);
  });
});

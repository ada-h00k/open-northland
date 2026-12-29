import { describe, expect, it } from 'vitest';
import { StallWatch } from '../../src/diag/stall-watch.js';

describe('stall watch', () => {
  const TIMEOUT_MS = 500;
  const HEARTBEAT_MS = 100;

  function watched() {
    const reports: string[] = [];
    const watch = new StallWatch(
      { stalled: (ms) => reports.push(`stalled ${ms}`), recovered: (ms) => reports.push(`recovered ${ms}`) },
      TIMEOUT_MS,
      HEARTBEAT_MS,
      0,
    );
    return { watch, reports };
  }

  it('reports a silence past the timeout once, and its end', () => {
    const { watch, reports } = watched();
    for (let t = HEARTBEAT_MS; t <= 800; t += HEARTBEAT_MS) watch.check(t);
    watch.heard(900);
    expect(reports).toEqual(['stalled 600', 'recovered 900']);
  });

  it('charges nothing to the worker while this thread was blocked', () => {
    const { watch, reports } = watched();
    watch.check(HEARTBEAT_MS);
    // The next check comes seconds late: the worker's answers sat unread in this thread's queue.
    watch.check(3000);
    watch.check(3000 + HEARTBEAT_MS);
    expect(reports).toEqual([]);
  });

  it('reports the whole silence on recovery when a check came late after the stall', () => {
    const { watch, reports } = watched();
    for (let t = HEARTBEAT_MS; t <= 600; t += HEARTBEAT_MS) watch.check(t);
    watch.check(1000);
    watch.heard(1050);
    expect(reports).toEqual(['stalled 600', 'recovered 1050']);
  });

  it('counts a lasting silence without the time this thread was blocked', () => {
    const lasting: number[] = [];
    const watch = new StallWatch(
      { stalled: () => undefined, recovered: () => undefined, lasting: (ms) => lasting.push(ms) },
      TIMEOUT_MS,
      HEARTBEAT_MS,
      0,
    );
    for (let t = HEARTBEAT_MS; t <= 700; t += HEARTBEAT_MS) watch.check(t);
    // Page and worker both stood still for ten seconds: only the silence this thread watched counts.
    watch.check(10_700);
    watch.check(10_800);
    expect(lasting).toEqual([700, 700, 800]);
  });
});

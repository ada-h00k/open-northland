import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { collectReport, reportNote } from '../../src/report.js';
import { inOrder, withThreads } from '../../src/work/task.js';

const SLOW_MS = 20;

describe('inOrder', () => {
  it('gives results and reports in item order whichever item ends first', async () => {
    const ended: number[] = [];
    const { result, report } = await collectReport(() =>
      withThreads(undefined, () =>
        inOrder([SLOW_MS, 0, SLOW_MS / 2], async (ms) => {
          reportNote(`starts ${ms}`);
          await sleep(ms);
          ended.push(ms);
          reportNote(`ends ${ms}`);
          return ms;
        }),
      ),
    );
    expect(ended).toEqual([0, SLOW_MS / 2, SLOW_MS]);
    expect(result).toEqual([SLOW_MS, 0, SLOW_MS / 2]);
    expect(report.notes).toEqual(result.flatMap((ms) => [`starts ${ms}`, `ends ${ms}`]));
  });

  it("throws the first failing item's error, reports what came before it, and starts no item after", async () => {
    const started: number[] = [];
    const items = Array.from({ length: 200 }, (_, item) => item);
    const notes: string[] = [];
    const run = collectReport(async () => {
      try {
        await withThreads(undefined, () =>
          inOrder(items, async (item) => {
            started.push(item);
            reportNote(`item ${item}`);
            // The later of the two failures ends first.
            if (item === 1) await sleep(SLOW_MS);
            if (item === 1 || item === 2) throw new Error(`item ${item} failed`);
            await sleep(SLOW_MS);
          }),
        );
      } catch (err) {
        notes.push(String(err));
      }
    });
    const { report } = await run;
    expect(notes).toEqual(['Error: item 1 failed']);
    expect(report.notes).toEqual(['item 0', 'item 1']);
    expect(started.length).toBeLessThan(items.length);
  });
});

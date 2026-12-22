import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { monoRecording } from '../../src/opus.js';
import { collectReport, reportNote } from '../../src/report.js';
import { bobSetBake } from '../../src/stages/atlas-bake.js';
import { packMapConversion } from '../../src/stages/maps/pack-map.js';
import { musicTrack } from '../../src/stages/music/render.js';
import { soundFile } from '../../src/stages/sounds/encode.js';
import { WorkerPool } from '../../src/work/pool.js';
import { inOrder, runTask, type Task, threadCount, withThreads } from '../../src/work/task.js';
import { makeTempDir, type TempDir } from '../support/game-tree.js';

const SLOW_MS = 20;
const GIB = 1024 ** 3;

describe('threadCount', () => {
  it('takes half the cores, and fewer where the memory would not hold them', () => {
    expect(threadCount(32, 64 * GIB)).toBe(16);
    expect(threadCount(16, 8 * GIB)).toBe(4);
    expect(threadCount(1, GIB)).toBe(1);
  });
});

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

describe('a task in a worker thread', () => {
  let temp: TempDir;
  beforeEach(async () => {
    temp = await makeTempDir('task');
  });
  afterEach(() => temp.cleanup());

  /** A task of a module written just now, which is therefore newer than this process. */
  async function shout(): Promise<Task<string, string>> {
    const file = join(temp.path, 'shout.mjs');
    await writeFile(file, 'export const shout = { run: (input) => input.toUpperCase() };\n');
    return { module: pathToFileURL(file).href, name: 'shout', run: (input) => input.toUpperCase() };
  }

  it('is found by the module and name each pipeline task gives', async () => {
    for (const task of [monoRecording, bobSetBake, packMapConversion, musicTrack, soundFile])
      expect((await import(task.module))[task.name]).toBe(task);
  });

  it('runs in the worker the pipeline starts, which names a task its module lacks', async () => {
    const worker = join(temp.path, 'worker.mjs');
    const entry = new URL('../../src/work/worker.ts', import.meta.url);
    await build({
      entryPoints: [entry.pathname],
      outfile: worker,
      bundle: true,
      platform: 'node',
      format: 'esm',
    });
    const pool = new WorkerPool(1, pathToFileURL(worker));
    const task = await shout();
    try {
      expect((await pool.run(task, 'a')).outcome).toEqual({ status: 'fulfilled', value: 'A' });
      expect((await pool.run({ ...task, name: 'whisper' }, 'a')).outcome).toMatchObject({
        status: 'rejected',
        reason: { message: expect.stringContaining('exports no task whisper') },
      });
    } finally {
      await pool.close();
    }
  });

  it('fails a run whose code was compiled again meanwhile', async () => {
    const compiled = await shout();
    await expect(withThreads(undefined, () => runTask(compiled, 'a'))).rejects.toThrow('run the build again');
    const settled = { ...compiled, module: new URL('../../src/errors.ts', import.meta.url).href };
    expect(await withThreads(undefined, () => runTask(settled, 'a'))).toBe('A');
  });
});

import { mkdir, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collectReport, type HeldOutcome } from '../../src/report.js';
import { ResultStore } from '../../src/work/results.js';
import type { Task } from '../../src/work/task.js';
import { makeTempDir, type TempDir } from '../support/game-tree.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Longer than a step of the clock that stamps files. */
const CLOCK_STEP_MS = 50;

describe('ResultStore', () => {
  let temp: TempDir;
  let dir: string;
  let made: string[];

  beforeEach(async () => {
    temp = await makeTempDir('results');
    dir = join(temp.path, 'store');
    made = [];
    await writeFile(
      join(temp.path, 'encode.mjs'),
      "import { level } from './level.mjs';\nexport { level };\n",
    );
    await writeFile(join(temp.path, 'level.mjs'), 'export const level = 1;\n');
  });

  afterEach(() => temp.cleanup());

  /** Reuses the result for `input` as a run of its own would: the code digest is read once a run. */
  async function reuse(
    input: string,
    outcome: HeldOutcome<string>['outcome'] = { status: 'fulfilled', value: `made of ${input}` },
    meanwhile = async (): Promise<void> => {},
  ): Promise<HeldOutcome<string>> {
    const task: Task<string, string> = {
      module: pathToFileURL(join(temp.path, 'encode.mjs')).href,
      name: 'encode',
      run: () => 'unused',
      kept: (output) => output !== 'half made',
    };
    // The clock's whole milliseconds may lie before a file written just now.
    return new ResultStore(dir, Date.now() + 1).reuse(task, input, async () => {
      made.push(input);
      await meanwhile();
      return { outcome, reported: [`encoding ${input}`] };
    });
  }

  const entries = async (): Promise<string[]> =>
    (await readdir(join(dir, 'encode'))).map((name) => join(dir, 'encode', name));

  it('serves a kept result with its reports, and makes another input its own', async () => {
    const first = await reuse('a');
    expect(await reuse('a')).toEqual(first);
    expect(first.reported).toEqual(['encoding a']);
    expect((await reuse('b')).outcome).toEqual({ status: 'fulfilled', value: 'made of b' });
    expect(made).toEqual(['a', 'b']);
  });

  it('makes a result again once any module its task reaches changes, but not for a comment', async () => {
    await reuse('a');
    await writeFile(join(temp.path, 'level.mjs'), '// The level.\nexport const level = 1;\n');
    await reuse('a');
    expect(made).toEqual(['a']);
    await writeFile(join(temp.path, 'level.mjs'), 'export const level = 2;\n');
    await reuse('a');
    expect(made).toEqual(['a', 'a']);
  });

  it('keeps no result of a run whose code changed under it', async () => {
    const recompile = async (): Promise<void> => {
      await sleep(CLOCK_STEP_MS);
      await writeFile(join(temp.path, 'level.mjs'), 'export const level = 2;\n');
    };
    await reuse('a', { status: 'fulfilled', value: 'made of a' }, recompile);
    expect(await entries()).toEqual([]);
  });

  it('makes a damaged entry again', async () => {
    await reuse('a');
    const [entry = ''] = await entries();
    const bytes = await readFile(entry);
    bytes[bytes.length - 1] = (bytes.at(-1) ?? 0) ^ 1;
    await writeFile(entry, bytes);
    expect((await reuse('a')).outcome).toEqual({ status: 'fulfilled', value: 'made of a' });
    await writeFile(entry, '');
    await reuse('a');
    expect(made).toEqual(['a', 'a', 'a']);
  });

  it('makes an unreadable entry again', async () => {
    await reuse('a');
    const [entry = ''] = await entries();
    await rm(entry);
    await mkdir(entry);
    expect((await reuse('a')).outcome).toEqual({ status: 'fulfilled', value: 'made of a' });
    expect(made).toEqual(['a', 'a']);
  });

  it('keeps no failure and no result its task holds unworthy, and leaves nothing behind', async () => {
    const failed = await reuse('a', { status: 'rejected', reason: new Error('no') });
    expect(failed.outcome.status).toBe('rejected');
    await reuse('a', { status: 'fulfilled', value: 'half made' });
    expect(await entries()).toEqual([]);
    await reuse('a');
    expect(made).toEqual(['a', 'a', 'a']);
  });

  it('makes a result two runs ask for at once in one of them', async () => {
    const outcomes = await Promise.all([reuse('a'), reuse('a'), reuse('a')]);
    expect(made).toEqual(['a']);
    expect(outcomes[2]).toEqual(outcomes[0]);
  });

  it('sweeps the entries long unused, then the longest unused beyond the size', async () => {
    const kept = async (): Promise<number> => (await entries()).length;
    for (const input of ['a', 'b', 'c']) await reuse(input);
    const [old = '', older = ''] = await entries();
    const daysAgo = (days: number): Date => new Date(Date.now() - days * DAY_MS);
    await utimes(old, daysAgo(1), daysAgo(1));
    await utimes(older, daysAgo(30), daysAgo(30));
    const store = new ResultStore(dir);
    await store.sweep();
    expect(await entries()).not.toContain(older);
    expect(await kept()).toBe(2);
    await store.sweep((await readFile(old)).length);
    expect(await entries()).not.toContain(old);
    expect(await kept()).toBe(1);
  });

  it('sweeps nothing it did not write', async () => {
    const foreign = [join(dir, 'notes.txt'), join(dir, 'data', 'old.zip'), join(dir, 'encode', 'old.zip')];
    await reuse('a');
    await mkdir(join(dir, 'data'));
    for (const path of foreign) {
      await writeFile(path, 'theirs');
      await utimes(path, new Date(0), new Date(0));
    }
    await new ResultStore(dir).sweep(0);
    for (const path of foreign) expect(await readFile(path, 'utf8')).toBe('theirs');
    expect(await entries()).toEqual([join(dir, 'encode', 'old.zip')]);
  });

  it('makes the results of a run whose store cannot be written, and says so once', async () => {
    await writeFile(dir, 'a file where the store belongs');
    const store = new ResultStore(dir, Date.now() + 1);
    const task: Task<string, string> = {
      module: pathToFileURL(join(temp.path, 'encode.mjs')).href,
      name: 'encode',
      run: () => 'unused',
      kept: () => true,
    };
    const make = async (): Promise<HeldOutcome<string>> => ({
      outcome: { status: 'fulfilled', value: 'made' },
      reported: [],
    });
    const { result, report } = await collectReport(async () => {
      const outcomes = [await store.reuse(task, 'a', make), await store.reuse(task, 'b', make)];
      await store.sweep();
      return outcomes.map(({ outcome }) => outcome.status);
    });
    expect(result).toEqual(['fulfilled', 'fulfilled']);
    expect(report.notes).toEqual([expect.stringContaining('results are not kept')]);
  });
});

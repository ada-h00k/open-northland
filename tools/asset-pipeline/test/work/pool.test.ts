import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WorkerPool } from '../../src/work/pool.js';
import type { Task } from '../../src/work/task.js';
import { makeTempDir, type TempDir } from '../support/game-tree.js';

/** Stands in for the built worker: echoes its input, and dies when told, during a job or after one. */
const WORKER = `
import { parentPort } from 'node:worker_threads';
parentPort.on('message', ({ input }) => {
  if (input === 'die') process.exit(3);
  parentPort.postMessage({ outcome: { status: 'fulfilled', value: input }, reported: [] });
  if (input === 'die after') setTimeout(() => process.exit(3), 1);
});
`;
const DEATH_MS = 100;

const echo: Task<string, string> = { module: 'unused', name: 'echo', run: (input) => input };

describe('WorkerPool', () => {
  let temp: TempDir;
  let pool: WorkerPool;

  beforeEach(async () => {
    temp = await makeTempDir('pool');
    const entry = join(temp.path, 'worker.mjs');
    await writeFile(entry, WORKER);
    pool = new WorkerPool(1, pathToFileURL(entry));
  });

  afterEach(async () => {
    await pool.close();
    await temp.cleanup();
  });

  it('fails the job of a thread that dies and runs the ones behind it on another', async () => {
    const [died, next] = await Promise.allSettled([pool.run(echo, 'die'), pool.run(echo, 'a')]);
    expect(died).toMatchObject({
      status: 'rejected',
      reason: { message: expect.stringContaining('status 3') },
    });
    expect(next).toMatchObject({ status: 'fulfilled', value: { outcome: { value: 'a' } } });
  });

  it('fails the job whose input no thread can take and runs the ones behind it', async () => {
    const uncloneable = (() => 'a function') as unknown as string;
    const [refused, next] = await Promise.allSettled([pool.run(echo, uncloneable), pool.run(echo, 'a')]);
    expect(refused).toMatchObject({ status: 'rejected', reason: { name: 'DataCloneError' } });
    expect(next).toMatchObject({ status: 'fulfilled', value: { outcome: { value: 'a' } } });
  });

  it('gives no job to a thread that died after its last one', async () => {
    await pool.run(echo, 'die after');
    await sleep(DEATH_MS);
    // On a slow machine the thread may still be dying, which fails the job; neither may leave it waiting.
    await Promise.allSettled([pool.run(echo, 'a')]);
    expect((await pool.run(echo, 'b')).outcome).toEqual({ status: 'fulfilled', value: 'b' });
  });
});

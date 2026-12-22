import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { deserialize, serialize } from 'node:v8';
import type { HeldOutcome } from '../report.js';
import { type TaskCode, taskCode, unchangedSince } from './code.js';
import type { Task } from './task.js';

/** Part of every key; a change to what an entry holds bumps it. */
const ENTRY_FORMAT = 1;
const DIGEST = 'sha256';
const DIGEST_BYTES = 32;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** An entry no build used for this long is removed. */
const UNUSED_MS = 14 * DAY_MS;
/** The size the store is cut down to after a run, about six sets of results. */
const MAX_STORE_BYTES = 3 * 1024 ** 3;

const CLAIM_SUFFIX = '.claim';
const PARTIAL_SUFFIX = '.partial';
/** Longer than any one result takes: a claim or partial file this old was left by a stopped build. */
const ABANDONED_MS = 10 * MINUTE_MS;
const CLAIM_POLL_MS = 50;

/**
 * Task results on disk, each named by a digest of the task's input and of the code that makes it, so a
 * change of either finds no entry instead of a stale one. Builds of several checkouts share one
 * directory: an entry appears whole by a rename, and a build waits for the result another is making.
 */
export class ResultStore {
  readonly #code = new Map<string, Promise<TaskCode | undefined>>();
  readonly #pending = new Map<string, Promise<HeldOutcome<unknown>>>();

  /** `loadedMs` is when this process began to load code. A task whose code changed since may run either
   *  version, so its results are neither taken from the store nor kept. */
  constructor(
    readonly dir: string,
    readonly loadedMs = performance.timeOrigin,
  ) {}

  /** The kept outcome of `task` for `input`, or `make`'s, which is kept when the task says so. */
  async reuse<Input, Output>(
    task: Task<Input, Output>,
    input: Input,
    make: () => Promise<HeldOutcome<Output>>,
  ): Promise<HeldOutcome<Output>> {
    const code = await this.#codeOf(task.module);
    if (code === undefined) return make();
    const key = createHash(DIGEST)
      .update(serialize([ENTRY_FORMAT, code.digest, task.name, input]))
      .digest('hex');
    const path = join(this.dir, task.name, key);
    let pending = this.#pending.get(path) as Promise<HeldOutcome<Output>> | undefined;
    if (pending === undefined) {
      const worthKeeping = async (output: Output): Promise<boolean> =>
        task.kept?.(output) === true && (await unchangedSince(code.files, this.loadedMs));
      pending = readOrMake(path, make, worthKeeping).finally(() => this.#pending.delete(path));
      this.#pending.set(path, pending);
    }
    return pending;
  }

  /** Removes the entries no build used lately, then the longest unused ones beyond `maxBytes`. */
  async sweep(maxBytes = MAX_STORE_BYTES): Promise<void> {
    const now = Date.now();
    const kept: { readonly path: string; readonly size: number; readonly usedMs: number }[] = [];
    for (const path of await filesUnder(this.dir)) {
      const file = await stat(path).catch(() => undefined);
      if (file === undefined) continue;
      const passing = path.endsWith(CLAIM_SUFFIX) || path.endsWith(PARTIAL_SUFFIX);
      if (now - file.mtimeMs > (passing ? ABANDONED_MS : UNUSED_MS)) await rm(path, { force: true });
      else if (!passing) kept.push({ path, size: file.size, usedMs: file.mtimeMs });
    }
    let bytes = 0;
    for (const { path, size } of kept.sort((a, b) => b.usedMs - a.usedMs)) {
      bytes += size;
      if (bytes > maxBytes) await rm(path, { force: true });
    }
  }

  /** The code this process runs for `module`, or none when it changed since the process began. */
  #codeOf(module: string): Promise<TaskCode | undefined> {
    let code = this.#code.get(module);
    if (code === undefined) {
      code = taskCode(module).then(async (read) =>
        (await unchangedSince(read.files, this.loadedMs)) ? read : undefined,
      );
      this.#code.set(module, code);
    }
    return code;
  }
}

async function readOrMake<Output>(
  path: string,
  make: () => Promise<HeldOutcome<Output>>,
  worthKeeping: (output: Output) => Promise<boolean>,
): Promise<HeldOutcome<Output>> {
  await mkdir(dirname(path), { recursive: true });
  const claim = path + CLAIM_SUFFIX;
  for (;;) {
    const kept = await readEntry<Output>(path);
    if (kept !== undefined) return kept;
    if (await claimed(claim)) break;
    await sleep(CLAIM_POLL_MS);
  }
  try {
    // Another build may have finished it between the read and the claim.
    const kept = await readEntry<Output>(path);
    if (kept !== undefined) return kept;
    const made = await make();
    if (made.outcome.status === 'fulfilled' && (await worthKeeping(made.outcome.value))) {
      await writeEntry(path, made);
    }
    return made;
  } finally {
    await rm(claim, { force: true });
  }
}

/** The outcome kept at `path`; a missing or damaged entry is none. */
async function readEntry<Output>(path: string): Promise<HeldOutcome<Output> | undefined> {
  const entry = await readFile(path).catch(absent);
  if (entry === undefined) return undefined;
  const body = entry.subarray(DIGEST_BYTES);
  if (!digestOf(body).equals(entry.subarray(0, DIGEST_BYTES))) return undefined;
  const now = new Date();
  await utimes(path, now, now).catch(absent);
  return deserialize(body) as HeldOutcome<Output>;
}

async function writeEntry(path: string, held: HeldOutcome<unknown>): Promise<void> {
  const body = serialize(held);
  const partial = `${path}.${process.pid}${PARTIAL_SUFFIX}`;
  await writeFile(partial, [digestOf(body), body]);
  await rename(partial, path);
}

function digestOf(bytes: Uint8Array): Buffer {
  return createHash(DIGEST).update(bytes).digest();
}

/** Whether this process now holds `claim`. A claim only spares two builds the same work, so losing one
 *  to a race costs time, never a result; one whose build is gone is removed for the next try. */
async function claimed(claim: string): Promise<boolean> {
  try {
    await writeFile(claim, String(process.pid), { flag: 'wx' });
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
  }
  const [holder, file] = await Promise.all([
    readFile(claim, 'utf8').catch(absent),
    stat(claim).catch(absent),
  ]);
  if (holder === undefined || file === undefined) return false;
  if (Date.now() - file.mtimeMs > ABANDONED_MS || (holder !== '' && !isRunning(Number(holder)))) {
    await rm(claim, { force: true });
  }
  return false;
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

async function filesUnder(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(absent);
  return (entries ?? []).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

function absent(err: NodeJS.ErrnoException): undefined {
  if (err.code === 'ENOENT') return undefined;
  throw err;
}

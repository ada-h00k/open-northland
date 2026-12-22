import { AsyncLocalStorage } from 'node:async_hooks';
import { availableParallelism, totalmem } from 'node:os';
import { type HeldOutcome, holdReports, replayReports } from '../report.js';
import { taskSources, unchangedSince } from './code.js';
import { WorkerPool } from './pool.js';
import { ResultStore } from './results.js';

/**
 * A function of its input alone, exported by `module` under `name` so that a worker thread can load it.
 * Input and output cross threads and the disk, so both are plain data: no functions, no class instances.
 */
export interface Task<Input, Output> {
  /** The `import.meta.url` of the module that exports the task. */
  readonly module: string;
  readonly name: string;
  readonly run: (input: Input) => Output | Promise<Output>;
  /** Set for a slow encoder, whose results the store keeps for the same input and code: whether this one
   *  is worth keeping, which a failure that a second try may mend is not. */
  readonly kept?: (output: Output) => boolean;
}

/** More threads than this gain little on one pack and leave no room for another worktree's build. */
const MAX_THREADS = 16;
/** Twice what one thread was measured to take at most, so that a build leaves the machine half its memory. */
const MEMORY_PER_THREAD = 2 * 1024 ** 3;
/** Items in flight per thread, so that a thread finds its next input ready. */
const ITEMS_PER_THREAD = 2;

/** The threads one run computes on, and the size its thread pool is given: half the logical cores, fewer
 *  on a machine short of memory. */
export function threadCount(cores = availableParallelism(), memory = totalmem()): number {
  return Math.max(1, Math.min(MAX_THREADS, Math.floor(cores / 2), Math.floor(memory / MEMORY_PER_THREAD)));
}

interface Threads {
  /** The threads of the items converting now; between them there are none, so the memory one stage's
   *  threads grew is returned before the next starts. */
  readonly pool?: WorkerPool;
  readonly results: ResultStore | undefined;
  /** The modules of the tasks run so far. */
  readonly modules: Set<string>;
}

/** The threads of the run in this async context. Outside one, as in a stage's test, work runs inline,
 *  nothing is kept and items go one after another. */
const current = new AsyncLocalStorage<Threads>();

/** Runs `convert` with its items spread over threads, and its kept results under `cacheDir` when given. */
export async function withThreads<T>(cacheDir: string | undefined, convert: () => Promise<T>): Promise<T> {
  const results = cacheDir === undefined ? undefined : new ResultStore(cacheDir);
  const modules = new Set<string>();
  try {
    const converted = await current.run({ results, modules }, convert);
    await assertOneVersionRan(modules);
    return converted;
  } finally {
    await results?.sweep();
  }
}

/** Each stage's threads load the code as it is on disk by then, so a compile meanwhile would have mixed two
 *  versions in one tree. */
async function assertOneVersionRan(modules: Iterable<string>): Promise<void> {
  const sources = await Promise.all([...modules].map(taskSources));
  if (!(await unchangedSince(sources.flat(), performance.timeOrigin)))
    throw new Error('the pipeline was compiled again during the build; run the build again');
}

/** The output of `task` for `input`: a kept one, or made on a thread of the {@link inOrder} it is run
 *  in. What the task reports is reported here, a kept result's reports included. */
export async function runTask<Input, Output>(task: Task<Input, Output>, input: Input): Promise<Output> {
  const { pool, results, modules } = current.getStore() ?? {};
  modules?.add(task.module);
  const make = (): Promise<HeldOutcome<Output>> =>
    pool === undefined ? holdReports(async () => task.run(input)) : pool.run(task, input);
  const { outcome, reported } =
    task.kept !== undefined && results !== undefined ? await results.reuse(task, input, make) : await make();
  replayReports(reported);
  if (outcome.status === 'rejected') throw outcome.reason;
  return outcome.value;
}

/**
 * `convert` of every item, side by side, with the results, the reports and the failure of a run that takes
 * them one by one: reports come in item order, and the first failing item's error is thrown once the
 * items already started have ended. No item starts after a failure.
 */
export async function inOrder<Item, Result>(
  items: readonly Item[],
  convert: (item: Item) => Promise<Result>,
): Promise<Result[]> {
  const threads = current.getStore();
  const pool = threads === undefined ? undefined : new WorkerPool(threadCount());
  const lanes = pool === undefined ? 1 : pool.size * ITEMS_PER_THREAD;
  const outcomes: HeldOutcome<Result>[] = [];
  // Shared by the lanes, so items start in order and every item before a failed one has an outcome.
  const queue = items.entries();
  let failed = false;
  const lane = async (): Promise<void> => {
    for (const [at, item] of queue) {
      const held = await holdReports(() => convert(item));
      outcomes[at] = held;
      if (held.outcome.status === 'rejected') failed = true;
      if (failed) return;
    }
  };
  const convertAll = () => Promise.all(Array.from({ length: Math.min(lanes, items.length) }, lane));
  if (threads === undefined || pool === undefined) await convertAll();
  else {
    await current.run({ ...threads, pool }, convertAll);
    await pool.close();
  }
  return outcomes.map(({ outcome, reported }) => {
    replayReports(reported);
    if (outcome.status === 'rejected') throw outcome.reason;
    return outcome.value;
  });
}

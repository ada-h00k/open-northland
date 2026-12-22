import { Worker } from 'node:worker_threads';
import type { HeldOutcome } from '../report.js';
import type { Task } from './task.js';

/** What a worker is asked: the exported task to load, and its input. */
export interface TaskRequest {
  readonly module: string;
  readonly name: string;
  readonly input: unknown;
}

interface Job {
  readonly request: TaskRequest;
  readonly done: (outcome: HeldOutcome<unknown>) => void;
  readonly fail: (error: Error) => void;
}

/** Up to `size` worker threads, started as jobs come and each given one job at a time. */
export class WorkerPool {
  readonly #queue: Job[] = [];
  readonly #idle: Worker[] = [];
  readonly #jobs = new Map<Worker, Job | undefined>();

  constructor(
    readonly size: number,
    readonly entry = new URL('./worker.js', import.meta.url),
  ) {}

  /** Runs `task` in a worker; rejects only when the worker itself dies, a failed task is an outcome. */
  run<Input, Output>(task: Task<Input, Output>, input: Input): Promise<HeldOutcome<Output>> {
    return new Promise((resolve, reject) => {
      this.#queue.push({
        request: { module: task.module, name: task.name, input },
        done: resolve as Job['done'],
        fail: reject,
      });
      this.#next();
    });
  }

  async close(): Promise<void> {
    await Promise.all([...this.#jobs.keys()].map((worker) => worker.terminate()));
  }

  #next(): void {
    if (this.#queue.length === 0) return;
    const worker = this.#idle.pop() ?? (this.#jobs.size < this.size ? this.#start() : undefined);
    if (worker === undefined) return;
    const job = this.#queue.shift();
    this.#jobs.set(worker, job);
    try {
      worker.postMessage(job?.request);
    } catch (err) {
      // The input cannot be copied to a thread, so the thread never got the job.
      this.#jobs.set(worker, undefined);
      this.#idle.push(worker);
      job?.fail(err as Error);
      this.#next();
    }
  }

  #start(): Worker {
    const worker = new Worker(this.entry);
    const take = (): Job | undefined => {
      const job = this.#jobs.get(worker);
      this.#jobs.set(worker, undefined);
      return job;
    };
    worker.on('message', (outcome: HeldOutcome<unknown>) => {
      const job = take();
      this.#idle.push(worker);
      this.#next();
      job?.done(outcome);
    });
    const lost = (error: Error): void => {
      take()?.fail(error);
      this.#jobs.delete(worker);
      const idle = this.#idle.indexOf(worker);
      if (idle >= 0) this.#idle.splice(idle, 1);
      this.#next();
    };
    worker.on('error', lost);
    worker.on('exit', (code) => lost(new Error(`a worker thread exited with status ${code}`)));
    this.#jobs.set(worker, undefined);
    return worker;
  }
}

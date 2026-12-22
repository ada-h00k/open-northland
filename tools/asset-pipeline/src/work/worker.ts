import { parentPort } from 'node:worker_threads';
import { holdReports } from '../report.js';
import type { TaskRequest } from './pool.js';
import type { Task } from './task.js';

parentPort?.on('message', async ({ module, name, input }: TaskRequest) => {
  const outcome = await holdReports(async () => {
    const task = ((await import(module)) as Record<string, Task<unknown, unknown>>)[name];
    if (task === undefined) throw new Error(`${module} exports no task ${name}`);
    return task.run(input);
  });
  parentPort?.postMessage(outcome);
});

import { spawn } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';

/** The compiled `bench:map` program, below its checkout's root. */
export const MAP_BENCH_PROGRAM = 'packages/app/dist-tsc/bench/map-tick.js';

/** One running bench: `done` settles when it exits, `stop` ends it early. */
export interface BenchRun {
  readonly done: Promise<void>;
  stop(): void;
}

/** Starts `checkout`'s map bench as its own process under the knobs of `env`; it writes `report` and prints
 *  into `log`. */
export function launchMapBench(
  checkout: string,
  env: NodeJS.ProcessEnv,
  report: string,
  log: string,
): BenchRun {
  const fd = openSync(log, 'w');
  const child = spawn(process.execPath, [MAP_BENCH_PROGRAM], {
    cwd: checkout,
    env: { ...env, ON_BENCH_JSON: report },
    stdio: ['ignore', fd, fd],
  });
  const done = new Promise<void>((resolve, fail) => {
    child.on('error', fail);
    child.on('exit', (code, signal) => {
      closeSync(fd);
      if (code === 0) resolve();
      else fail(new Error(`${checkout} exited with ${signal ?? code}; see ${log}`));
    });
  });
  const stop = (): void => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  };
  return { done, stop };
}

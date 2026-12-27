import { mkdirSync, readFileSync } from 'node:fs';
import { availableParallelism, freemem } from 'node:os';
import { join } from 'node:path';
import { TICKS_PER_MINUTE } from '@open-northland/sim';
import { loadContentUnderTest } from '../test/real-content/helpers.js';
import { checkoutRoot } from '../test/support/checkout-root.js';
import { type MatchTowns, meanStanding, townsOf } from './house-mix/average.js';
import { writeHouseMix } from './house-mix/module.js';
import { MEASURED_MINUTE, type SuiteMatch, suiteMatches } from './house-mix/suite.js';
import { intEnv } from './knobs.js';
import { type BenchRun, launchMapBench } from './launch.js';
import { readReport } from './report/index.js';
import { benchOutDir } from './store.js';

/**
 * How many houses of each type a computer player's town has standing - `npm run bench:house-mix`. Plays the
 * suite of `house-mix/suite.ts` as `bench:map` processes, several at once, and writes the counts the Knowledge
 * window weighs its average house by. A match that fails ends the run at once, a seat without a town
 * once all are played; the written counts then stay as they were.
 */

/** A match of eight seats peaks at 0.8 GiB. */
const MATCH_MEMORY_BYTES = 1024 ** 3;
const MS_PER_MINUTE = 60_000;

/** Half the processors, as far as the free memory carries. */
function defaultParallel(): number {
  const byMemory = Math.floor(freemem() / MATCH_MEMORY_BYTES);
  return Math.max(1, Math.min(Math.floor(availableParallelism() / 2), byMemory));
}

/** The knobs of one match. The suite says what is played, so only the extra minutes to report come from the
 *  caller. */
function matchEnvironment(match: SuiteMatch): NodeJS.ProcessEnv {
  const inherited = Object.entries(process.env).filter(
    ([name]) => !name.startsWith('ON_BENCH_') || name === 'ON_BENCH_STATS_MINUTES',
  );
  return {
    ...Object.fromEntries(inherited),
    ON_BENCH_SESSION: match.search,
    ON_BENCH_WARMUP: '0',
    ON_BENCH_TICKS: `${MEASURED_MINUTE * TICKS_PER_MINUTE}`,
  };
}

/** Plays every match, `parallel` at a time, and counts its towns; the first match to fail stops the rest. */
async function playSuite(
  matches: readonly SuiteMatch[],
  parallel: number,
  dir: string,
): Promise<readonly MatchTowns[]> {
  const results: MatchTowns[] = [];
  const queue = [...matches];
  const running = new Set<BenchRun>();
  const playQueue = async (): Promise<void> => {
    for (let match = queue.shift(); match !== undefined; match = queue.shift()) {
      const file = join(dir, `${match.mapId}.json`);
      const run = launchMapBench(
        checkoutRoot(),
        matchEnvironment(match),
        file,
        join(dir, `${match.mapId}.log`),
      );
      running.add(run);
      await run.done;
      running.delete(run);
      const result = townsOf(match, readReport(JSON.parse(readFileSync(file, 'utf8')), file));
      results.push(result);
      const { towns, townless } = result;
      console.log(`house-mix: ${results.length}/${matches.length} ${match.mapId}, ${towns.length} towns`);
      for (const seat of townless) console.log(`house-mix: ${seat} has no town`);
    }
  };
  try {
    await Promise.all(Array.from({ length: parallel }, playQueue));
  } catch (err) {
    queue.length = 0;
    for (const run of running) run.stop();
    throw err;
  }
  return results;
}

async function main(): Promise<void> {
  const startMs = performance.now();
  // First, so a checkout without generated content fails before anything is played.
  const { merge } = await loadContentUnderTest();
  const matches = suiteMatches();
  const parallel = intEnv('ON_BENCH_PARALLEL', defaultParallel(), 1);
  const dir = join(benchOutDir(), 'house-mix', new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(dir, { recursive: true });
  console.log(`house-mix: ${matches.length} matches to minute ${MEASURED_MINUTE}, ${parallel} at once`);
  console.log(`house-mix: reports under ${dir}`);

  const results = await playSuite(matches, parallel, dir);
  const townless = results.flatMap((result) => result.townless);
  if (townless.length > 0) throw new Error(`these seats have no town to count:\n${townless.join('\n')}`);
  const towns = results.flatMap((result) => result.towns);
  const path = writeHouseMix({
    minute: MEASURED_MINUTE,
    matches: matches.length,
    seats: towns.length,
    standing: Object.fromEntries(meanStanding(merge.content, towns)),
  });
  const minutes = (performance.now() - startMs) / MS_PER_MINUTE;
  console.log(`house-mix: ${towns.length} towns counted in ${minutes.toFixed(0)} min, written to ${path}`);
}

await main().catch((err: unknown) => {
  console.error(`bench:house-mix: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});

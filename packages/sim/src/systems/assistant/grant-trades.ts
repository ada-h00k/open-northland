import type { ContentSet } from '@open-northland/data';
import type { AssistantGrantGroup } from '../../components/index.js';
import { CIVILIST_JOB } from '../../core/content-index/jobs.js';
import { isFighterJob, isPriestJob, isScoutJob } from '../readviews/index.js';

/**
 * Whether the assistant hands `jobType` a tool (authored). A fighter sheds it on enlisting, and the scout,
 * the priest and the civilian are passed over so scarce tools go to the trades that work with them. Binds
 * only the assistant.
 */
export function toolHelpsJob(content: ContentSet, jobType: number): boolean {
  return (
    !isFighterJob(content, jobType) &&
    !isScoutJob(content, jobType) &&
    !isPriestJob(content, jobType) &&
    jobType !== CIVILIST_JOB
  );
}

/**
 * Whether the assistant hands `jobType` a good that raises experience (authored): a fighter, a man without a
 * trade, who takes it into his first one, and a worker who {@link learnsAtWork}. Binds only the assistant.
 */
export function experienceRaiseHelpsJob(content: ContentSet, jobType: number): boolean {
  return isFighterJob(content, jobType) || jobType === CIVILIST_JOB || learnsAtWork(content, jobType);
}

/** Whether the assistant spends experience raises on the worker `jobType`: any that trains a general track.
 *  Owner's ruling: every trade but the scout's. */
export function learnsAtWork(content: ContentSet, jobType: number): boolean {
  return (
    !isFighterJob(content, jobType) &&
    !isScoutJob(content, jobType) &&
    jobType !== CIVILIST_JOB &&
    trainedJobsOf(content).has(jobType)
  );
}

/** The jobs with a general experience track, per content set. */
const trainedJobs = new WeakMap<ContentSet, ReadonlySet<number>>();

function trainedJobsOf(content: ContentSet): ReadonlySet<number> {
  let jobs = trainedJobs.get(content);
  if (jobs === undefined) {
    jobs = new Set(content.jobExperience.filter((t) => t.goodTypes.length === 0).map((t) => t.jobType));
    trainedJobs.set(content, jobs);
  }
  return jobs;
}

/** The group a man of `jobType` takes the assistant's carried grants as: a fighter, a man without a
 *  trade, or a man with one. */
export function assistantGrantGroupOf(content: ContentSet, jobType: number | null): AssistantGrantGroup {
  if (isFighterJob(content, jobType)) return 'soldiers';
  return jobType === null || jobType === CIVILIST_JOB ? 'civilians' : 'workers';
}

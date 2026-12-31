import { type ContentSet, MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  Building,
  hasMissionBehaviour,
  learningSlowdownFactor,
  ownerOf,
  type SettlerIdentity,
  SettlerProgress,
  sameSide,
  TrainingOrder,
} from '../../components/index.js';
import type { Command } from '../../core/commands/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import {
  experienceRequirementMet,
  goodEnabled,
  jobEnabled,
  type NeedSubject,
  needRowsFor,
  PRACTICE_COURSE_TICKS,
  practiceRefusal,
} from '../progression/index.js';
import { ATOMIC_EVENT_TYPE_GET_TRAINING, atomicClip, atomicDuration } from '../readviews/animations.js';
import { isFighterJob, isSchoolType, settlerIdentity } from '../readviews/index.js';
import { EXERCISE_ATOMIC_ID } from '../settlers/atomics/start.js';
import { mayChangeTrade } from './guards.js';
import { mayWalkToDrill, startDrill } from './training.js';

/** The repetition a finished course ends on, played after the last point was earned. */
const CLOSING_REPETITIONS = 1;

/** A `train` row's lesson points for one job or good, undefined when the tribe teaches it no lesson. */
function trainPoints(
  content: ContentSet,
  tribeId: number,
  target: 'job' | 'good',
  typeId: number,
): number | undefined {
  let points: number | undefined;
  for (const row of contentIndex(content).tribes.get(tribeId)?.jobRequirements ?? []) {
    if (row.requirement !== 'train' || row.target !== target || row.targetId !== typeId) continue;
    points = Math.max(points ?? 0, row.amount);
  }
  return points;
}

/** Whether the school holds courses in `jobType`: the trade or one of its goods carries a `train` row. */
function schoolTeachesTrade(content: ContentSet, tribeId: number, jobType: number): boolean {
  if (isFighterJob(content, jobType)) return false;
  if (trainPoints(content, tribeId, 'job', jobType) !== undefined) return true;
  const tribe = contentIndex(content).tribes.get(tribeId);
  return (tribe?.jobEnables ?? []).some(
    (edge) =>
      edge.kind === 'good' &&
      edge.jobType === jobType &&
      trainPoints(content, tribeId, 'good', edge.targetId) !== undefined,
  );
}

/**
 * A course's cost in lesson points, undefined when the school holds no such course. A good is taught with
 * its producer trade ({@link schoolMethodJob}) and costs the trade's `trainforjob` plus its own
 * `trainforgood`; a good without a row adds nothing, and the trade is charged whether or not the pupil
 * already holds it. Original behavior, unconfirmed against the running original. Authored: a good whose
 * course would cost nothing has no course, since there is nothing to teach, nor does one every worker of the
 * trade makes ({@link comesWithTrade}).
 */
export function schoolCoursePoints(
  content: ContentSet,
  tribeId: number,
  target: 'job' | 'good',
  typeId: number,
  current: number | null,
): number | undefined {
  if (target === 'job') return trainPoints(content, tribeId, 'job', typeId);
  if (comesWithTrade(content, tribeId, typeId)) return undefined;
  const job = schoolMethodJob(content, tribeId, typeId, current);
  if (job === undefined) return undefined;
  const points =
    (trainPoints(content, tribeId, 'job', job) ?? 0) + (trainPoints(content, tribeId, 'good', typeId) ?? 0);
  return points > 0 ? points : undefined;
}

/** Whether a trade makes `good` with nothing to pick or learn: the charge of a storm's house, which asks its
 *  crew for no works, and the species of a nation that breeds them all on one feeding. Our rule. */
function comesWithTrade(content: ContentSet, tribeId: number, good: number): boolean {
  const index = contentIndex(content);
  return (
    index.stormCharges.has(good) ||
    (index.livestockTribeByGood.has(good) && index.tribes.get(tribeId)?.mixedHerd !== undefined)
  );
}

/**
 * How long a course of `points` keeps its pupil inside, in ticks: each exercise repetition earns the clip's
 * `GET_TRAINING` value, and the course ends on the repetition after the points are in. Original behavior,
 * unconfirmed against the running original; it ends the course at that repetition's event frame, an
 * approximation here to the repetition's end.
 */
export function schoolLessonTicks(content: ContentSet, pupil: SettlerIdentity, points: number): number {
  const perRepetition = exercisePointsPerRepetition(content, pupil);
  const repetitions = Math.ceil(points / Math.max(1, perRepetition)) + CLOSING_REPETITIONS;
  return repetitions * atomicDuration(content, pupil, EXERCISE_ATOMIC_ID);
}

/** The training points one exercise repetition earns `settler`: its clip's `GET_TRAINING` values. */
function exercisePointsPerRepetition(content: ContentSet, settler: SettlerIdentity): number {
  let points = 0;
  for (const event of atomicClip(content, settler, EXERCISE_ATOMIC_ID)?.events ?? [])
    if (event.type === ATOMIC_EVENT_TYPE_GET_TRAINING) points += event.value ?? 0;
  return Math.max(0, points);
}

/** A school, standing or still a foundation: a pupil may be sent to one before it stands. */
export function isSchoolOrFoundation(world: World, ctx: SystemContext, house: Entity): boolean {
  const building = world.tryGet(house, Building);
  if (building === undefined) return false;
  const type = contentIndex(ctx.content).buildings.get(building.buildingType);
  return type !== undefined && isSchoolType(type);
}

export function learn(world: World, ctx: SystemContext, command: Extract<Command, { kind: 'learn' }>): void {
  const { entity, house, target, typeId } = command;
  if (target === 'job' && isFighterJob(ctx.content, typeId)) return;
  if (
    !mayChangeTrade(world, entity) ||
    !isSchoolOrFoundation(world, ctx, house) ||
    !sameSide(world, entity, house)
  )
    return;
  const settler = settlerIdentity(world, ctx.content, entity);
  const { learned, experience } = world.get(entity, SettlerProgress);
  const known = { tribe: settler.tribe, jobType: settler.jobType, learned, experience };
  if (knowsCourse(ctx.content, known, target, typeId, learningSlowdownFactor(world))) return;
  const owner = ownerOf(world, entity);
  if (!(target === 'job' ? jobEnabled : goodEnabled)(world, ctx, owner, settler.tribe, typeId)) return;
  const points = schoolCoursePoints(ctx.content, settler.tribe, target, typeId, settler.jobType);
  if (points === undefined) return;
  if (target === 'good') {
    const job = schoolMethodJob(ctx.content, settler.tribe, typeId, settler.jobType);
    // The course teaches the good's trade too, and a school discovers none.
    if (job === undefined || !jobEnabled(world, ctx, owner, settler.tribe, job)) return;
  }
  const pending = world.tryGet(entity, TrainingOrder);
  if (pending?.house === house && pending.lesson?.kind === target && pending.lesson.typeId === typeId) return;
  if (pending?.house !== house && !mayWalkToDrill(world, ctx, entity, house)) return;
  // The learning slowdown stretches the course as it raises the thresholds.
  startDrill(
    world,
    ctx,
    entity,
    house,
    schoolLessonTicks(ctx.content, settler, points) * learningSlowdownFactor(world),
  );
  world.mut(entity, TrainingOrder).lesson = { kind: target, typeId };
}

/**
 * Whether `e` may be sent to the practice course of his trade at `house` now: the guards of {@link learn},
 * {@link practiceRefusal} and a door he can reach. Shared with the assistant.
 */
export function mayPractiseAt(world: World, ctx: SystemContext, e: Entity, house: Entity): boolean {
  if (!mayChangeTrade(world, e) || !isSchoolOrFoundation(world, ctx, house) || !sameSide(world, e, house))
    return false;
  if (hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.NO_JOB_EXPERIENCE)) return false;
  const settler = settlerIdentity(world, ctx.content, e);
  const { buildingType } = world.get(house, Building);
  if (practiceRefusal(ctx.content, settler, world.get(e, SettlerProgress), buildingType) !== undefined)
    return false;
  return world.tryGet(e, TrainingOrder)?.house === house || mayWalkToDrill(world, ctx, e, house);
}

/** The ticks a practice course owes, which the learning slowdown stretches as it does every course. */
export function practiceCourseTicks(world: World): number {
  return PRACTICE_COURSE_TICKS * learningSlowdownFactor(world);
}

/** Send `e` to the practice course of the trade he holds at `house` once {@link mayPractiseAt} passed. */
export function startPractice(world: World, ctx: SystemContext, e: Entity, house: Entity): void {
  const { jobType } = settlerIdentity(world, ctx.content, e);
  if (jobType === null) return;
  startDrill(world, ctx, e, house, practiceCourseTicks(world));
  world.mut(e, TrainingOrder).lesson = { kind: 'practice', typeId: jobType };
}

/** The `practiseTrade` order: the practice course of the trade held, at `house`. Re-issuing it is a no-op. */
export function practiseTrade(
  world: World,
  ctx: SystemContext,
  command: Extract<Command, { kind: 'practiseTrade' }>,
): void {
  const { entity, house } = command;
  const pending = world.tryGet(entity, TrainingOrder);
  if (pending?.house === house && pending.lesson?.kind === 'practice') return;
  if (mayPractiseAt(world, ctx, entity, house)) startPractice(world, ctx, entity, house);
}

/**
 * Whether a settler already holds a course, so a lesson in it would buy nothing: a trade it learned or
 * practises now or whose works it has done, a good it learned, or a good of a trade it holds that has no lesson
 * of its own or whose works it has done. `slowdown` is the match's learning slowdown.
 */
export function knowsCourse(
  content: ContentSet,
  settler: Omit<NeedSubject, 'owner'>,
  target: 'job' | 'good',
  typeId: number,
  slowdown: number,
): boolean {
  const { tribe, jobType, learned, experience } = settler;
  const worksDone = (kind: 'job' | 'good', id: number): boolean => {
    const tribeType = contentIndex(content).tribes.get(tribe);
    const rows = tribeType === undefined ? [] : needRowsFor(tribeType, kind, id);
    return (
      rows.length > 0 && rows.every((row) => experienceRequirementMet({ content }, experience, row, slowdown))
    );
  };
  const holdsJob = (job: number): boolean =>
    jobType === job || learned?.job.includes(job) === true || worksDone('job', job);
  if (target === 'job') return holdsJob(typeId);
  if (learned?.good.includes(typeId) === true) return true;
  if (trainPoints(content, tribe, 'good', typeId) !== undefined && !worksDone('good', typeId)) return false;
  const job = schoolMethodJob(content, tribe, typeId, jobType);
  return job !== undefined && holdsJob(job);
}

/** Whether the school teaches `jobType`'s trade more than one good, so a course in one was picked from a
 *  list rather than being the trade's only course. */
export function schoolTeachesMethodChoice(content: ContentSet, tribeId: number, jobType: number): boolean {
  const tribe = contentIndex(content).tribes.get(tribeId);
  if (tribe === undefined || !schoolTeachesTrade(content, tribeId, jobType)) return false;
  const methods = new Set<number>();
  for (const edge of tribe.jobEnables)
    if (edge.kind === 'good' && edge.jobType === jobType) methods.add(edge.targetId);
  return methods.size > 1;
}

/** School course policy: a method teaches its producer trade as well. Preserve a matching trade; otherwise the lowest
 * declared civilian producer wins if content shares a method across trades. */
export function schoolMethodJob(
  content: ContentSet,
  tribeId: number,
  good: number,
  current: number | null,
): number | undefined {
  const tribe = contentIndex(content).tribes.get(tribeId);
  let chosen: number | undefined;
  const enables = tribe?.jobEnables ?? [];
  for (let i = 0; i < enables.length; i++) {
    const edge = enables[i];
    if (edge === undefined) continue;
    if (edge.kind !== 'good' || edge.targetId !== good || isFighterJob(content, edge.jobType)) continue;
    if (edge.jobType === current) return current;
    if (chosen === undefined || edge.jobType < chosen) chosen = edge.jobType;
  }
  return chosen;
}

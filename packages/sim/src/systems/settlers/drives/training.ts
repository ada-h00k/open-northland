import { MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  AssistantRecruit,
  assistantPractisesTrades,
  type CarriedLoad,
  consumeAssistantCounter,
  GraduateWait,
  hasMissionBehaviour,
  isOpenedLoad,
  JobAssignment,
  MoveGoal,
  noteSettlerProgress,
  OrderQueue,
  ownerOf,
  recordSettlerTrained,
  recordSoldierEnlisted,
  Settler,
  type SettlerIdentity,
  SettlerProgress,
  sameSide,
  type TrainingLesson,
  TrainingOrder,
  UnderConstruction,
} from '../../../components/index.js';
import type { DeepReadonly, Entity, World } from '../../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import { postGraduate } from '../../assistant/graduates.js';
import { practiceWorthwhile } from '../../assistant/practice.js';
import type { SystemContext } from '../../context.js';
import { heldGatherGood, holdToGatherGood, jobGathersGood } from '../../economy/gather-goods.js';
import { assistantZone, outsideZone } from '../../forbidden-zone/index.js';
import {
  isSchoolOrFoundation,
  mayPractiseAt,
  practiceCourseTicks,
  schoolMethodJob,
} from '../../orders/education.js';
import { keepingOrderQueue } from '../../orders/guards.js';
import { takeRallyPost } from '../../orders/rally-point.js';
import { assistantMaySend } from '../../orders/training.js';
import { takeSeat } from '../../orders/training-seats.js';
import { reidleAsJob } from '../../orders/work/index.js';
import { courseReach } from '../../progression/course-reach.js';
import { bankPractice } from '../../progression/practice.js';
import { goodEnabled, jobEnabled } from '../../progression/unlocks.js';
import { atomicDuration } from '../../readviews/animations.js';
import {
  isBarracksOrFoundation,
  isFighter,
  jobChangesProduction,
  soldierProfession,
} from '../../readviews/index.js';
import type { NavigationLimit } from '../../signposts/index.js';
import { entityNode } from '../../spatial/nodes.js';
import { atOrWalk, EXERCISE_ATOMIC_ID, startAtomic } from '../atomics/start.js';
import { enterBuilding } from '../enter-building.js';
import { stepIn, stepOut } from '../indoors.js';
import type { PlannerContext } from '../planner/context.js';
import type { IdleStands } from '../planner/idle-replan.js';
import { armRecruitInPlace } from '../planner/recruit-arming.js';
import type { PlannerSpacing } from '../planner/spacing.js';
import { interactionCell } from '../targets/index.js';
import { isUnreachableGoal, unreachableGoals } from '../unreachable-goals.js';
import { BARRACKS_TERM_TICKS } from './barracks-term.js';
import { planDelivery } from './economy/delivery.js';
import { deliveryTargetFor } from './economy/delivery-targets.js';
import { fetchNeededMaterial } from './economy/site-supply.js';
import { loiterCell } from './spacing.js';

/** A lesson that teaches a trade or a good, as opposed to practice. */
type TradeLesson = DeepReadonly<Exclude<TrainingLesson, { kind: 'practice' }>>;

/**
 * How long a recruit stays inside the barracks before it comes back out a soldier: one barracks term,
 * drawn down per completed repetition, so the last one always overruns. Every recruit serves this one
 * standard drill; a weapon-class recruit takes what gear it can from the barracks' stock on the way out,
 * the rest in a later arming errand.
 */
export const BARRACKS_DRILL_TICKS = BARRACKS_TERM_TICKS;

/**
 * The barracks-drill rung: drive a settler's live `TrainingOrder` one step forward. It walks to the
 * barracks door, steps inside and runs the exercise atomic one repetition at a time until the drill time is
 * served, then steps back out enlisted. A house still under construction is supplied with its missing
 * material, else waited for beside its door, re-checked on the idle beat. The order is abandoned when the
 * house is gone or its door is no longer open to the settler, rather than looping on a dead errand.
 */
export function planTraining(
  plan: PlannerContext,
  settler: SettlerIdentity,
  spacing: PlannerSpacing,
  idle: IdleStands,
  load: { goodType: number; amount: number } | undefined,
): boolean {
  const { world, ctx, terrain, entity: e, here, limit } = plan;
  const order = world.tryGet(e, TrainingOrder);
  if (order === undefined) return false;
  if (!errandStands(world, ctx, e, settler, order)) return abandonDrill(world, e);
  // Time served is served: the enlistment or lesson settles before the house is looked at again, so a
  // barracks or school razed between the last repetition and this planning cannot swallow it. It takes
  // the settler for the tick because the trade changes, and the rungs below were entered with the old one.
  if (order.drillTicksLeft <= 0) {
    abandonDrill(world, e);
    if (order.lesson === undefined) settleEnlistment(plan, order.house);
    else if (order.lesson.kind === 'practice') bankPractice(world, e, order.lesson.typeId);
    else {
      settleLesson(plan, order.house, order.lesson);
      stayToPractise(world, ctx, e, order);
    }
    return true;
  }
  const teaches = order.lesson === undefined ? isBarracksOrFoundation : isSchoolOrFoundation;
  if (!teaches(world, ctx, order.house) || !sameSide(world, e, order.house)) return abandonDrill(world, e);
  const door = interactionCell(world, ctx, terrain, order.house, here);
  if (!drillDoorOpen(world, ctx, e, door, limit)) return abandonDrill(world, e);
  const foundation = world.has(order.house, UnderConstruction);
  if (foundation && supplyFoundation(plan, spacing, order.house, load)) return true;
  if (!takeSeat(world, ctx, e) || foundation)
    return waitInYard(world, ctx, terrain, e, here, door, spacing, idle) || abandonDrill(world, e);
  enterBuilding(world, e, order.house, here, door, () =>
    startAtomic(
      world,
      e,
      EXERCISE_ATOMIC_ID,
      { kind: 'exercise' },
      atomicDuration(ctx.content, settler, EXERCISE_ATOMIC_ID),
      order.house,
    ),
  );
  return true;
}

/** Whether `e` may go on with `order`, its house aside. */
function errandStands(
  world: World,
  ctx: SystemContext,
  e: Entity,
  settler: SettlerIdentity,
  order: { readonly drillTicksLeft: number; readonly lesson?: DeepReadonly<TrainingLesson> },
): boolean {
  // A script that fixes the trade mid-term ends the errand: the term could only end in a refused change.
  if (hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.JOB_LOCKED)) return false;
  const lesson = order.lesson;
  if (lesson === undefined) return true;
  if (lesson.kind === 'practice') return settler.jobType === lesson.typeId;
  // A course the seat may no longer teach, or a new owner has yet to discover, is refused even when served.
  const owner = ownerOf(world, e);
  if (lesson.kind === 'job') return jobEnabled(world, ctx, owner, settler.tribe, lesson.typeId);
  if (!goodEnabled(world, ctx, owner, settler.tribe, lesson.typeId)) return false;
  const job = schoolMethodJob(ctx.content, settler.tribe, lesson.typeId, settler.jobType);
  return job !== undefined && jobEnabled(world, ctx, owner, settler.tribe, job);
}

/** Bring the recruit that served its term at `barracks` back out a soldier, armed from the stock as far
 *  as it goes, and post him. */
function settleEnlistment(plan: PlannerContext, barracks: Entity): void {
  const { world, ctx, entity: e } = plan;
  const jobType = keepingOrderQueue(world, e, () => {
    const enlisted = enlist(world, ctx, e);
    // Arming first: a recruit the barracks dresses in full has no booking left and walks at once.
    armRecruitInPlace(plan, e, barracks);
    if (enlisted !== null) sendToRallyPoint(world, ctx, e, barracks);
    return enlisted;
  });
  if (jobType === null) return;
  recordSettlerTrained(world, ownerOf(world, e), jobType);
  recordSoldierEnlisted(world, ownerOf(world, e));
  ctx.events.emit({
    kind: 'settlerTrained',
    entity: e,
    course: 'barracks',
    target: 'job',
    typeId: jobType,
  });
}

/** Bank what the finished school `lesson` teaches and put the graduate into its trade. Of the {@link courseReach}
 *  beside the lesson itself he learns only what his owner has discovered, as a school discovers nothing (owner's rule). */
function settleLesson(plan: PlannerContext, school: Entity, lesson: TradeLesson): void {
  const { world, ctx, terrain, entity: e, here, limit } = plan;
  const s = world.get(e, Settler);
  const progress = world.mut(e, SettlerProgress);
  progress.learned ??= { job: [], good: [] };
  const good = lesson.kind === 'good' ? lesson.typeId : undefined;
  const job = good === undefined ? lesson.typeId : schoolMethodJob(ctx.content, s.tribe, good, s.jobType);
  const reach = courseReach(ctx.content, s.tribe, job, good);
  const owner = ownerOf(world, e);
  learn(progress.learned.job, reach.job, (id) => id === job || jobEnabled(world, ctx, owner, s.tribe, id));
  learn(
    progress.learned.good,
    reach.good,
    (id) => id === good || goodEnabled(world, ctx, owner, s.tribe, id),
  );
  noteSettlerProgress(world, e);
  if (job !== undefined) {
    if (s.jobType !== job) {
      world.remove(e, JobAssignment);
      keepingOrderQueue(world, e, () => reidleAsJob(world, ctx, e, job));
    }
    // A graduate without a workplace takes a free one if the assistant posts graduates, else waits by
    // the school.
    const goods = good === undefined ? [] : [good];
    const posts = outsideZone(limit, assistantZone(world, ctx.content, terrain, e), here);
    if (!world.has(e, JobAssignment) && !postGraduate(world, ctx, terrain, e, here, posts, job, goods))
      world.add(e, GraduateWait, { school });
    // A gatherer taught a good (a collector's iron or gold) leaves school gathering only that good,
    // unless the player already held it to one.
    if (
      lesson.kind === 'good' &&
      jobChangesProduction(ctx.content, job) &&
      jobGathersGood(ctx, job, lesson.typeId) &&
      heldGatherGood(world, ctx, e) === undefined
    ) {
      holdToGatherGood(world, ctx, e, job, lesson.typeId);
    }
    recordSettlerTrained(world, ownerOf(world, e), job);
  }
  ctx.events.emit({
    kind: 'settlerTrained',
    entity: e,
    course: 'school',
    target: lesson.kind,
    typeId: lesson.typeId,
  });
}

/** Keep a graduate whose owner's assistant sends people to practise in his seat for the practice course of the
 *  trade he just learned, unless orders wait for him. The workplace he was posted to waits for him, or his place by the school does. */
function stayToPractise(
  world: World,
  ctx: SystemContext,
  e: Entity,
  { house, enrolled, seated }: DeepReadonly<{ house: Entity; enrolled: number; seated: boolean }>,
): void {
  const owner = ownerOf(world, e);
  const { jobType } = world.get(e, Settler);
  if (owner === undefined || jobType === null || !assistantPractisesTrades(world, owner)) return;
  if (world.has(e, OrderQueue)) return;
  if (!practiceWorthwhile(world, ctx, e, jobType) || !mayPractiseAt(world, ctx, e, house)) return;
  if (!assistantMaySend(world, ctx, e, house)) return;
  world.add(e, TrainingOrder, {
    house,
    drillTicksLeft: practiceCourseTicks(world),
    lesson: { kind: 'practice', typeId: jobType },
    enrolled,
    seated,
  });
  stepIn(world, e, house);
}

/** Add the `ids` that are `open` to the ascending list `known`, each once. */
function learn(known: number[], ids: ReadonlySet<number>, open: (id: number) => boolean): void {
  for (const id of ids) if (!known.includes(id) && open(id)) known.push(id);
  known.sort((a, b) => a - b);
}

/**
 * Help raise the school or barracks the settler is enrolled at while it is a foundation: fetch a load of
 * its missing material and carry it to the site, as a worker posted to a house still going up does. A
 * load the site has no use for is held through the wait. Owner ruling, not observed in the original.
 */
function supplyFoundation(
  plan: PlannerContext,
  spacing: PlannerSpacing,
  house: Entity,
  load: DeepReadonly<CarriedLoad> | undefined,
): boolean {
  if (load === undefined || load.amount <= 0) return fetchNeededMaterial(plan, spacing, house);
  if (deliveryTargetFor(plan, load.goodType, isOpenedLoad(load)) !== house) return false;
  planDelivery(plan, spacing, load);
  return true;
}

/**
 * Wait beside the house's door for it to stand or for a free seat, re-checked on the idle beat; false, with
 * nothing started, when the house is unreachable. The walk goes to a yard cell, not the door, so a failed
 * walk to any yard cell is what tells an unreachable house: the caller then drops the errand as it would
 * at a standing house's door.
 */
export function waitInYard(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  e: Entity,
  here: NodeId,
  door: NodeId,
  spacing: PlannerSpacing,
  idle: IdleStands,
): boolean {
  const failed = unreachableGoals(world, ctx, e);
  if (failed !== null) {
    const yard = spacing.yard(door);
    if (failed.some((goal) => yard.has(goal.cell))) return false;
  }
  idle.stand(e, false);
  atOrWalk(world, e, here, loiterCell(world, terrain, e, here, door, spacing), () => {});
  return true;
}

/**
 * Whether `e` may walk to a drill at `door` right now: its signpost area must admit the node and its
 * failed-goal memo must not already name it. The order handlers refuse on a false, so a walled-off barracks
 * cannot be re-ordered and re-abandoned every beat.
 */
export function drillDoorOpen(
  world: World,
  ctx: SystemContext,
  e: Entity,
  door: NodeId,
  limit: NavigationLimit | null,
): boolean {
  if (limit !== null && !limit.allowsNode(door)) return false;
  return !isUnreachableGoal(unreachableGoals(world, ctx, e), door);
}

/**
 * One finished drill repetition charged against the errand's remaining time; no experience accrues. Called from
 * the atomic executor, so a repetition cut short costs the recruit no time, and the charge floors at one tick
 * so a zero-length clip cannot stall the drill forever.
 */
export function serveDrillRepetition(world: World, e: Entity, ticks: number): void {
  if (!world.has(e, TrainingOrder)) return;
  world.mut(e, TrainingOrder).drillTicksLeft -= Math.max(1, ticks);
}

/** Drop the errand and the inside-the-house marker, releasing the settler to the economy (`false`). */
function abandonDrill(world: World, e: Entity): boolean {
  world.remove(e, TrainingOrder);
  stepOut(world, e);
  return false;
}

/**
 * Post a fresh soldier at its barracks' rally point: his own place there becomes his guard anchor and he
 * walks to it from the door, armed or not (owner's ruling). A barracks with no rally point leaves him
 * anchored at his feet. So does a booking: an assistant recruit keeps the door until the arming pass posts
 * him, with the weapon in hand or on the outing that fetches it (`recruit-arming.ts`).
 */
function sendToRallyPoint(world: World, ctx: SystemContext, e: Entity, barracks: Entity): void {
  if (ctx.terrain === undefined || world.has(e, AssistantRecruit)) return;
  const post = takeRallyPost(world, ctx, ctx.terrain, barracks, e);
  if (post !== undefined && post !== entityNode(world, ctx.terrain, e))
    world.add(e, MoveGoal, { cell: post });
}

/**
 * Enlist a settler that has served its drill: it takes the base soldier class unconditionally, since the
 * served term is the qualification. A settler that already holds a fighter trade keeps it, and a tribe
 * whose data names no soldier class gets its settler back out unchanged.
 *
 * Like a finished school lesson, a trade change made from inside the planner sweep: `reidleAsJob` destroys
 * the settler's work flag and may drop a ground pile, so a list `beginPlannerPass` holds must not index
 * either.
 */
function enlist(world: World, ctx: SystemContext, e: Entity): number | null {
  if (isFighter(world, ctx.content, e)) return null;
  const jobType = soldierProfession(ctx.content);
  if (jobType === null) return null;
  world.remove(e, JobAssignment); // its old post is not a soldier's, and nothing re-posts on its own
  reidleAsJob(world, ctx, e, jobType);
  // A counter-funded recruit pays its counter here if the base class was the whole ask; a weapon-class
  // booking is paid by the arming step instead, so it stays marked.
  if (world.tryGet(e, AssistantRecruit)?.intent === 'trainSoldiers') {
    consumeAssistantCounter(world, ownerOf(world, e), 'trainSoldiers');
    world.remove(e, AssistantRecruit);
  }
  return jobType;
}

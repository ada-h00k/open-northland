import { hexDistanceBetween, PRAYER_SITE } from '@open-northland/data';
import { Building, JobAssignment, ownerOf, Position } from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { ringSearch } from '../../../../nav/ring-search.js';
import type { NodeId } from '../../../../nav/terrain/index.js';
import type { SystemContext } from '../../../context.js';
import {
  BLESSING_STAND_REACH,
  type BlessingGroup,
  burnsForGrace,
  gathersGraceFirst,
  graceSupplyWanted,
  holdsBlessingOil,
  nextBlessingGroup,
  RITE_BURN_TICKS,
  takeBlessingOil,
  templeFuelShortfall,
  templeHasOil,
  wantsOilFor,
} from '../../../lifecycle/temple/index.js';
import { structureSameRegion, structureStandable } from '../../../movement/structure-route.js';
import { faceToward } from '../../../movement/turning.js';
import { atomicDuration } from '../../../readviews/animations.js';
import { isFinishedPrayerSite, isPriestJob, templeFuelSlotOf } from '../../../readviews/index.js';
import { landReachAt } from '../../../signposts/index.js';
import { walkFetchInput } from '../../atomics/lift.js';
import { atOrWalk, BLESS_ATOMIC_ID, startAtomic } from '../../atomics/start.js';
import { enterBuilding } from '../../enter-building.js';
import { isInside, stepOut } from '../../indoors.js';
import { type PlannerContext, planRank } from '../../planner/context.js';
import type { IdleStands } from '../../planner/idle-replan.js';
import type { PlannerSpacing } from '../../planner/spacing.js';
import { interactionCell, nearestStoreHolding } from '../../targets/index.js';
import { unreachableGoalVeto } from '../../unreachable-goals.js';

/** One unit per trip, as every craftsman's fetch carries. */
const OIL_RUN_UNITS = 1;
/** Nodes searched for a free stand: every node within {@link BLESSING_STAND_REACH}, and no wider. */
const BLESSING_STANDS = 25;

/** The finished temple this settler is posted at, or null. */
export function ownTemple(plan: PlannerContext): Entity | null {
  const { world, ctx, entity } = plan;
  const post = world.tryGet(entity, JobAssignment)?.workplace;
  if (post === undefined || !world.isAlive(post)) return null;
  return isFinishedPrayerSite(world, ctx, post, PRAYER_SITE.temple) ? post : null;
}

/**
 * The priest's work (owner ruling, not the original's): take oil inside the temple, walk to the soldiers round it
 * and kneel among them a group at a time until they are whole or the oil is spent; with nobody to bless, or no
 * oil, bring the temple a unit of oil its store still takes, burn what his nation's rites ask for grace, or
 * fetch a unit of that; else wait inside. Where his owner puts grace first, he burns or fetches for it before
 * he sets out to bless.
 * Returns false for a settler that is no priest of a finished temple.
 */
export function planPriest(plan: PlannerContext, spacing: PlannerSpacing, idle?: IdleStands): boolean {
  const { world, ctx, terrain, entity: e, here } = plan;
  if (!isPriestJob(ctx.content, plan.jobType)) return false;
  const temple = ownTemple(plan);
  if (temple === null) return false;
  const door = interactionCell(world, ctx, terrain, temple, here);

  const land = landReachAt(terrain, here);
  const avoid = unreachableGoalVeto(world, ctx, e);
  const joined = groundJoinedTo(plan, door);
  const reaches = (cell: NodeId): boolean => land.allowsNode(cell) && avoid?.(cell) !== true && joined(cell);
  const inside = isInside(world, e, temple);
  const graceFirst = gathersGraceFirst(world, temple);
  if (graceFirst && inside && burnOrFetch(plan, temple, door)) return true;
  if (holdsBlessingOil(world, e) || templeHasOil(world, temple)) {
    const { x: hx, y: hy } = terrain.coordsOf(here);
    const group = nextBlessingGroup(world, ctx, terrain, e, temple, { hx, hy }, reaches);
    // Out among the men he finishes with them first, or he would pace between them and the temple.
    const amongThem = group?.inReach === true && holdsBlessingOil(world, e);
    if (graceFirst && !amongThem && burnOrFetch(plan, temple, door)) return true;
    if (group !== null) {
      const goToBless = (): void => {
        stepOut(world, e);
        const stand = blessingStand(plan, spacing, group, reaches);
        spacing.claim(stand);
        atOrWalk(world, e, here, stand, () => startBlessing(plan, temple, group.middle));
      };
      if (templeHasOil(world, temple) && wantsOilFor(world, e, group, inside)) {
        // He sets out as he takes it, so the priests planned after him this tick see the group is his.
        enterBuilding(world, e, temple, here, door, () => {
          takeBlessingOil(world, e, temple, group.lacks);
          goToBless();
        });
      } else goToBless();
      return true;
    }
  }
  if (fetchOil(plan, temple) || burnOrFetch(plan, temple, door)) return true;
  enterBuilding(world, e, temple, here, door, () => idle?.stand(e, false));
  return true;
}

/**
 * Whether no wall or shut gate parts a node from the priest, or from his temple's `door` while he is inside. The
 * failed-goal memo cannot tell that of a man: every free node round him is a goal of its own, so the priest would
 * try them in turn for good. A node inside a structure passes, since no region holds it.
 */
function groundJoinedTo(plan: PlannerContext, door: NodeId): (cell: NodeId) => boolean {
  const { world, ctx, terrain, here } = plan;
  const from = structureStandable(world, ctx, terrain, here) ? here : door;
  if (!structureStandable(world, ctx, terrain, from)) return () => true;
  return (cell) =>
    !structureStandable(world, ctx, terrain, cell) || structureSameRegion(world, ctx, terrain, from, cell);
}

/**
 * Where the priest stands to bless `group`: his own spot when it is near enough and he shares it with nobody,
 * else the nearest free node round the man in its middle, so he is seen among the soldiers rather than on top
 * of one. A crowd with no such node is blessed from the spot he has, or from the middle.
 */
function blessingStand(
  plan: PlannerContext,
  spacing: PlannerSpacing,
  group: BlessingGroup,
  reaches: (cell: NodeId) => boolean,
): NodeId {
  const { terrain, entity: e, here } = plan;
  if (group.inReach && !spacing.standTaken(here, e)) return here;
  const middle = terrain.nodeAt(group.at.hx, group.at.hy);
  const blocked = spacing.blockedCells();
  const free = ringSearch(terrain, middle, BLESSING_STANDS, {
    traverse: (n) => !blocked.has(n),
    accept: (n) =>
      hexDistanceBetween(group.at.hx, group.at.hy, terrain.xOf(n), terrain.yOf(n)) <= BLESSING_STAND_REACH &&
      !spacing.standTaken(n, e) &&
      reaches(n),
  });
  return free ?? (group.inReach ? here : middle);
}

function startBlessing(plan: PlannerContext, temple: Entity, toward: Entity): void {
  const { world, ctx, entity: e, identity } = plan;
  const from = world.get(e, Position);
  const to = world.get(toward, Position);
  if (from.x !== to.x || from.y !== to.y) faceToward(world, e, from, to);
  const duration = atomicDuration(ctx.content, identity, BLESS_ATOMIC_ID);
  startAtomic(world, e, BLESS_ATOMIC_ID, { kind: 'bless', temple }, duration, null);
}

/** Burn a unit in `temple` for grace, or fetch one it lacks. True when the priest has either to do. */
function burnOrFetch(plan: PlannerContext, temple: Entity, door: NodeId): boolean {
  const { world, ctx, entity: e, here, supply } = plan;
  if (burnsForGrace(world, ctx, temple)) {
    enterBuilding(world, e, temple, here, door, () =>
      startAtomic(world, e, BLESS_ATOMIC_ID, { kind: 'burnForGrace', temple }, RITE_BURN_TICKS, temple),
    );
    return true;
  }
  const wanted = graceSupplyWanted(world, ctx, supply, temple);
  return wanted !== null && fetchForTemple(plan, temple, wanted.goodType);
}

/** Whether `priest` has the next unit to burn in the temple he is inside, so a re-plan between two leaves him
 *  in. */
export function burningGoesOnInside(world: World, ctx: SystemContext, priest: Entity): boolean {
  const temple = world.tryGet(priest, JobAssignment)?.workplace;
  if (temple === undefined || !isInside(world, priest, temple)) return false;
  return burnsForGrace(world, ctx, temple);
}

/** Send the priest for a unit of oil his temple's store still takes. True when it sent him. */
function fetchOil(plan: PlannerContext, temple: Entity): boolean {
  const { world, ctx, supply } = plan;
  if (templeFuelShortfall(world, ctx, supply, temple) <= 0) return false;
  const goodType = templeOilOf(plan, temple);
  return goodType !== undefined && fetchForTemple(plan, temple, goodType);
}

/** Send the priest for a unit of `goodType` out of the nearest store that holds one. */
function fetchForTemple(plan: PlannerContext, temple: Entity, goodType: number): boolean {
  const { world, ctx, terrain, entity: e, here, supply, targets } = plan;
  const gate = landReachAt(terrain, here);
  const avoid = unreachableGoalVeto(world, ctx, e);
  const owner = ownerOf(world, temple);
  const store = nearestStoreHolding(
    targets.bands,
    world,
    here,
    planRank(plan),
    goodType,
    owner,
    supply,
    gate,
    avoid,
  );
  if (store === null || store === temple) return false;
  supply.stampSupplyRun(e, { site: temple, goodType, amount: OIL_RUN_UNITS });
  stepOut(world, e);
  walkFetchInput(plan, store, goodType, false, OIL_RUN_UNITS);
  return true;
}

/** The good `temple`'s store holds for its priests, or undefined for one that stores none. */
export function templeOilOf(plan: PlannerContext, temple: Entity): number | undefined {
  const type = plan.world.tryGet(temple, Building)?.buildingType;
  return type === undefined ? undefined : templeFuelSlotOf(plan.ctx.content, type)?.goodType;
}

import {
  JobAssignment,
  ownerOf,
  recordBuildingSkill,
  recordExperience,
  Settler,
  workGoodKey,
} from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { experienceCurvePctOf } from '../readviews/tribes/nation-traits.js';

const PERCENT = 100;

/** The experience track a work trains, as the counts key it. */
interface WorkTrack {
  readonly typeId: number;
  readonly jobType: number;
}

/** Count the skill one work of `settler` taught on `track`, `worked` by the work and `raised` by a carried
 *  raise, for his player and for the building he is posted at. */
export function recordSkillEarned(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  track: WorkTrack,
  worked: number,
  raised: number,
): void {
  const earned = worked + raised;
  if (earned <= 0) return;
  const curve = curveShare(ctx, world.get(settler, Settler).tribe, track.jobType, earned);
  recordExperience(world, ownerOf(world, settler), track.typeId, {
    skillWorked: worked,
    skillRaised: raised,
    skillCurve: curve,
  });
  const workplace = world.tryGet(settler, JobAssignment)?.workplace;
  if (workplace !== undefined && world.isAlive(workplace)) {
    recordBuildingSkill(world, workplace, ctx.tick, track.typeId, earned + curve);
  }
}

/** What the nation's curve makes the work of `jobType` count on top of `xp` of skill. */
function curveShare(ctx: SystemContext, tribe: number, jobType: number, xp: number): number {
  return Math.trunc((xp * (experienceCurvePctOf(ctx.content, tribe, jobType) - PERCENT)) / PERCENT);
}

/** A worker's bonus on one unit of his work, in tenths of a unit by what gave it. */
export interface WorkBonus {
  readonly skill: number;
  readonly curve: number;
  readonly practice: number;
  readonly tool: number;
  /** The nation's flat tenths for the good, whatever the worker's skill. */
  readonly nation: number;
}

/** Count the `baseTenths` of `goodType` a work on `track` made and the `bonus` it earned `bonuses` times. */
export function recordWorkUnits(
  world: World,
  worker: Entity,
  track: WorkTrack,
  goodType: number,
  baseTenths: number,
  bonuses: number,
  bonus: WorkBonus,
): void {
  recordExperience(world, ownerOf(world, worker), workGoodKey(track.typeId, goodType), {
    unitsBase: baseTenths,
    unitsSkill: bonuses * bonus.skill,
    unitsCurve: bonuses * bonus.curve,
    unitsPractice: bonuses * bonus.practice,
    unitsTool: bonuses * bonus.tool,
    unitsNation: bonuses * bonus.nation,
  });
}

/** Count stroke-counted work of `worker` on `track`: `worth` at a novice's pace, done for `spent`. */
export function recordWorkPace(
  world: World,
  worker: Entity,
  track: WorkTrack,
  worth: number,
  spent: number,
): void {
  recordExperience(world, ownerOf(world, worker), track.typeId, { paceWorth: worth, paceSpent: spent });
}

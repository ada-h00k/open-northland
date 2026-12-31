import {
  JobAssignment,
  ownerOf,
  recordBuildingSkill,
  recordExperience,
  workGoodKey,
} from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';

/** The experience track a work trains, as the counts key it. */
interface WorkTrack {
  readonly typeId: number;
}

/** The skill one work taught, by what gave it: the work, the school's practice course, a carried raise. */
export interface SkillEarned {
  readonly worked: number;
  readonly practised: number;
  readonly raised: number;
}

/** Count the skill one work of `settler` taught on `track`, for his player and for the building he is posted at. */
export function recordSkillEarned(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  track: WorkTrack,
  { worked, practised, raised }: SkillEarned,
): void {
  const earned = worked + practised + raised;
  if (earned <= 0) return;
  recordExperience(world, ownerOf(world, settler), track.typeId, {
    skillWorked: worked,
    skillPractised: practised,
    skillRaised: raised,
  });
  const workplace = world.tryGet(settler, JobAssignment)?.workplace;
  if (workplace !== undefined && world.isAlive(workplace)) {
    recordBuildingSkill(world, workplace, ctx.tick, track.typeId, earned);
  }
}

/** A worker's bonus on one unit of his work, in tenths of a unit by what gave it. */
export interface WorkBonus {
  readonly skill: number;
  /** What his nation reads for the job above the common percent. */
  readonly nationSkill: number;
  readonly tool: number;
  /** What a golden age gives every workshop of its player. */
  readonly goldenAge: number;
  /** What a computer seat's level gives every work of its people. */
  readonly level: number;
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
    unitsNationSkill: bonuses * bonus.nationSkill,
    unitsTool: bonuses * bonus.tool,
    unitsGoldenAge: bonuses * bonus.goldenAge,
    unitsLevel: bonuses * bonus.level,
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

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
  recordExperience(world, ownerOf(world, settler), track.typeId, {
    skillWorked: worked,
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
  readonly practice: number;
  readonly tool: number;
  /** The nation's flat tenths for the good, whatever the worker's skill. */
  readonly nation: number;
  /** The flat tenths of the house he works in. */
  readonly house: number;
  /** What a golden age gives every workshop of its player. */
  readonly goldenAge: number;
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
    unitsPractice: bonuses * bonus.practice,
    unitsTool: bonuses * bonus.tool,
    unitsNation: bonuses * bonus.nation,
    unitsHouse: bonuses * bonus.house,
    unitsGoldenAge: bonuses * bonus.goldenAge,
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

import { Equipment, Health, Stance, seatPeaceEndTick } from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import { ONE } from '../../../../core/fixed.js';
import { TICKS_PER_SECOND } from '../../../../core/loop.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, nodeManhattan } from '../../../../nav/halfcell.js';
import { DEFAULT_NODE_ROUGHNESS } from '../../../../nav/terrain/index.js';
import { isRangedFighter } from '../../../ai-shared/military/census.js';
import { stanceOrder } from '../../../ai-shared/military/stance.js';
import type { SystemContext } from '../../../context.js';
import { walkStepModifiersOf, walkStepTicks } from '../../../movement/walk-cost.js';
import { MILITARY_MODE } from '../../../readviews/index.js';
import { computerProfileOf } from '../../difficulty.js';
import { unitPoints } from '../points.js';
import { bandCentre, walkTo } from './band.js';
import type { OperationEnv } from './lifecycle.js';
import { nodeOfEntity } from './raid-target.js';

// Who goes raiding, how he stands, and who is sent home from it. Every figure is authored.

/** The stance a raid's men hold while out: they walk to no fight of their own, so a building, a soldier or
 *  a militiaman on the way never pulls the band into the base, yet they strike back at what stands in reach
 *  and their strike orders still run. Authored: a band in the attacking stance spends most of its blows on
 *  buildings and soldiers while the town arms against it. */
export const RAID_STANCE = MILITARY_MODE.IGNORE;
/** The stance a raid's men take back once home: the one the seat's other bands and the muster hold. */
export const RAID_HOME_STANCE = MILITARY_MODE.ATTACK;

/** The band a raid takes, and the fewest it sets out with. */
export const RAID_BAND_MEN = 4;
export const RAID_MIN_MEN = 3;
/** Every how many of the seat's decisions it looks for a raid to open: a raid is never urgent, and the
 *  target scan reads the enemies' people. */
export const RAID_LOOK_EVERY_DECISIONS = 3;
/** The kills a raid goes home on (owner ruling: a raid teases, kills a man or two and runs). */
export const RAID_KILLS_ENOUGH = 3;
/** How near a gathering place the whole band stands before it goes on. */
export const RAID_GATHER_RADIUS_NODES = 10;
/** The most a raid waits for its band to gather. */
export const RAID_FORM_TIMEOUT_TICKS = 30 * TICKS_PER_SECOND;

/** The most bowmen in a band: they strike from afar and cover the way out, but against a civilian a bow
 *  deals a fifth of what a blade does, and a band of bows alone lets him run home. */
const RAID_SHOOTERS = 2;
/** The step ticks a good to throw is worth in a raider: of two as quick, the one who strikes first. */
const THROWN_WORTH_TICKS = 1;
/** Below this share of his hitpoints, in percent, a man is not taken along. */
const RAIDER_FIT_PCT = 70;
/** Below this share of his hitpoints, in percent, a man out on a raid is sent home. */
const RAIDER_HURT_PCT = 40;
const PERCENT = 100;

/** The `size` best raiders of `men`: the quickest on their feet, so heavy armour and arms last, at most
 *  {@link RAID_SHOOTERS} of them bowmen while there are others, then the nearest `near`, then by id.
 *  Ascending id. */
export function chooseRaiders(
  world: World,
  ctx: SystemContext,
  men: readonly Entity[],
  size: number,
  near: HalfCellNode,
): Entity[] {
  const ranked = men
    .map((e) => ({
      e,
      slowness: raiderSlowness(world, ctx, e),
      distance: nodeManhattan(nodeOfEntity(world, e) ?? near, near),
    }))
    .sort((a, b) => a.slowness - b.slowness || a.distance - b.distance || a.e - b.e)
    .map(({ e }) => e);
  const shooters = ranked.filter((e) => isRangedFighter(world, ctx, e));
  const strikers = ranked.filter((e) => !shooters.includes(e));
  const bows = Math.max(Math.min(shooters.length, RAID_SHOOTERS, size), size - strikers.length);
  return [...shooters.slice(0, bows), ...strikers.slice(0, size - bows)].sort((a, b) => a - b);
}

/** Whether `e` is whole enough to be taken on a raid. */
export function fitToRaid(world: World, e: Entity): boolean {
  return healthPct(world, e) >= RAIDER_FIT_PCT;
}

/** Whether `e`, out on a raid, is hurt too badly to stay out. */
export function hurtOnRaid(world: World, e: Entity): boolean {
  return healthPct(world, e) < RAIDER_HURT_PCT;
}

function healthPct(world: World, e: Entity): number {
  const health = world.tryGet(e, Health);
  return health === undefined || health.max <= 0 ? 0 : Math.floor((health.hitpoints * PERCENT) / health.max);
}

/** His step over plain ground in ticks, less what a good to throw is worth. */
function raiderSlowness(world: World, ctx: SystemContext, e: Entity): number {
  const step = walkStepTicks(DEFAULT_NODE_ROUGHNESS, walkStepModifiersOf(world, e, ctx.content));
  return step - (carriesThrown(world, ctx, e) ? THROWN_WORTH_TICKS : 0);
}

function carriesThrown(world: World, ctx: SystemContext, e: Entity): boolean {
  const goods = contentIndex(ctx.content).goods;
  return (world.tryGet(e, Equipment)?.misc ?? []).some(
    (slot) =>
      slot !== null && slot.degreeOfUse < ONE && goods.get(slot.goodType)?.equip?.thrown !== undefined,
  );
}

/** Where the band's middle man stands: ground he can walk from, which the mean of the band may not be. */
export function leadNode(world: World, members: readonly Entity[]): HalfCellNode | null {
  const centre = bandCentre(world, members);
  if (centre === null) return null;
  let lead: HalfCellNode | null = null;
  let nearest = Number.POSITIVE_INFINITY;
  for (const e of members) {
    const at = nodeOfEntity(world, e);
    if (at === null) continue;
    const distance = nodeManhattan(at, centre);
    if (distance >= nearest) continue;
    lead = at;
    nearest = distance;
  }
  return lead;
}

export function bandPoints({ world, ctx }: OperationEnv, members: readonly Entity[]): number {
  let points = 0;
  for (const e of members) points += unitPoints(world, ctx, e);
  return points;
}

/** The band's men who are neither within `radius` of `at` nor already walking there walk on, a plain walk that
 *  stops for no fight; all of them when `everyone`. */
export function walkBand(
  { world }: OperationEnv,
  members: readonly Entity[],
  at: HalfCellNode,
  everyone: boolean,
  radius = RAID_GATHER_RADIUS_NODES,
): PlayerCommand[] {
  return walkTo(world, members, at, 'moveUnit', everyone, radius);
}

/** The stance orders that hand the band's men back to the seat in {@link RAID_HOME_STANCE}: a man the
 *  muster passes over as spoken for would otherwise stay passive at home. */
export function homeStance(world: World, members: readonly Entity[]): PlayerCommand[] {
  return members.flatMap((e) => stanceOrder(world, e, RAID_HOME_STANCE));
}

/** {@link homeStance} for those of `men` still passive: a man a map task takes out of a band would stay so at the
 *  task. */
export function endPassiveStance(world: World, men: readonly Entity[]): PlayerCommand[] {
  return homeStance(
    world,
    men.filter((e) => world.tryGet(e, Stance)?.mode === RAID_STANCE),
  );
}

/** The first tick `seat` may raid: its peace end, or its difficulty's first wave if later. */
export function raidsFromTick(world: World, seat: number): number {
  return Math.max(seatPeaceEndTick(world, seat), computerProfileOf(world, seat).army.firstWaveFromTick);
}

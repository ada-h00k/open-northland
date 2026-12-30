import { hexDistanceBetween } from '@open-northland/data';
import {
  alliedPlayers,
  BlessingOil,
  CurrentAtomic,
  Engagement,
  Garrison,
  Health,
  IdleStand,
  isAboardVehicle,
  JobAssignment,
  MAX_PLAYERS,
  MoveGoal,
  needsEnabled,
  ownerOf,
  Person,
  Position,
  Resting,
  recordGoods,
  SettlerNeeds,
  Stockpile,
  setStockAmount,
  TempleFire,
} from '../../../components/index.js';
import { ONE } from '../../../core/fixed.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import { type HalfCellNode, nodeOfPosition, rowReachLeft, rowReachRight } from '../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import type { ContentContext, SystemContext } from '../../context.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { settlersByNode } from '../../movement/settler-nodes.js';
import { grantPartialWork, tradeExperiencePercent, type WorkShare } from '../../progression/index.js';
import { isFighter, isMonster, isPriestJob, personJobOf } from '../../readviews/index.js';
import { assignedWorkers } from '../../stores/assigned-workers.js';
import { carriesNeeds } from '../needs/drain-class.js';
import { needLevel } from '../needs/levels.js';
import { applyNeedUnits, NEED_SATED_THRESHOLD } from '../needs/scale.js';
import { finishedTemples } from './finished.js';
import { doesPriestTask } from './rites.js';

// The priests' blessing. Our own rule (owner ruling), not the original's: a priest of a player's or a
// computer player's temple takes its oil, walks to the soldiers around and heals a group at a time, a little
// every second he kneels among them. It never heals the starving, whom it would keep alive on oil without food
// (owner ruling). A map-scripted seat keeps the original's aura instead (`aura.ts`).

/** Map points (hex distance) from the temple's anchor its priests look for soldiers: the aura's reach. */
export const BLESSING_SEARCH_RANGE = 50;
/** Map points round a priest new to his trade one blessing reaches, and round one of full experience. Owner's
 *  ruling. */
export const BLESSING_RADIUS = 10;
export const BLESSING_RADIUS_AT_FULL = 13;
/** Ticks from one share of a blessing to the next: a second, as the aura's. */
export const BLESSING_BEAT_TICKS = TICKS_PER_SECOND;
/** Hitpoints each share adds to everyone the priest reaches, past the max: the aura's (owner ruling), and what
 *  a priest of full experience gives. */
export const BLESSING_HITPOINTS = 50;
export const BLESSING_HITPOINTS_AT_FULL = 75;
/** Hitpoints one unit of oil heals: five units, a full temple, raise about 150 healthy soldiers from their max
 *  to the ceiling, with some to spare for the priests and civilians among them (owner ruling). */
export const OIL_HITPOINTS = 80_000;
/** Units of oil a priest takes at once at most, so the first of three leaves some to the others. Authored. */
const OIL_UNITS_CARRIED = 2;
/** Hitpoints of oil under which a priest fetches more rather than walk to another group. Authored. */
const OIL_WORTH_A_WALK = OIL_HITPOINTS / 8;
/** Religion reserve units each share adds, only to a bar at or under the sated level: the aura's. */
export const BLESSING_PIETY_UNITS = 250;

/** What one clip of blessing teaches a priest, and a unit of oil he brings his temple. Our rule. */
const BLESSING_LESSON: WorkShare = { numerator: 1, denominator: 4 };
const OIL_LESSON: WorkShare = { numerator: 1, denominator: 2 };

const PERCENT = 100;

/** `from` at no experience to `atFull` at all of it. */
const bySkill = (percent: number, from: number, atFull: number): number =>
  from + Math.trunc(((atFull - from) * percent) / PERCENT);

/** Map points round a priest of `percent` experience his blessing reaches. */
export const blessingRadiusAt = (percent: number): number =>
  bySkill(percent, BLESSING_RADIUS, BLESSING_RADIUS_AT_FULL);

/** Hitpoints a share of the blessing of a priest of `percent` experience adds. */
export const blessingHitpointsAt = (percent: number): number =>
  bySkill(percent, BLESSING_HITPOINTS, BLESSING_HITPOINTS_AT_FULL);

/** Map points round `priest` his blessing reaches. */
export const blessingRadiusOf = (world: World, ctx: ContentContext, priest: Entity): number =>
  blessingRadiusAt(tradeExperiencePercent(world, ctx, priest));

const blessingHitpointsOf = (world: World, ctx: ContentContext, priest: Entity): number =>
  blessingHitpointsAt(tradeExperiencePercent(world, ctx, priest));

/** Map points from the man in a group's middle a priest may stand to bless it. Authored. */
export const BLESSING_STAND_REACH = 2;
/** Ticks a priest is taken to need for one map point of his walk, which weighs a near small group against a
 *  far large one. Approximation. */
const WALK_TICKS_PER_POINT = 10;

/** The most hitpoints a blessing raises a pool of `max` to: the max plus half again. Original behavior:
 *  the only ceiling on a human's hitpoints, so nothing but damage takes the surplus away. */
export function blessedHitpointCeiling(max: number): number {
  return max + Math.trunc(max / 2);
}

/** Raise `e` by `hitpoints` toward its ceiling and its religion by `piety` units; returns what it healed. */
export function bless(world: World, ctx: SystemContext, e: Entity, hitpoints: number, piety: number): number {
  const health = world.get(e, Health);
  let healed = 0;
  if (health.hitpoints > 0) {
    healed = Math.max(0, Math.min(hitpoints, blessedHitpointCeiling(health.max) - health.hitpoints));
    if (healed > 0) world.mut(e, Health).hitpoints += healed;
  }
  if (needsEnabled(world) && carriesNeeds(world, ctx.content, e)) {
    if (world.get(e, SettlerNeeds).piety >= NEED_SATED_THRESHOLD) {
      const needs = world.mut(e, SettlerNeeds);
      needs.piety = applyNeedUnits(needs.piety, piety);
    }
  }
  return healed;
}

/** A soldier a blessing would heal. */
interface Wanting {
  readonly entity: Entity;
  readonly at: HalfCellNode;
  /** Hitpoints he lacks to his ceiling. */
  readonly lacks: number;
  /** Whether another priest is on his way to bless near him. */
  readonly expected: boolean;
}

/** Where another priest blesses, or walks to bless. */
interface PriestSpot {
  readonly at: HalfCellNode;
  readonly blessing: boolean;
  readonly radius: number;
}

/** Whose people `player`'s priests bless: its own and its allies'. */
function blesses(world: World, player: number, other: number | undefined): boolean {
  return other !== undefined && (other === player || alliedPlayers(world, player, other));
}

/** Whether hunger costs `e` hitpoints now, so no blessing heals him: his Energy is spent. */
function starves(world: World, ctx: SystemContext, e: Entity): boolean {
  const needs = world.tryGet(e, SettlerNeeds);
  return (
    needs !== undefined &&
    needLevel(needs, 'hunger', ctx.tick) === ONE &&
    needsEnabled(world) &&
    carriesNeeds(world, ctx.content, e)
  );
}

/** Whether a blessing is for `e`, a soldier or a hero in the open, out of a fight and not starving. */
function isSought(world: World, ctx: SystemContext, e: Entity): boolean {
  return (
    isFighter(world, ctx.content, e) &&
    !isMonster(world, e) &&
    !world.has(e, Engagement) &&
    !world.has(e, Garrison) &&
    !world.has(e, Resting) &&
    !isAboardVehicle(world, e) &&
    !starves(world, ctx, e)
  );
}

/**
 * The standing soldiers in reach of `temple` that a blessing would heal, by id, leaving out those another priest
 * is blessing already. A man on the move is left until he stops, since a priest would only trail him. One pass
 * over the soldiers of the seat and its allies, once a kneel and once an idle beat of a priest.
 */
function soldiersWanting(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  priest: Entity,
  temple: Entity,
  player: number,
  reaches: (cell: NodeId) => boolean,
): Wanting[] {
  const anchor = nodeOf(world, temple);
  const spots = spotsOfOtherPriests(world, ctx, terrain, priest, player);
  const found: Wanting[] = [];
  for (let owner = 0; owner < MAX_PLAYERS; owner++) {
    if (!blesses(world, player, owner)) continue;
    for (const e of ownedFightersOf(world, ctx.content, owner)) {
      const health = world.tryGet(e, Health);
      if (health === undefined || health.hitpoints <= 0 || !world.has(e, Person) || !world.has(e, Position))
        continue;
      const lacks = blessedHitpointCeiling(health.max) - health.hitpoints;
      if (lacks <= 0 || world.has(e, MoveGoal) || !isSought(world, ctx, e)) continue;
      const at = nodeOf(world, e);
      if (hexDistanceBetween(anchor.hx, anchor.hy, at.hx, at.hy) > BLESSING_SEARCH_RANGE) continue;
      const near = spots.filter((spot) => within(spot.at, at, spot.radius));
      if (near.some((spot) => spot.blessing) || !reaches(terrain.nodeAt(at.hx, at.hy))) continue;
      found.push({ entity: e, at, lacks, expected: near.length > 0 });
    }
  }
  return found.sort((a, b) => a.entity - b.entity);
}

/** Where the other priests of `player` bless or walk to bless, so three priests take three groups. */
function spotsOfOtherPriests(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  priest: Entity,
  player: number,
): PriestSpot[] {
  const spots: PriestSpot[] = [];
  for (const temple of finishedTemples(world, ctx)) {
    if (ownerOf(world, temple) !== player) continue;
    for (const e of assignedWorkers(world, temple)) {
      if (e === priest || !isPriestJob(ctx.content, personJobOf(world, ctx.content, e))) continue;
      if ((world.tryGet(e, BlessingOil)?.hitpointsLeft ?? 0) <= 0) continue;
      // One with oil left over from before his owner took the blessing off him walks for something else.
      if (!doesPriestTask(world, e, temple, 'bless') && !blessesNow(world, e)) continue;
      const goal = world.tryGet(e, MoveGoal)?.cell;
      const radius = blessingRadiusOf(world, ctx, e);
      if (goal !== undefined) {
        const { x, y } = terrain.coordsOf(goal);
        spots.push({ at: { hx: x, hy: y }, blessing: false, radius });
      } else if (kneels(world, e)) {
        spots.push({ at: nodeOf(world, e), blessing: true, radius });
      }
    }
  }
  return spots;
}

const blessesNow = (world: World, priest: Entity): boolean =>
  world.tryGet(priest, CurrentAtomic)?.effect.kind === 'bless';

/** Whether a priest with oil who walks nowhere is blessing: he kneels, or has just reached the men he will
 *  kneel among. */
function kneels(world: World, priest: Entity): boolean {
  if (world.has(priest, CurrentAtomic)) return blessesNow(world, priest);
  return !world.has(priest, Resting) && !world.has(priest, IdleStand);
}

/** Where a priest goes to bless next. */
export interface BlessingGroup {
  /** The man in the group's middle. */
  readonly middle: Entity;
  readonly at: HalfCellNode;
  /** Whether the priest stands near enough to bless it from where he is. */
  readonly inReach: boolean;
  /** Hitpoints everyone sought round the middle lacks to his ceiling. */
  readonly lacks: number;
}

/**
 * The group `priest` standing on `here` serves next. A man beside him comes first, whoever else is on the way
 * there: were the groups ranked again on arrival, each of two could look better from the other's side and he
 * would pace between them. So he kneels on until the men beside him are whole. Otherwise it is the group
 * healed most for the time his walk and its neediest man take, of those no other priest walks to, ties to the
 * lower id. The soldiers are bucketed by his {@link blessingRadiusOf}, and only the men of the best bucket are tried
 * as the middle, so an army costs its size rather than its pairs.
 * `reaches` is asked of a man's node. Null when nobody in reach wants a blessing.
 */
export function nextBlessingGroup(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  priest: Entity,
  temple: Entity,
  here: HalfCellNode,
  reaches: (cell: NodeId) => boolean,
): BlessingGroup | null {
  const player = ownerOf(world, temple);
  if (player === undefined) return null;
  const wanting = soldiersWanting(world, ctx, terrain, priest, temple, player, reaches);
  const radius = blessingRadiusOf(world, ctx, priest);
  const beside = nearestBeside(wanting, here);
  if (beside !== null) return groupRound(beside, wanting, radius, true);
  const hitpoints = blessingHitpointsOf(world, ctx, priest);
  const buckets = new Map<string, Wanting[]>();
  for (const w of wanting) {
    if (w.expected) continue;
    const key = bucketKey(bucketOf(w.at.hx, radius), bucketOf(w.at.hy, radius));
    const held = buckets.get(key);
    if (held === undefined) buckets.set(key, [w]);
    else held.push(w);
  }
  let best: { group: readonly Wanting[]; lacks: number; ticks: number } | null = null;
  for (const group of buckets.values()) {
    const first = group[0];
    if (first === undefined) continue;
    const lacks = group.reduce((sum, w) => sum + w.lacks, 0);
    const beats = Math.ceil(Math.max(...group.map((w) => w.lacks)) / hitpoints);
    const ticks =
      BLESSING_BEAT_TICKS * beats +
      WALK_TICKS_PER_POINT * hexDistanceBetween(here.hx, here.hy, first.at.hx, first.at.hy);
    // Cross-multiplied, so the comparison stays in whole numbers.
    if (best === null || lacks * best.ticks > best.lacks * ticks) best = { group, lacks, ticks };
  }
  return best === null ? null : groupRound(middleOf(best.group, buckets, radius), wanting, radius, false);
}

/** The group with `middle` in its middle. */
function groupRound(
  middle: Wanting,
  wanting: readonly Wanting[],
  radius: number,
  inReach: boolean,
): BlessingGroup {
  let lacks = 0;
  for (const w of wanting) if (within(middle.at, w.at, radius)) lacks += w.lacks;
  return { middle: middle.entity, at: middle.at, inReach, lacks };
}

/** The nearest of `wanting` within {@link BLESSING_STAND_REACH} of `here`, the lower id on a tie. */
function nearestBeside(wanting: readonly Wanting[], here: HalfCellNode): Wanting | null {
  let best: Wanting | null = null;
  let bestDistance = BLESSING_STAND_REACH + 1;
  for (const w of wanting) {
    const distance = hexDistanceBetween(here.hx, here.hy, w.at.hx, w.at.hy);
    if (distance < bestDistance) {
      best = w;
      bestDistance = distance;
    }
  }
  return best;
}

/** Of `group`, the man with the most to heal within a blessing's reach of him, the lower id on a tie. */
function middleOf(
  group: readonly Wanting[],
  buckets: ReadonlyMap<string, readonly Wanting[]>,
  radius: number,
): Wanting {
  let best = group[0] as Wanting;
  let most = -1;
  for (const candidate of group) {
    let lacks = 0;
    const bx = bucketOf(candidate.at.hx, radius);
    const by = bucketOf(candidate.at.hy, radius);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const w of buckets.get(bucketKey(bx + dx, by + dy)) ?? []) {
          if (within(candidate.at, w.at, radius)) lacks += w.lacks;
        }
      }
    }
    if (lacks > most) {
      best = candidate;
      most = lacks;
    }
  }
  return best;
}

/**
 * Whether `priest` takes oil before he goes to `group`, which holds only while the temple has some: he has none,
 * he is `inside` the temple with less than the group lacks, or the little he has is not worth the walk there.
 */
export function wantsOilFor(world: World, priest: Entity, group: BlessingGroup, inside: boolean): boolean {
  const left = world.tryGet(priest, BlessingOil)?.hitpointsLeft ?? 0;
  if (left <= 0) return true;
  return left < group.lacks && (inside || (!group.inReach && left < OIL_WORTH_A_WALK));
}

/** Whether `priest` holds oil that still heals. */
export function holdsBlessingOil(world: World, priest: Entity): boolean {
  return (world.tryGet(priest, BlessingOil)?.hitpointsLeft ?? 0) > 0;
}

/** Whether `temple` has a unit of oil a priest may take: stored, and its owner keeps the fire lit. */
export function templeHasOil(world: World, temple: Entity): boolean {
  const fire = world.tryGet(temple, TempleFire);
  if (fire === undefined || fire.doused || fire.fuelGood === null) return false;
  return (world.tryGet(temple, Stockpile)?.amounts.get(fire.fuelGood) ?? 0) > 0;
}

/** `priest` inside `temple` takes the oil to heal `hitpoints`, at most {@link OIL_UNITS_CARRIED} units and
 *  what the store has. A unit pays first for what his last one overspent. */
export function takeBlessingOil(world: World, priest: Entity, temple: Entity, hitpoints: number): void {
  const goodType = world.tryGet(temple, TempleFire)?.fuelGood;
  if (goodType === undefined || goodType === null || !templeHasOil(world, temple)) return;
  const stored = world.tryGet(temple, Stockpile)?.amounts.get(goodType) ?? 0;
  const left = world.tryGet(priest, BlessingOil)?.hitpointsLeft ?? 0;
  const wanted = Math.max(1, Math.ceil((hitpoints - left) / OIL_HITPOINTS));
  const units = Math.min(wanted, OIL_UNITS_CARRIED, stored);
  setStockAmount(world, temple, goodType, stored - units);
  recordGoods(world, ownerOf(world, temple), 'goodsConsumed', goodType, units);
  world.add(priest, BlessingOil, { hitpointsLeft: left + units * OIL_HITPOINTS });
}

/** The people within `range` map points of `here`. */
function* peopleWithin(world: World, here: HalfCellNode, range: number): Generator<Entity> {
  const byNode = settlersByNode(world);
  for (let hy = here.hy - range; hy <= here.hy + range; hy++) {
    const right = rowReachRight(here, hy, range);
    for (let hx = rowReachLeft(here, hy, range); hx <= right; hx++) {
      for (const e of byNode.at(hx, hy)) if (world.has(e, Person) && world.has(e, Health)) yield e;
    }
  }
}

/**
 * One share of the blessing `priest` kneels at: every person of his player and its allies within
 * {@link blessingRadiusOf} him heals a little past the max and gains some religion, civilians among them (owner
 * ruling), the starving the religion alone, and his oil pays for the hitpoints. A share that costs more than he holds is still given whole; the
 * next unit makes it up. Two priests in reach of a man heal him twice. The first share of a clip `shows`.
 */
export function shareBlessing(world: World, ctx: SystemContext, priest: Entity, shows: boolean): void {
  const player = ownerOf(world, priest);
  if (player === undefined || !holdsBlessingOil(world, priest)) return;
  const hitpoints = blessingHitpointsOf(world, ctx, priest);
  const radius = blessingRadiusOf(world, ctx, priest);
  let spent = 0;
  for (const e of peopleWithin(world, nodeOf(world, priest), radius)) {
    if (isMonster(world, e) || !blesses(world, player, ownerOf(world, e))) continue;
    const healed = bless(world, ctx, e, starves(world, ctx, e) ? 0 : hitpoints, BLESSING_PIETY_UNITS);
    if (healed <= 0) continue;
    spent += healed;
    if (shows) ctx.events.emit({ kind: 'blessed', entity: e, priest, radius });
  }
  if (spent > 0) world.mut(priest, BlessingOil).hitpointsLeft -= spent;
}

/** Whether `priest` holds oil and a soldier in his circle will still want healing after the next share. */
export function hasMoreToBless(world: World, ctx: SystemContext, priest: Entity): boolean {
  const player = ownerOf(world, priest);
  if (player === undefined || !holdsBlessingOil(world, priest)) return false;
  const hitpoints = blessingHitpointsOf(world, ctx, priest);
  for (const e of peopleWithin(world, nodeOf(world, priest), blessingRadiusOf(world, ctx, priest))) {
    const health = world.get(e, Health);
    if (health.hitpoints <= 0 || blessedHitpointCeiling(health.max) - health.hitpoints <= hitpoints) continue;
    if (blesses(world, player, ownerOf(world, e)) && isSought(world, ctx, e)) return true;
  }
  return false;
}

/** The last share of a clip, which teaches the priest. */
export function finishBlessing(world: World, ctx: SystemContext, priest: Entity): void {
  shareBlessing(world, ctx, priest, false);
  grantPartialWork(world, ctx, priest, BLESSING_LESSON);
}

/** Teach `settler`, when he is a priest, by a unit of `goodType` he has just brought `store`: his temple's oil. */
export function learnFromOil(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  store: Entity,
  goodType: number,
): void {
  if (world.tryGet(store, TempleFire)?.fuelGood !== goodType) return;
  if (world.tryGet(settler, JobAssignment)?.workplace !== store) return;
  if (isPriestJob(ctx.content, personJobOf(world, ctx.content, settler)))
    grantPartialWork(world, ctx, settler, OIL_LESSON);
}

function nodeOf(world: World, e: Entity): HalfCellNode {
  const { x, y } = world.get(e, Position);
  return nodeOfPosition(x, y);
}

function within(a: HalfCellNode, b: HalfCellNode, range: number): boolean {
  return hexDistanceBetween(a.hx, a.hy, b.hx, b.hy) <= range;
}

/** A blessing spans at most its `radius` in rows and as many columns, so it never reaches past the buckets
 *  beside its own. */
function bucketOf(coordinate: number, radius: number): number {
  return Math.floor(coordinate / radius);
}

function bucketKey(bx: number, by: number): string {
  return `${bx},${by}`;
}

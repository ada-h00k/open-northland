import { hexDistanceBetween } from '@open-northland/data';
import {
  alliedPlayers,
  BlessingOil,
  CurrentAtomic,
  Engagement,
  Garrison,
  Health,
  isAboardVehicle,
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
import type { Entity, World } from '../../../ecs/world.js';
import { type HalfCellNode, nodeOfPosition } from '../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { grantProfessionExperience } from '../../progression/index.js';
import { isFighter, isMonster, isPriestJob, personJobOf } from '../../readviews/index.js';
import { assignedWorkers } from '../../stores/assigned-workers.js';
import { carriesNeeds } from '../needs/drain-class.js';
import { applyNeedUnits, NEED_RESERVE_UNITS, NEED_SATED_THRESHOLD } from '../needs/scale.js';
import { finishedTemples } from './finished.js';

// The priests' blessing. Our own rule (owner ruling), not the original's: a priest of a player's or a
// computer player's temple takes a unit of its oil, walks to the soldiers around and blesses a group at a
// time. A map-scripted seat keeps the original's aura instead (`aura.ts`).

/** Map points (hex distance) from the temple's anchor its priests look for soldiers: the aura's reach. */
export const BLESSING_SEARCH_RANGE = 50;
/** Map points round the priest one blessing reaches. Authored. */
export const BLESSING_RADIUS = 6;
/** Hitpoints one blessing adds to each person it reaches, past the max: one raises a healthy body to its
 *  ceiling. Authored. */
export const BLESSING_HITPOINTS = 2500;
/** Hitpoints one unit of oil heals: five units, a full temple, raise 150 healthy soldiers from their max to
 *  the ceiling (owner ruling). */
export const OIL_HITPOINTS = 75_000;
/** Religion reserve units one blessing adds, only to a bar at or under the sated level: the whole reserve,
 *  as the aura fills it in the time it heals as much. */
export const BLESSING_PIETY_UNITS = NEED_RESERVE_UNITS;

/** Map points from the man in a group's middle a priest may stand to bless it. Authored. */
export const BLESSING_STAND_REACH = 2;
/** Ticks a priest is taken to need for one map point of his walk and for a blessing, which weigh a near
 *  small group against a far large one. Approximation. */
const WALK_TICKS_PER_POINT = 4;
const BLESSING_TICKS = 60;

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
  /** What one blessing would heal him. */
  readonly gain: number;
  /** Whether another priest is on his way to bless near him. */
  readonly expected: boolean;
}

/** Where another priest blesses, or walks to bless. */
interface PriestSpot {
  readonly at: HalfCellNode;
  readonly blessing: boolean;
}

/** Whose people `player`'s priests bless: its own and its allies'. */
function blesses(world: World, player: number, other: number | undefined): boolean {
  return other !== undefined && (other === player || alliedPlayers(world, player, other));
}

/** Whether priests walk to `e`: a soldier or a hero standing in the open, out of a fight. */
function isSought(world: World, ctx: SystemContext, e: Entity): boolean {
  return (
    isFighter(world, ctx.content, e) &&
    !isMonster(world, e) &&
    !world.has(e, Engagement) &&
    !world.has(e, Garrison) &&
    !world.has(e, Resting) &&
    !isAboardVehicle(world, e)
  );
}

/**
 * The soldiers in reach of `temple` that a blessing would heal, by id, leaving out those another priest is
 * blessing already. One pass over the people: a priest asks it once a blessing and once
 * an idle beat, where the aura it replaces walked them every second for every temple.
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
  for (const e of world.query(Person, Position, Health)) {
    const health = world.get(e, Health);
    if (health.hitpoints <= 0) continue;
    const gain = Math.min(BLESSING_HITPOINTS, blessedHitpointCeiling(health.max) - health.hitpoints);
    if (gain <= 0 || !blesses(world, player, ownerOf(world, e)) || !isSought(world, ctx, e)) continue;
    const at = nodeOf(world, e);
    if (hexDistanceBetween(anchor.hx, anchor.hy, at.hx, at.hy) > BLESSING_SEARCH_RANGE) continue;
    const near = spots.filter((spot) => within(spot.at, at, BLESSING_RADIUS));
    if (near.some((spot) => spot.blessing) || !reaches(terrain.nodeAt(at.hx, at.hy))) continue;
    found.push({ entity: e, at, gain, expected: near.length > 0 });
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
      const goal = world.tryGet(e, MoveGoal)?.cell;
      if (goal !== undefined) {
        const { x, y } = terrain.coordsOf(goal);
        spots.push({ at: { hx: x, hy: y }, blessing: false });
      } else if (world.tryGet(e, CurrentAtomic)?.effect.kind === 'bless') {
        spots.push({ at: nodeOf(world, e), blessing: true });
      }
    }
  }
  return spots;
}

/** Where a priest goes to bless next. */
export interface BlessingGroup {
  /** The man in the group's middle. */
  readonly middle: Entity;
  readonly at: HalfCellNode;
  /** Whether the priest stands near enough to bless it from where he is. */
  readonly inReach: boolean;
}

/**
 * The group `priest` standing on `here` serves next. A man beside him comes first, whoever else is on the way
 * there: were the groups ranked again on arrival, each of two could look better from the other's side and he
 * would pace between them. Otherwise it is the group healed most for the time his walk and the blessing take,
 * of those no other priest walks to, ties to the lower id. The soldiers are bucketed by {@link BLESSING_RADIUS}, and only the
 * men of the best bucket are tried as the middle, so an army costs its size rather than its pairs.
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
  const beside = nearestBeside(wanting, here);
  if (beside !== null) return { middle: beside.entity, at: beside.at, inReach: true };
  const buckets = new Map<string, Wanting[]>();
  for (const w of wanting) {
    if (w.expected) continue;
    const key = bucketKey(bucketOf(w.at.hx), bucketOf(w.at.hy));
    const held = buckets.get(key);
    if (held === undefined) buckets.set(key, [w]);
    else held.push(w);
  }
  let best: { group: readonly Wanting[]; gain: number; cost: number } | null = null;
  for (const group of buckets.values()) {
    const first = group[0];
    if (first === undefined) continue;
    const gain = group.reduce((sum, w) => sum + w.gain, 0);
    const cost =
      BLESSING_TICKS + WALK_TICKS_PER_POINT * hexDistanceBetween(here.hx, here.hy, first.at.hx, first.at.hy);
    // Cross-multiplied, so the comparison stays in whole numbers.
    if (best === null || gain * best.cost > best.gain * cost) best = { group, gain, cost };
  }
  if (best === null) return null;
  const middle = middleOf(best.group, buckets);
  return { middle: middle.entity, at: middle.at, inReach: false };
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

/** Of `group`, the man with the most healing within one blessing of him, the lower id on a tie. */
function middleOf(group: readonly Wanting[], buckets: ReadonlyMap<string, readonly Wanting[]>): Wanting {
  let best = group[0] as Wanting;
  let bestGain = -1;
  for (const candidate of group) {
    let gain = 0;
    const bx = bucketOf(candidate.at.hx);
    const by = bucketOf(candidate.at.hy);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const w of buckets.get(bucketKey(bx + dx, by + dy)) ?? []) {
          if (within(candidate.at, w.at, BLESSING_RADIUS)) gain += w.gain;
        }
      }
    }
    if (gain > bestGain) {
      best = candidate;
      bestGain = gain;
    }
  }
  return best;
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

/** `priest` inside `temple` takes a unit of its oil, which pays first for what his last one overspent. */
export function takeBlessingOil(world: World, priest: Entity, temple: Entity): void {
  const goodType = world.tryGet(temple, TempleFire)?.fuelGood;
  if (goodType === undefined || goodType === null || !templeHasOil(world, temple)) return;
  const stored = world.tryGet(temple, Stockpile)?.amounts.get(goodType) ?? 0;
  setStockAmount(world, temple, goodType, stored - 1);
  recordGoods(world, ownerOf(world, temple), 'goodsConsumed', goodType, 1);
  const left = world.tryGet(priest, BlessingOil)?.hitpointsLeft ?? 0;
  world.add(priest, BlessingOil, { hitpointsLeft: left + OIL_HITPOINTS });
}

/**
 * The blessing `priest` finished: every person of his player and its allies within {@link BLESSING_RADIUS}
 * is healed past the max and restored in religion, civilians among them (owner ruling), and his oil pays
 * for the hitpoints. A group that costs more than he holds is still healed whole; the next unit makes it up.
 */
export function applyBlessing(world: World, ctx: SystemContext, priest: Entity): void {
  const player = ownerOf(world, priest);
  if (player === undefined || !holdsBlessingOil(world, priest)) return;
  const here = nodeOf(world, priest);
  let spent = 0;
  for (const e of world.canonicalQuery(Person, Position, Health)) {
    if (!within(here, nodeOf(world, e), BLESSING_RADIUS)) continue;
    if (!blesses(world, player, ownerOf(world, e)) || isMonster(world, e)) continue;
    const healed = bless(world, ctx, e, BLESSING_HITPOINTS, BLESSING_PIETY_UNITS);
    if (healed <= 0) continue;
    spent += healed;
    ctx.events.emit({ kind: 'blessed', entity: e, priest });
  }
  if (spent === 0) return;
  world.mut(priest, BlessingOil).hitpointsLeft -= spent;
  grantProfessionExperience(world, ctx, priest);
}

function nodeOf(world: World, e: Entity): HalfCellNode {
  const { x, y } = world.get(e, Position);
  return nodeOfPosition(x, y);
}

function within(a: HalfCellNode, b: HalfCellNode, range: number): boolean {
  return hexDistanceBetween(a.hx, a.hy, b.hx, b.hy) <= range;
}

/** A blessing spans at most {@link BLESSING_RADIUS} rows and as many columns, so it never reaches past the
 *  buckets beside its own. */
function bucketOf(coordinate: number): number {
  return Math.floor(coordinate / BLESSING_RADIUS);
}

function bucketKey(bx: number, by: number): string {
  return `${bx},${by}`;
}

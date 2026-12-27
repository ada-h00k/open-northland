import type { ContentSet } from '@open-northland/data';
import { Building, Health, Position, Settler, Vehicle } from '../../../components/index.js';
import { TICKS_PER_MINUTE } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../nav/halfcell.js';
import { everySettlerOf } from '../../ai-shared/home-roster.js';
import { threatWatchNodes } from '../../ai-shared/military/defence/index.js';
import { anchorNodeOf } from '../../ai-shared/node-geometry.js';
import { isBuilt } from '../../ai-shared/seat-roster.js';
import { SHELTER_SHOT_PERIOD_TICKS } from '../../conflict/shelter-fire.js';
import { armedWith, vehicleWeapon } from '../../conflict/weapons.js';
import type { SystemContext } from '../../context.js';
import {
  houseBow,
  houseHitpointsOf,
  houseNationOf,
  placingHouse,
  shelterCapacityOf,
  sheltersOnAlarm,
} from '../../readviews/index.js';
import { playerSeesEntity } from '../../vision/gates.js';
import type { Share } from '../difficulty.js';
import { believedBuildings, rememberedBuildings, rememberedFighterPeak } from '../knowledge/intel/index.js';
import { knownDefendingPoints, ownArmyPoints } from './enemy-strength.js';
import { COUNTED_ONCE, meanBodyDamage, postedBowRate, razeRate, unitPoints } from './points.js';

// What storming a town costs a wave. Its soldiers fight by the square law the points are made for
// (`points.ts`); its houses in defence mode shoot from cover until they are razed, so a small wave dies
// under them having felled nothing, while one twice its size loses a quarter as large a share. Rates are a
// minute's damage. Approximation: the town's people fill its shelters evenly, every shot hits, and all of the
// town's fire lasts until its last house falls.

/** What the men sent in bring. */
export interface AssaultForce {
  readonly points: number;
  readonly hitpoints: number;
  /** Their damage a minute on a house. */
  readonly razing: number;
}

/** A house of the enemy's that shoots in defence mode, as the seat believes it stands. */
interface Stronghold {
  readonly at: HalfCellNode;
  readonly reach: number;
  /** The damage a minute of the people in its shelter and of the men last seen posted on it. */
  readonly fire: number;
  readonly hitpoints: number;
}

/** What the seat believes one enemy defends his land with. */
export interface TownDefence {
  /** The points of his soldiers outside the towers; an army the seat knows nothing of counts as its own. */
  readonly fieldPoints: number;
  readonly strongholds: readonly Stronghold[];
}

const PERMILLE = 1000;

/** The ceiling of a ratio, far past any assault a seat sets out on: the product of two stays an exact
 *  integer. */
const MOST_PERMILLE = 10_000_000;

/** How far the men storming a target spread round it, in map points (authored): a stronghold that reaches
 *  no farther than the target's edge still shoots at them. */
const ASSAULT_SPREAD_HEX = 8;

/** What `men` bring, and the `catapults` that go with them, which raze but win no field. */
export function assaultForceOf(
  world: World,
  ctx: SystemContext,
  men: readonly Entity[],
  catapults: readonly Entity[] = [],
): AssaultForce {
  let points = 0;
  let hitpoints = 0;
  let razing = 0;
  for (const e of men) {
    points += unitPoints(world, ctx, e);
    hitpoints += world.tryGet(e, Health)?.hitpoints ?? 0;
    const weapon = armedWith(world, ctx, e)?.weapon;
    if (weapon !== undefined) razing += razeRate(ctx.content, weapon);
  }
  for (const e of catapults) {
    const vehicle = world.tryGet(e, Vehicle);
    const weapon = vehicle === undefined ? undefined : vehicleWeapon(ctx, vehicle)?.weapon;
    if (weapon !== undefined) razing += razeRate(ctx.content, weapon);
  }
  return { points, hitpoints, razing };
}

/** The {@link TownDefence} `seat` believes `owner` has. A stronghold out of sight counts as the house of its
 *  type `nation` builds, since its look is unknown. Costs his fighters and his believed buildings. */
export function believedTownDefence(
  world: World,
  ctx: SystemContext,
  seat: number,
  owner: number,
  nation: number | undefined,
): TownDefence {
  const { content } = ctx;
  const posted = new Map<Entity, number>();
  let postedPoints = 0;
  for (const b of rememberedBuildings(world, seat)) {
    if (b.owner !== owner) continue;
    posted.set(b.entity, b.posted);
    postedPoints += b.postedPoints;
  }
  const found: (Omit<Stronghold, 'fire'> & { nation: number | undefined; room: number; men: number })[] = [];
  let room = 0;
  const add = (entity: Entity, type: number, tribe: number | undefined, at: HalfCellNode, pool: number) => {
    const shelter = shelterCapacityOf(content, type);
    if (shelter === 0 || pool <= 0) return;
    room += shelter;
    const men = posted.get(entity) ?? 0;
    found.push({
      at,
      reach: threatWatchNodes(ctx, tribe),
      hitpoints: pool,
      nation: tribe,
      room: shelter,
      men,
    });
  };
  const { seen, remembered } = believedBuildings(world, ctx, seat, owner);
  for (const e of seen) {
    const at = anchorNodeOf(world, e);
    if (at === null || !isBuilt(world, e)) continue;
    const building = world.get(e, Building);
    const pool = world.tryGet(e, Health)?.hitpoints ?? 0;
    add(e, building.buildingType, houseNationOf(content, building), at, pool);
  }
  for (const b of remembered) {
    const pool =
      nation === undefined
        ? undefined
        : houseHitpointsOf(content, placingHouse(content, b.buildingType, nation));
    add(b.entity, b.buildingType, nation, { hx: b.hx, hy: b.hy }, pool ?? 0);
  }
  // With every stronghold in sight the seat has seen how many people are left to fill them.
  const allSeen = !remembered.some((b) => shelterCapacityOf(content, b.buildingType) > 0);
  const people = allSeen ? Math.min(room, seenShelterers(world, ctx, seat, owner)) : room;
  const strongholds = found.map((house): Stronghold => {
    const inside = Math.ceil((house.room * people) / room);
    const fire = shelterRate(content, house.nation, inside) + house.men * postedBowRate(content);
    return { at: house.at, reach: house.reach, hitpoints: house.hitpoints, fire };
  });
  const known =
    knownDefendingPoints(world, ctx, seat, owner, COUNTED_ONCE) ?? ownArmyPoints(world, ctx, seat).points;
  // The remembered posts do not age as the remembered army does, so they come off it as the part of its
  // unaged peak they were.
  const peak = Math.max(known, rememberedFighterPeak(world, seat, owner) ?? 0);
  const inField = Math.max(0, peak - postedPoints);
  return { fieldPoints: Math.floor((known * inField) / Math.max(1, peak)), strongholds };
}

/** How many of `owner`'s people who hide and shoot in an alarm `seat` sees now. Costs his people. */
function seenShelterers(world: World, ctx: SystemContext, seat: number, owner: number): number {
  let people = 0;
  for (const e of everySettlerOf(world, owner)) {
    if (!sheltersOnAlarm(ctx.content, world.get(e, Settler).jobType)) continue;
    if (world.has(e, Position) && playerSeesEntity(world, ctx.fog, seat, e)) people++;
  }
  return people;
}

/** The damage a minute `people` sheltering in a house of `nation` make it shoot. */
function shelterRate(content: ContentSet, nation: number | undefined, people: number): number {
  const bow = houseBow(content, nation);
  if (bow === undefined) return 0;
  return Math.floor((people * meanBodyDamage(bow) * TICKS_PER_MINUTE) / SHELTER_SHOT_PERIOD_TICKS);
}

/**
 * How dearly `force` takes what stands at `target` from `defence`, in permille: 1000 is a force spent to the
 * last man as the last defender falls, and a force charged `c` keeps about `sqrt(1 - c / 1000)` of its men.
 * The strongholds whose bows reach the target are what it storms. `edge` scales the field army it has to be
 * ready for. Infinite for a force of nobody.
 */
export function assaultCost(
  force: AssaultForce,
  defence: TownDefence,
  target: HalfCellNode,
  edge: Share,
): number {
  if (force.points <= 0 || force.hitpoints <= 0) return Number.POSITIVE_INFINITY;
  const field = Math.floor((defence.fieldPoints * edge.num) / edge.den);
  const outmatch = permilleOf(field, force.points);
  const onField = Math.floor((outmatch * outmatch) / PERMILLE);
  let fire = 0;
  let hitpoints = 0;
  for (const house of defence.strongholds) {
    if (hexDistance(house.at, target) > house.reach + ASSAULT_SPREAD_HEX) continue;
    fire += house.fire;
    hitpoints += house.hitpoints;
  }
  // `n` men of `h` hitpoints razing `d` each lose `fire / h` a minute until `hitpoints` are down: the square
  // law of a line shot at from cover, a draw at `n * n * h * d = 2 * fire * hitpoints`.
  const works = 2 * permilleOf(fire, force.razing) * permilleOf(hitpoints, force.hitpoints);
  return onField + Math.floor(works / PERMILLE);
}

/** `part` in permille of `whole`, up to {@link MOST_PERMILLE}: both integers, so the quotient floors
 *  exactly. */
function permilleOf(part: number, whole: number): number {
  return Math.min(MOST_PERMILLE, Math.floor((PERMILLE * part) / Math.max(1, whole)));
}

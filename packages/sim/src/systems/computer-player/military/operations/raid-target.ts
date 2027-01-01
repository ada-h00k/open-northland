import { type ContentSet, hexDistanceBetween } from '@open-northland/data';
import {
  Building,
  deathRecords,
  diplomacyStance,
  Garrison,
  Health,
  isPlayerDead,
  isScriptedEconomySeat,
  MAX_PLAYERS,
  Militia,
  mapBriefOf,
  type OperationTarget,
  Owner,
  Person,
  Position,
  Resting,
} from '../../../../components/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import { TICKS_PER_SECOND } from '../../../../core/loop.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance, nodeManhattan, nodeOfPosition } from '../../../../nav/halfcell.js';
import { NO_COMPONENT, type TerrainGraph } from '../../../../nav/terrain/index.js';
import { everySettlerOf } from '../../../ai-shared/home-roster.js';
import { TOWER_POST_STRENGTH } from '../../../ai-shared/military/census.js';
import { isLiveFighter, unitPoints } from '../../../ai-shared/military/points.js';
import { anchorNodeOf } from '../../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../../context.js';
import { jobGatherGoods } from '../../../economy/gather-goods.js';
import { isAdultSettler } from '../../../family/eligibility.js';
import { ownedFightersOf } from '../../../movement/collision/owned-fighters.js';
import { isTravelling } from '../../../movement/nav-state.js';
import { peopleNear } from '../../../movement/settler-nodes.js';
import { combatClassOfType } from '../../../readviews/buildings.js';
import { buildingCombatClass, isFighterJob, isScoutJob, personJobOf } from '../../../readviews/index.js';
import { playerSeesEntity } from '../../../vision/gates.js';
import {
  type BelievedBuildings,
  believedBuildings,
  rememberedBuildings,
} from '../../knowledge/intel/index.js';
import { type AlarmHouse, alarmHousesOf, showSpots, underFire } from './raid-houses.js';
import { type Cover, type FlankSide, onSide, raidRoute } from './raid-route.js';

// Where a raid strikes and how it gets there: what the seat sees or remembers of the enemy's economy,
// scored against what it believes defends it. Every figure is authored; the source basis is the owner's
// ruling that a raid hits people at work at the edge of a base, from the side, away from bows and armies.

/** What one of the enemy's people out in the open is worth to a raid (authored): a trip of
 *  {@link RAID_NODES_PER_POINT} times as many nodes. */
const RAID_PREY_VALUE = 100;
/** What each other person about him adds, and how many count (authored): where several work, a band that
 *  missed one finds the next. */
const RAID_CROWD_BONUS = 12;
const RAID_CROWD_MAX = 3;
/** What one who stands at his work is worth more than a walker (authored): he is still there when the band
 *  comes. */
const RAID_STILL_BONUS = 20;
/** The side of the square people count as working together in, in half-cell nodes (authored). */
const RAID_CROWD_NODES = 32;
/** More squares of {@link RAID_CROWD_NODES} than any map has across, for {@link crowdKey}. */
const CROWD_KEY_COLUMNS = 1024;
/** What the enemy the seat's wave marches on is worth more (authored): he has to look two ways. */
const RAID_PINNED_BONUS = 40;
/** What a believed economy building is worth, its people unseen (authored): below a seen person. */
const RAID_ECONOMY_BUILDING_VALUE = 60;
/** How long and how near a soldier's fall makes ground dearer, and by how much (authored): the last band's
 *  grave is the last place to look. */
const RAID_FALLEN_TICKS = 10 * 60 * TICKS_PER_SECOND;
const RAID_FALLEN_RADIUS_NODES = 40;
const RAID_FALLEN_COST = 60;
/** What each person an alarm takes indoors is worth, for a raid that shows itself at the edge of a town
 *  (authored): a headquarters' thirty somewhat more than one person caught in the open. */
const RAID_PLACE_VALUE = 5;
/** What a spot on the side of the town the raid was drawn is worth more to show itself at (authored): the
 *  next raid comes from elsewhere. */
const RAID_SHOW_SIDE_BONUS = 40;
/** How near a house that shoots a target lies at the heart of a base, in map points, and what that costs
 *  (measured: raids that near killed a third as often): its people are indoors and its army out before the
 *  band strikes. */
const RAID_HEART_REACH_HEX = 48;
const RAID_HEART_COST = 50;
/** The share of the band's points the fighters about a victim may come to (authored): a band strikes only
 *  what it outweighs clearly. */
const RAID_FAIR_SHARE = { num: 1, den: 2 } as const;
/** How near a victim a fighter guards him, in half-cell nodes (authored: past a soldier's sight). */
const RAID_GUARD_RADIUS_NODES = 28;
/** How wide a berth a raid's way gives the fighters it sees, in map points (authored: a soldier's sight and
 *  a few seconds' walk). */
const RAID_FIGHTER_BERTH_HEX = 26;
/** The most targets a pick searches a way to (authored). */
const RAID_ROUTE_TRIES = 3;
/** What a tower counts as on top of its believed garrison against a landing (authored): more than any raid
 *  target is worth, so a coast in a tower's reach is the last choice. */
export const RAID_TOWER_DEFENCE = 1000;
/** How far a tower reaches over a landing or the sea scout, in half-cell nodes (authored): a catapult's
 *  longest reach and a few ranks behind it. A raid ashore reckons with each house's own bow instead. */
export const RAID_TOWER_CLEARANCE_NODES = 30;
/** How near a target or the band an enemy fighter counts as defending it, in half-cell nodes (authored:
 *  about a soldier's sight). */
export const RAID_DEFENCE_RADIUS_NODES = 20;
/** Half-cell nodes of trip that cost one point of a target's score (authored): nobody is worth a walk of
 *  more than about 400 nodes, some three minutes. */
const RAID_NODES_PER_POINT = 3;

/** A believed enemy tower and the points its posts were last seen holding. */
interface TowerBelief {
  readonly at: HalfCellNode;
  readonly postedPoints: number;
}

/** A visible enemy fighter, his owner, spot and points. */
export interface FighterSighting {
  readonly entity: Entity;
  readonly owner: number;
  readonly at: HalfCellNode;
  readonly points: number;
}

/** What the seat believes guards one enemy's ground. */
export interface EnemyDefence {
  readonly towers: readonly TowerBelief[];
  readonly fighters: readonly FighterSighting[];
}

export interface RaidPick {
  readonly target: OperationTarget;
  /** The way there ({@link raidRoute}). */
  readonly waypoints: HalfCellNode[];
}

/** The enemy towers `seat` believes stand, of `owner`, with the posts it last saw on them: a seen one with
 *  hitpoints left, a remembered one out of sight as last seen. Costs the owner's believed buildings. */
export function believedTowers(world: World, ctx: SystemContext, seat: number, owner: number): TowerBelief[] {
  return towersOf(world, ctx, believedBuildings(world, ctx, seat, owner), postedPointsOf(world, seat));
}

/** The towers `seat` believes every enemy of it holds. Costs the enemies' believed buildings. */
export function believedEnemyTowers(world: World, ctx: SystemContext, seat: number): TowerBelief[] {
  const posted = postedPointsOf(world, seat);
  const towers: TowerBelief[] = [];
  for (const owner of enemiesOf(world, seat))
    towers.push(...towersOf(world, ctx, believedBuildings(world, ctx, seat, owner), posted));
  return towers;
}

/** The points `seat` last saw posted on each building it remembers. */
function postedPointsOf(world: World, seat: number): ReadonlyMap<Entity, number> {
  const posted = new Map<Entity, number>();
  const remembered = rememberedBuildings(world, seat);
  for (let i = 0; i < remembered.length; i++) {
    const b = remembered[i];
    if (b === undefined) continue;
    posted.set(b.entity, b.postedPoints);
  }
  return posted;
}

function towersOf(
  world: World,
  ctx: SystemContext,
  { seen, remembered }: BelievedBuildings,
  posted: ReadonlyMap<Entity, number>,
): TowerBelief[] {
  const towers: TowerBelief[] = [];
  for (let i = 0; i < seen.length; i++) {
    const e = seen[i] as Entity;
    if (buildingCombatClass(ctx, world.get(e, Building).buildingType) !== 'tower') continue;
    if ((world.tryGet(e, Health)?.hitpoints ?? 0) <= 0) continue;
    const at = anchorNodeOf(world, e);
    if (at !== null) towers.push({ at, postedPoints: posted.get(e) ?? 0 });
  }
  for (let i = 0; i < remembered.length; i++) {
    const b = remembered[i];
    if (b === undefined) continue;
    if (buildingCombatClass(ctx, b.buildingType) === 'tower')
      towers.push({ at: { hx: b.hx, hy: b.hy }, postedPoints: b.postedPoints });
  }
  return towers;
}

/** The players `seat` holds an `enemy` stance toward now, ascending. */
function enemiesOf(world: World, seat: number): number[] {
  const enemies: number[] = [];
  for (let owner = 0; owner < MAX_PLAYERS; owner++)
    if (owner !== seat && diplomacyStance(world, seat, owner) === 'enemy') enemies.push(owner);
  return enemies;
}

/** The fighters and militiamen of every enemy of `seat` that it sees now and their points, leaving out the
 *  men posted in a tower (the tower belief weighs them): an armed civilian shoots a band as surely as a
 *  soldier. Costs the enemies' fighters and every seat's militia, in one pass over the militia. */
export function visibleEnemyFighters(world: World, ctx: SystemContext, seat: number): FighterSighting[] {
  return sightingsOf(world, ctx, seat, enemiesOf(world, seat));
}

/** {@link visibleEnemyFighters} for the players the seat holds as friends. */
export function visibleFriendFighters(world: World, ctx: SystemContext, seat: number): FighterSighting[] {
  const friends: number[] = [];
  for (let owner = 0; owner < MAX_PLAYERS; owner++)
    if (owner !== seat && diplomacyStance(world, seat, owner) === 'friend') friends.push(owner);
  return friends.length === 0 ? [] : sightingsOf(world, ctx, seat, friends);
}

function sightingsOf(
  world: World,
  ctx: SystemContext,
  seat: number,
  owners: readonly number[],
): FighterSighting[] {
  const seen: FighterSighting[] = [];
  eachSeenFighter(world, ctx, seat, owners, (e, owner, at) => {
    seen.push({ entity: e, owner, at, points: unitPoints(world, ctx, e) });
    return false;
  });
  return seen;
}

/** Whether `seat` sees a fighter or militiaman of `owner` within `nodes` hex nodes of `at`, the men posted
 *  in a tower left out. Costs the owner's fighters and every seat's militia. */
export function seesFighterWithin(
  world: World,
  ctx: SystemContext,
  seat: number,
  owner: number,
  at: HalfCellNode,
  nodes: number,
): boolean {
  return eachSeenFighter(
    world,
    ctx,
    seat,
    [owner],
    (_e, _owner, seen) => hexDistanceBetween(seen.hx, seen.hy, at.hx, at.hy) <= nodes,
  );
}

/** Visits the fighters and militiamen of `owners` that `seat` sees now, the men posted in a tower left
 *  out, until `visit` answers true; whether one did. */
function eachSeenFighter(
  world: World,
  ctx: SystemContext,
  seat: number,
  owners: readonly number[],
  visit: (e: Entity, owner: number, at: HalfCellNode) => boolean,
): boolean {
  const sight = (e: Entity, owner: number): boolean => {
    const at = nodeOfEntity(world, e);
    return at !== null && playerSeesEntity(world, ctx.fog, seat, e) && visit(e, owner, at);
  };
  for (let i = 0; i < owners.length; i++) {
    const owner = owners[i] as number;
    const ownedFighters = ownedFightersOf(world, ctx.content, owner);
    for (let j = 0; j < ownedFighters.length; j++) {
      const e = ownedFighters[j] as Entity;
      if (isLiveFighter(world, e) && !world.has(e, Garrison) && sight(e, owner)) return true;
    }
  }
  if (owners.length === 0) return false;
  for (const e of world.query(Militia)) {
    const owner = world.tryGet(e, Owner)?.player;
    if (owner !== undefined && owners.includes(owner) && isLiveFighter(world, e) && sight(e, owner))
      return true;
  }
  return false;
}

/** The points `defence` holds over `at`: every tower in reach at {@link RAID_TOWER_DEFENCE} plus its
 *  garrison weighed {@link TOWER_POST_STRENGTH} times, and every fighter within
 *  {@link RAID_DEFENCE_RADIUS_NODES}. */
export function defenceAt(defence: EnemyDefence, at: HalfCellNode): number {
  let points = 0;
  for (const tower of defence.towers) {
    if (nodeManhattan(tower.at, at) <= RAID_TOWER_CLEARANCE_NODES)
      points += RAID_TOWER_DEFENCE + tower.postedPoints * TOWER_POST_STRENGTH;
  }
  return points + fighterPointsNear(defence.fighters, at);
}

export function fighterPointsNear(
  fighters: readonly FighterSighting[],
  at: HalfCellNode,
  radius = RAID_DEFENCE_RADIUS_NODES,
): number {
  let points = 0;
  for (const f of fighters) if (nodeManhattan(f.at, at) <= radius) points += f.points;
  return points;
}

export function towerInReach(towers: readonly TowerBelief[], at: HalfCellNode): boolean {
  return towers.some((tower) => nodeManhattan(tower.at, at) <= RAID_TOWER_CLEARANCE_NODES);
}

/** One of the enemy's people a raid may strike, seen now. */
export interface Prey {
  readonly entity: Entity;
  readonly owner: number;
  readonly at: HalfCellNode;
}

/** What a raiding seat sees of its enemies this decision. */
export interface RaidSight {
  /** The houses that shoot at a band near them: a tower's archers, and the people any house with a defence
   *  mode takes in. */
  readonly shooters: readonly AlarmHouse[];
  readonly fighters: readonly FighterSighting[];
}

export function raidSight(world: World, ctx: SystemContext, seat: number): RaidSight {
  return {
    shooters: enemiesOf(world, seat)
      .filter((owner) => !isPlayerDead(world, owner))
      .flatMap((owner) => alarmHousesOf(world, ctx, seat, owner)),
    fighters: visibleEnemyFighters(world, ctx, seat),
  };
}

/** The people of `owner` whom `seat` sees out in the open: those at work and the fighters loose on the map,
 *  whatever guards them. Costs the owner's people. */
function preyOfOwner(
  world: World,
  ctx: SystemContext,
  seat: number,
  owner: number,
  { fighters }: RaidSight,
): Prey[] {
  const prey: Prey[] = [];
  for (const entity of everySettlerOf(world, owner)) {
    if (!isOpenWorker(world, ctx, entity)) continue;
    const at = nodeOfEntity(world, entity);
    if (at !== null && playerSeesEntity(world, ctx.fog, seat, entity)) prey.push({ entity, owner, at });
  }
  for (const f of fighters) if (f.owner === owner) prey.push({ entity: f.entity, owner, at: f.at });
  return prey;
}

/** The prey of every enemy of `seat` within `nodes` map points of `at`, the map-scripted seats' people left
 *  out, nearest first, ties to the lower id. Costs the ground searched, once per enemy. */
export function preyNear(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  seat: number,
  at: HalfCellNode,
  nodes: number,
  { fighters }: RaidSight,
): Prey[] {
  const centre = terrain.nodeAtClamped(at.hx, at.hy);
  const prey: Prey[] = [];
  for (const owner of enemiesOf(world, seat)) {
    if (isScriptedEconomySeat(world, owner)) continue;
    for (const entity of peopleNear(world, terrain, owner, centre, nodes)) {
      if (!isOpenWorker(world, ctx, entity)) continue;
      const node = nodeOfEntity(world, entity);
      if (node !== null && playerSeesEntity(world, ctx.fog, seat, entity))
        prey.push({ entity, owner, at: node });
    }
    for (const f of fighters)
      if (f.owner === owner && hexDistance(f.at, at) <= nodes)
        prey.push({ entity: f.entity, owner, at: f.at });
  }
  return prey.sort((a, b) => hexDistance(a.at, at) - hexDistance(b.at, at) || a.entity - b.entity);
}

/** Whether a band of `points` may strike at `at`: out of every bow's reach, and the fighters about it,
 *  counting one struck at himself, come to no more than {@link RAID_FAIR_SHARE} of the band. */
export function fairGround(sight: RaidSight, at: HalfCellNode, points: number): boolean {
  return !underFire(sight.shooters, at) && weaklyGuarded(sight, at, points);
}

/** Whether `at` lies at the heart of a base. */
function atHeart({ shooters }: RaidSight, at: HalfCellNode): boolean {
  return shooters.some((house) => hexDistance(house.at, at) <= RAID_HEART_REACH_HEX);
}

/** Whether the fighters a band of `points` sees about `at` come to at most {@link RAID_FAIR_SHARE} of it. */
function weaklyGuarded({ fighters }: RaidSight, at: HalfCellNode, points: number): boolean {
  const guards = fighterPointsNear(fighters, at, RAID_GUARD_RADIUS_NODES);
  return guards * RAID_FAIR_SHARE.den <= points * RAID_FAIR_SHARE.num;
}

/** The ground a band of `points` keeps its way clear of: the reach of every bow, and the berth of every
 *  fighter who does not stand alone or with men the band outweighs. */
export function raidCovers({ shooters, fighters }: RaidSight, points: number): Cover[] {
  const covers: Cover[] = shooters.map((house) => ({ at: house.at, reach: house.fire + house.span, house }));
  const gathered = new Map<number, number>();
  for (const f of fighters) {
    const key = crowdKey(f.at);
    gathered.set(key, (gathered.get(key) ?? 0) + f.points);
  }
  for (const f of fighters) {
    const together = gathered.get(crowdKey(f.at)) ?? 0;
    if (together * RAID_FAIR_SHARE.den > points * RAID_FAIR_SHARE.num)
      covers.push({ at: f.at, reach: RAID_FIGHTER_BERTH_HEX });
  }
  return covers;
}

/** The square of {@link RAID_CROWD_NODES} `at` lies in, as one number. */
function crowdKey(at: HalfCellNode): number {
  return Math.floor(at.hy / RAID_CROWD_NODES) * CROWD_KEY_COLUMNS + Math.floor(at.hx / RAID_CROWD_NODES);
}

/** The band a target is picked for. */
export interface RaidBand {
  /** Where its middle man stands. */
  readonly at: HalfCellNode;
  readonly points: number;
}

/** What a pick keeps to. */
export interface RaidHunt {
  /** The side of the straight road the band goes by, null for none. */
  readonly side: FlankSide | null;
  /** The farthest one lies, for a band already out; null for none. */
  readonly withinNodes: number | null;
  /** The spot the band could not get to, stood at or found nobody at, or was driven off, left out with what lies
   *  about it; null for none. */
  readonly shunned: HalfCellNode | null;
  /** Whether it shows itself at the edge of a town ({@link showSpots}) only where nothing can be struck: a town that
   *  did not come out at a show is struck at next. */
  readonly strikesFirst: boolean;
  /** The enemy the seat's wave is out against, struck from another side at the same time; else null. */
  readonly pinned: number | null;
}

/**
 * The best target for the `seat`'s band and the way to it: of an enemy player still in the match (no map-scripted one), a
 * person it sees out in the open or an enemy economy building it believes stands, on the band's land, on
 * {@link fairGround}, or a spot to show itself at ({@link showSpots}), with a way clear of every
 * {@link raidCovers}. Scored by value, more where more people work, less by trip length, at the heart of a
 * base and near the seat's men fallen of late; the highest positive score, ties to the lower entity id.
 * Costs the enemies' people, fighters and believed buildings, the show spots of their alarm houses, and at
 * most {@link RAID_ROUTE_TRIES} route searches.
 */
export function pickRaidTarget(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  seat: number,
  band: RaidBand,
  sight: RaidSight,
  hunt: RaidHunt,
): RaidPick | null {
  const land = terrain.componentOf(terrain.nodeAtClamped(band.at.hx, band.at.hy));
  if (land === NO_COMPONENT) return null;
  const candidates: { entity: Entity; owner: number; at: HalfCellNode; value: number; show: boolean }[] = [];
  for (const owner of enemiesOf(world, seat)) {
    // Owner ruling: a raid hurts a player's production, never a map-scripted seat's camps.
    if (isScriptedEconomySeat(world, owner) || isPlayerDead(world, owner)) continue;
    const pinned = owner === hunt.pinned ? RAID_PINNED_BONUS : 0;
    const crowds = new Map<number, number>();
    const prey = preyOfOwner(world, ctx, seat, owner, sight);
    for (const { at } of prey) crowds.set(crowdKey(at), (crowds.get(crowdKey(at)) ?? 0) + 1);
    for (const { entity, at } of prey) {
      const others = Math.min((crowds.get(crowdKey(at)) ?? 1) - 1, RAID_CROWD_MAX);
      const still = isTravelling(world, entity) ? 0 : RAID_STILL_BONUS;
      const value = RAID_PREY_VALUE + others * RAID_CROWD_BONUS + still + pinned;
      candidates.push({ entity, owner, at, value, show: false });
    }
    for (const { entity, at } of economyBuildingsOf(world, ctx, seat, owner))
      candidates.push({ entity, owner, at, value: RAID_ECONOMY_BUILDING_VALUE + pinned, show: false });
    for (const { at, house, places } of showSpots(terrain, sight.shooters, owner, land)) {
      const about = prey.filter((p) => hexDistance(p.at, at) <= RAID_CROWD_NODES).length;
      const drawn = hunt.side !== null && onSide(band.at, baseOf(world, owner) ?? at, hunt.side, at);
      const value =
        places * RAID_PLACE_VALUE +
        Math.min(about, RAID_CROWD_MAX) * RAID_CROWD_BONUS +
        (drawn ? RAID_SHOW_SIDE_BONUS : 0) +
        pinned;
      candidates.push({ entity: house, owner, at, value, show: true });
    }
  }
  const fallen = fallenOfLate(world, ctx, seat);
  const ranked = candidates
    .flatMap(({ entity, owner, at, value, show }) => {
      const trip = nodeManhattan(band.at, at);
      if (hunt.withinNodes !== null && trip > hunt.withinNodes) return [];
      if (hunt.shunned !== null && nodeManhattan(hunt.shunned, at) <= RAID_CROWD_NODES) return [];
      const grave = fallen.some((f) => nodeManhattan(f, at) <= RAID_FALLEN_RADIUS_NODES);
      const risk = (grave ? RAID_FALLEN_COST : 0) + (!show && atHeart(sight, at) ? RAID_HEART_COST : 0);
      const score = value - Math.floor(trip / RAID_NODES_PER_POINT) - risk;
      return score > 0 ? [{ entity, owner, at, score, show }] : [];
    })
    .sort(
      (a, b) =>
        (hunt.strikesFirst ? Number(a.show) - Number(b.show) : 0) || b.score - a.score || a.entity - b.entity,
    );
  const covers = raidCovers(sight, band.points);
  const closed: HalfCellNode[] = [];
  for (const { entity, owner, at, show } of ranked) {
    if (closed.length >= RAID_ROUTE_TRIES) return null;
    if (terrain.componentOf(terrain.nodeAtClamped(at.hx, at.hy)) !== land) continue;
    if (closed.some((c) => nodeManhattan(c, at) <= RAID_CROWD_NODES)) continue;
    if (!(show ? weaklyGuarded(sight, at, band.points) : fairGround(sight, at, band.points))) continue;
    const way = raidRoute(terrain, band.at, at, covers, baseOf(world, owner), hunt.side);
    if (way !== null && !way.underFire)
      return { target: { hx: at.hx, hy: at.hy, entity, owner }, waypoints: way.waypoints };
    closed.push(at);
  }
  return null;
}

/** Where the seat's soldiers fell in a fight within {@link RAID_FALLEN_TICKS}. */
function fallenOfLate(world: World, ctx: SystemContext, seat: number): HalfCellNode[] {
  const spots: HalfCellNode[] = [];
  for (const { tick, kind, cause, at } of deathRecords(world, seat)) {
    if (at !== undefined && kind === 'soldier' && cause === 'combat' && ctx.tick - tick <= RAID_FALLEN_TICKS)
      spots.push({ hx: at.hx, hy: at.hy });
  }
  return spots;
}

/** A live grown-up with a trade, outside every house: a gatherer, a carrier, a builder, but no fighter, no
 *  scout, who only walks, nor a civilian armed as militia. */
function isOpenWorker(world: World, ctx: SystemContext, e: Entity): boolean {
  if (!world.has(e, Person) || world.has(e, Militia) || (world.tryGet(e, Health)?.hitpoints ?? 0) <= 0)
    return false;
  if (!isAdultSettler(world, e) || world.has(e, Resting)) return false;
  const jobType = personJobOf(world, ctx.content, e);
  return jobType !== null && !isFighterJob(ctx.content, jobType) && !isScoutJob(ctx.content, jobType);
}

/** The buildings of `owner`'s economy ({@link isEconomyBuilding}) `seat` believes stand. */
function economyBuildingsOf(
  world: World,
  ctx: SystemContext,
  seat: number,
  owner: number,
): { readonly entity: Entity; readonly at: HalfCellNode }[] {
  const { seen, remembered } = believedBuildings(world, ctx, seat, owner);
  const found: { entity: Entity; at: HalfCellNode }[] = [];
  for (const entity of seen) {
    if (!isEconomyBuilding(ctx, world.get(entity, Building).buildingType)) continue;
    const at = anchorNodeOf(world, entity);
    if (at !== null) found.push({ entity, at });
  }
  for (const { entity, buildingType, hx, hy } of remembered)
    if (isEconomyBuilding(ctx, buildingType)) found.push({ entity, at: { hx, hy } });
  return found;
}

const economyTypesByContent = new WeakMap<ContentSet, ReadonlySet<number>>();

/** Whether `buildingType` employs a gatherer and is neither headquarters nor a tower or wall. */
function isEconomyBuilding(ctx: SystemContext, buildingType: number): boolean {
  let types = economyTypesByContent.get(ctx.content);
  if (types === undefined) {
    const found = new Set<number>();
    for (const type of contentIndex(ctx.content).buildings.values()) {
      if (combatClassOfType(type) !== 'other') continue;
      if (type.workers.some((w) => jobGatherGoods(ctx, w.jobType).length > 0)) found.add(type.typeId);
    }
    types = found;
    economyTypesByContent.set(ctx.content, types);
  }
  return types.has(buildingType);
}

export function baseOf(world: World, owner: number | null): HalfCellNode | null {
  if (owner === null) return null;
  const start = mapBriefOf(world)?.seats.find((s) => s.player === owner);
  return start === undefined ? null : { hx: start.hx, hy: start.hy };
}

export function nodeOfEntity(world: World, e: Entity): HalfCellNode | null {
  const pos = world.tryGet(e, Position);
  return pos === undefined ? null : nodeOfPosition(pos.x, pos.y);
}

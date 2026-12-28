import { type BuildingType, type ContentSet, hexDistanceBetween } from '@open-northland/data';
import {
  Building,
  playerPlacementTribes,
  UnderConstruction,
  Upgrading,
} from '../../../../components/index.js';
import { upgradedLook } from '../../../../core/content-index/looks.js';
import { contentIndex } from '../../../../core/content-index.js';
import { ONE } from '../../../../core/fixed.js';
import type { Entity, World } from '../../../../ecs/world.js';
import type { HalfCellNode } from '../../../../nav/halfcell.js';
import { hexDistance } from '../../../../nav/halfcell.js';
import { buildingTypeByContentId } from '../../../ai-shared/content-lookup.js';
import { type AttackedSpot, attackedSpots } from '../../../ai-shared/military/approach/attacked-spots.js';
import { anchorNodeOf, firstRingNode } from '../../../ai-shared/node-geometry.js';
import { shelterFireRadius } from '../../../conflict/shelter-fire.js';
import type { SystemContext } from '../../../context.js';
import { upgradeBarred } from '../../../footprint/index.js';
import {
  type HouseKey,
  houseLookOf,
  isTowerType,
  placingHouse,
  shelterCapacityOf,
} from '../../../readviews/index.js';
import { seatBaseOf } from '../../base.js';
import { computerProfileOf } from '../../difficulty.js';
import { MID_GAME_FROM_TICKS } from '../../game-phase.js';
import { seatNation } from '../../herd.js';
import { forecastAttackOrigin } from '../../military/deadline.js';
import { militaryOrdersOf } from '../../strategy/military.js';
import type { SiteSearch } from '../decision.js';
import { enemiesSurround, scheduledTowers, seatFrontLine } from '../ground/front.js';
import { grassBound } from '../ground/grass-reserve.js';
import { seatSpotAcceptor } from '../ground/plots.js';
import { type BuildReach, buildReach } from '../ground/reach.js';
import { baseWalkTest } from '../ground/spot-walk.js';
import type { DefenceWants } from '../order/entries.js';
import { WANTS_TOWER_BUILDING } from '../order/military-line.js';
import { seatDefenceFirst, seatTuning } from '../order/seat-order.js';
import { raisedTower } from './nation-towers.js';
import { towerWish } from './tower-wish.js';
import { type WaysIn, waysIn } from './ways-in.js';

// A tower ring scores the seat's defence from the circles the player sees in defence mode: every
// headquarters, barracks and tower, standing or a site, adds its garrison over the ground its house bow
// covers. What a building does under an alarm is `systems/defence/`.

/** The ground one building defends and how strongly: its defence-mode reach in map points
 *  (`shelterFireRadius`) and the garrison it shelters (`shelterCapacity`), the value it adds over that
 *  ground. */
export interface DefenceCircle {
  readonly hx: number;
  readonly hy: number;
  readonly radius: number;
  readonly value: number;
}

/** The opening ring's wants (owner ruling: the whole village under a minimum defence, the front under a
 *  stronger one). Garrisons in content: headquarters 30, upper tower 15, lower tower and barracks 10. So
 *  every building stands in some defence circle, and a front slot under an upper and a lower tower's, two
 *  upper towers' or the headquarters' own, also at a defensive plan's quarter more. */
export const OPENING_DEFENCE: DefenceWants = { village: 10, front: 24 };

/** How much more defence a ring wants while the seat's defence comes first, in percent (authored): on
 *  mroczny_las a cramped seat's whole settlement sits inside its headquarters' circle, so at the opening
 *  wants it raised no tower before the first scripted wave. The most by which one upper tower still covers
 *  a building of the opening ring. */
export const DEFENCE_FIRST_WANT_PCT = 150;

/** From when a lower tower under its wants is upgraded ahead of a new tower (owner ruling: later in the
 *  game the upgrade goes first): the mid game, when a new tower already rises at the upper tier
 *  (`../supply/direct-tier.ts`). */
export const TOWER_UPGRADE_FIRST_FROM_TICKS = MID_GAME_FROM_TICKS;

/** The defence circle `house` throws from `node`, or null for a type with no defence mode. */
export function defenceCircleOf(
  ctx: SystemContext,
  house: HouseKey,
  node: HalfCellNode,
): DefenceCircle | null {
  const look = houseLookOf(ctx.content, house);
  const value = look === undefined ? 0 : shelterCapacityOf(ctx.content, look.typeId);
  if (value === 0) return null;
  const radius = shelterFireRadius(ctx.content, house, node.hx, node.hy);
  return radius === undefined ? null : { hx: node.hx, hy: node.hy, radius, value };
}

/** The defence circles of `owned` in any construction state, so a site defends in the plan from the
 *  decision that opens it. */
function seatDefenceCircles(world: World, ctx: SystemContext, owned: readonly Entity[]): DefenceCircle[] {
  const circles: DefenceCircle[] = [];
  for (let i = 0; i < owned.length; i++) {
    const e = owned[i] as Entity;
    const node = anchorNodeOf(world, e);
    if (node === null) continue;
    const circle = defenceCircleOf(ctx, world.get(e, Building), node);
    if (circle !== null) circles.push(circle);
  }
  return circles;
}

/** The defence the `circles` sum to over node `(hx, hy)`. */
export function defenceAt(circles: readonly DefenceCircle[], hx: number, hy: number): number {
  let sum = 0;
  for (let i = 0; i < circles.length; i++) {
    const c = circles[i] as DefenceCircle;
    if (hexDistanceBetween(c.hx, c.hy, hx, hy) <= c.radius) sum += c.value;
  }
  return sum;
}

/** `wants` as `player`'s seat holds them: measured by its nation's own tower ({@link towerShare}),
 *  divided by its military orders' `towerWantDivisorPct` and raised by {@link DEFENCE_FIRST_WANT_PCT} while
 *  its defence comes first, rounded up. */
export function seatDefenceWants(
  world: World,
  ctx: SystemContext,
  player: number,
  wants: DefenceWants,
): DefenceWants {
  const divisor = militaryOrdersOf(world, player).towerWantDivisorPct;
  const first = seatDefenceFirst(world, ctx, player) ? DEFENCE_FIRST_WANT_PCT : 100;
  const { own, written } = towerShare(ctx.content, seatNation(world, player));
  const scale = (want: number): number => Math.ceil((want * first * own) / (divisor * written));
  return { village: scale(wants.village), front: scale(wants.front) };
}

/** The garrison of the tower `nation` raises where the wants name theirs ({@link WANTS_TOWER_BUILDING}) and
 *  that of the named one: a building one upper tower satisfies is satisfied by one tower of a nation that
 *  raises another, and a level above the upper one lowers no want. Even for a nation without a sheltering
 *  tower and for content without that tower. */
function towerShare(
  content: ContentSet,
  nation: number | undefined,
): { readonly own: number; readonly written: number } {
  const shelterOf = (tower: BuildingType | undefined): number =>
    tower === undefined ? 0 : shelterCapacityOf(content, tower.typeId);
  const written = shelterOf(buildingTypeByContentId(content, WANTS_TOWER_BUILDING));
  const own = shelterOf(raisedTower(content, nation, WANTS_TOWER_BUILDING));
  return written === 0 || own === 0 ? { own: 1, written: 1 } : { own, written };
}

/** A node a tower ring defends: what it wants there and what it has. */
export interface DefenceTarget {
  readonly node: HalfCellNode;
  readonly want: number;
  readonly has: number;
  readonly front: boolean;
  /** Whether the seat's people keep falling here, which puts it ahead of every other target. */
  readonly attacked: boolean;
}

/** One tower ring decision's view of the seat's defence. */
export interface TowerPlan {
  readonly circles: readonly DefenceCircle[];
  /** Every node of the front's band, at its want or not. */
  readonly front: readonly HalfCellNode[];
  /** The targets under their want, the ones an attack is likeliest at first ({@link towerPlan}). */
  readonly short: readonly DefenceTarget[];
  readonly reach: BuildReach;
  /** Where the enemies come in, or null while no road by land is known or the attacks are scripted. */
  readonly ways: WaysIn | null;
  /** How many towers the seat wants, or null for no limit. */
  readonly wish: number | null;
}

/** How far a hex circle's nodes reach in Manhattan steps, in percent of its radius: a circle of radius
 *  `r` spans `r` rows and, `r` rows out, half as many columns more. */
const HEX_MANHATTAN_SPAN_PCT = 150;

/** An entry of at least this share of the likeliest one's danger is a front of its own, in percent
 *  (authored): the enemy may choose either of two about equal roads, on wyspa_egejska round the lake. */
const FRONT_ENTRY_PCT = 50;

/**
 * The seat's defence against `wants` ({@link seatDefenceWants}): the front's band wants `front`, every
 * other building `village`. The band holds the places the enemies' roads come in by ({@link waysIn}) within
 * the seat's build reach and the buildings beyond them. While enemies come from several sides only the
 * likeliest place is a target, at `village`; the others draw the village's towers to their side. Against
 * scripted attacks, with no road by land, or for a seat that does not `guardsRoads` (`../../difficulty.ts`),
 * the band holds the slots of the seat's straight front line
 * ({@link seatFrontLine}) spaced one tower circle apart and the buildings beyond it, and while the seat's
 * defence comes first every building facing its forecast attacks ({@link facingBuildings}). A spot the
 * seat's people keep falling on ({@link attackedSpots}) wants a tower more than its ground would. A building
 * with a defence circle of its own is no target. A target at its want gets no tower, so towers never clump.
 * The short targets come the attacked spots first, then the front (owner ruling: the towers where an attack
 * is most obvious matter most), then lowest covered share first, then the nearest to where the enemies come
 * in, then in offer order: the likeliest entry or the slot straight ahead first, the buildings by ascending
 * id or, facing an attack, nearest the base. A seat that does not `guardsRoads` knows no attacked spot and
 * takes the lowest covered share before the front.
 * A seat with forecast attacks raises no more towers, sites included, than {@link scheduledTowers} wants
 * by now (owner ruling: the towers finish a bit before each wave), and any other hard seat no more than its plan
 * and the attack it has to expect ask for ({@link towerWish}): it is then short of nothing.
 */
export function towerPlan(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  coverage: TowerWants,
): TowerPlan | null {
  const scan = towerScan(world, ctx, player, owned, coverage);
  if (scan === null) return null;
  const { circles, reach, ways, wish } = scan;
  const { guardsRoads } = computerProfileOf(world, player);
  const front: HalfCellNode[] = [];
  const scored: { target: DefenceTarget; exposure: number; order: number }[] = [];
  for (const target of scan.targets) {
    const { node } = target;
    if (target.front) front.push(node);
    if (target.has >= target.want) continue;
    scored.push({ target, exposure: ways?.exposure(node.hx, node.hy) ?? 0, order: scored.length });
  }
  scored.sort(
    (a, b) =>
      Number(b.target.attacked) - Number(a.target.attacked) ||
      (guardsRoads ? Number(b.target.front) - Number(a.target.front) : 0) ||
      a.target.has * b.target.want - b.target.has * a.target.want ||
      Number(b.target.front) - Number(a.target.front) ||
      a.exposure - b.exposure ||
      a.order - b.order,
  );
  return { circles, front, short: scored.map((s) => s.target), reach, ways, wish };
}

/** Whether {@link towerPlan} would find no short target, stopping at the first one. */
export function towerRingStands(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  coverage: TowerWants,
): boolean {
  const scan = towerScan(world, ctx, player, owned, coverage);
  if (scan === null) return true;
  for (const target of scan.targets) if (target.has < target.want) return false;
  return true;
}

/** How many towers `player`'s seat wants, sites included, or null for no limit. */
export function towersWanted(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
): number | null {
  const coverage = { wants: OPENING_DEFENCE, building: RING_TOWER_ID };
  return towerScan(world, ctx, player, owned, coverage)?.wish ?? null;
}

/** The tower the seat's rings raise (`../order/military-line.ts`). */
const RING_TOWER_ID = 'tower_00';

type TowerWants = { readonly wants: DefenceWants; readonly building: string };

/** {@link towerPlan}'s inputs, its targets offered lazily in offer order, at their want or not. */
function towerScan(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  coverage: TowerWants,
):
  | (Pick<TowerPlan, 'circles' | 'reach' | 'ways' | 'wish'> & { readonly targets: Iterable<DefenceTarget> })
  | null {
  const base = seatBaseOf(world, ctx, player);
  const anchor = base === null ? null : anchorNodeOf(world, base);
  if (anchor === null) return null;
  const ground = scanGround(world, ctx, player, owned, anchor, coverage.building);
  const { circles, reach, ways } = ground;
  const wish = scheduledTowers(world, ctx, player) ?? ground.wish;
  const capped = wish !== null && countTowers(world, ctx, owned) >= wish;
  const targets = capped ? [] : defenceTargets(world, ctx, player, owned, coverage, anchor, ground);
  return { circles, reach, ways, wish, targets };
}

/** One seat's defence circles, build reach, ways in and attacked spots, kept while the world and the list
 *  they were read from stand: a decision asks once per tower entry of its order. Derived read-state, never
 *  hashed. */
interface ScanGround {
  readonly version: number;
  readonly owned: readonly Entity[];
  readonly content: SystemContext['content'];
  /** The ring's tower, and the radius and garrison of its circle, 0 with none. */
  readonly building: string;
  readonly spacing: number;
  readonly garrison: number;
  readonly circles: readonly DefenceCircle[];
  readonly reach: BuildReach;
  readonly ways: WaysIn | null;
  readonly attacked: readonly AttackedSpot[];
  /** How many towers the seat wants, or null for no limit ({@link towerWish}, and one more for each spot
   *  attacked again and again). */
  readonly wish: number | null;
}

const scanGrounds = new WeakMap<World, Map<number, ScanGround>>();

function scanGround(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  anchor: HalfCellNode,
  building: string,
): ScanGround {
  let bySeat = scanGrounds.get(world);
  if (bySeat === undefined) {
    bySeat = new Map();
    scanGrounds.set(world, bySeat);
  }
  const held = bySeat.get(player);
  // Any mutation drops it, so the base's anchor and the seat's reach stand with the version.
  if (
    held !== undefined &&
    held.version === world.mutationVersion &&
    held.owned === owned &&
    held.content === ctx.content &&
    held.building === building
  )
    return held;
  const tower = buildingTypeByContentId(ctx.content, building);
  const tribe = playerPlacementTribes(world, player)?.[0];
  const circle =
    tower === undefined || tribe === undefined
      ? null
      : defenceCircleOf(ctx, placingHouse(ctx.content, tower.typeId, tribe), anchor);
  const spacing = circle?.radius ?? 0;
  const reach = buildReach(world, owned, anchor, seatTuning(world, player).reachNodes);
  const { terrain } = ctx;
  const guards = spacing > 0 && computerProfileOf(world, player).guardsRoads;
  const roads = guards && terrain !== undefined && forecastAttackOrigin(world, ctx, player) === null;
  const ways = roads
    ? waysIn(world, ctx, terrain, player, anchor, townHouses(world, ctx, owned), spacing, reach)
    : null;
  const near = (node: HalfCellNode): boolean => reach.meets(node, Math.floor(spacing / 2));
  const attacked = guards ? attackedSpots(world, ctx, player, near) : [];
  const wish = towerWish(world, ctx, player, ways?.entries ?? [], near);
  const ground: ScanGround = {
    version: world.mutationVersion,
    owned,
    content: ctx.content,
    building,
    spacing,
    garrison: circle?.value ?? 0,
    circles: seatDefenceCircles(world, ctx, owned),
    reach,
    ways,
    attacked,
    wish: wish === null ? null : wish + attacked.length,
  };
  bySeat.set(player, ground);
  return ground;
}

/** The anchors of the seat's buildings but its towers: what the ring stands around. */
function townHouses(world: World, ctx: SystemContext, owned: readonly Entity[]): HalfCellNode[] {
  const nodes: HalfCellNode[] = [];
  for (const e of owned) {
    const node = isTower(world, ctx, e) ? null : anchorNodeOf(world, e);
    if (node !== null) nodes.push(node);
  }
  return nodes;
}

function* defenceTargets(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  coverage: TowerWants,
  anchor: HalfCellNode,
  { circles, reach, ways, attacked, spacing, garrison }: ScanGround,
): Generator<DefenceTarget> {
  const { wants } = coverage;
  const target = (node: HalfCellNode, front: boolean): DefenceTarget => ({
    node,
    want: front ? wants.front : wants.village,
    has: defenceAt(circles, node.hx, node.hy),
    front,
    attacked: false,
  });
  const span = Math.ceil((spacing * HEX_MANHATTAN_SPAN_PCT) / 100);
  // A slot off the map or out of every building's reach is no work the ring could do.
  const inReach = (slot: HalfCellNode): boolean =>
    ctx.terrain?.inBounds(slot.hx, slot.hy) === true && reach.meets(slot, span);
  const line = ways === null ? seatFrontLine(world, ctx, player, owned) : null;
  const oneFront = ways !== null && !enemiesSurround(world, player, anchor);
  const likeliest = ways?.entries[0]?.weight ?? 0;
  const fronts = (ways?.entries ?? []).filter(
    ({ weight }) => oneFront && weight * 100 >= likeliest * FRONT_ENTRY_PCT,
  );
  const beyond = (node: HalfCellNode): boolean =>
    ways === null ? (line?.beyond(node.hx, node.hy) ?? false) : oneFront && ways.beyond(node.hx, node.hy);
  for (const { node } of attacked) {
    const atFront = fronts.some((entry) => hexDistance(entry.node, node) <= spacing) || beyond(node);
    const { want, ...rest } = target(node, atFront);
    yield { ...rest, want: want + garrison, front: true, attacked: true };
  }
  for (const { node } of oneFront ? fronts : (ways?.entries.slice(0, 1) ?? []))
    if (inReach(node)) yield target(node, oneFront);
  if (line !== null && spacing > 0)
    for (const slot of line.slots(spacing, 1)) if (inReach(slot)) yield target(slot, true);
  const facing = new Set(facingBuildings(world, ctx, player, owned, anchor));
  for (const e of facing.size === 0 ? owned : [...facing, ...owned.filter((o) => !facing.has(o))]) {
    const node = anchorNodeOf(world, e);
    if (node === null || defenceCircleOf(ctx, world.get(e, Building), node) !== null) continue;
    yield target(node, facing.has(e) || beyond(node));
  }
}

function countTowers(world: World, ctx: SystemContext, owned: readonly Entity[]): number {
  return owned.filter((e) => isTower(world, ctx, e)).length;
}

function isTower(world: World, ctx: SystemContext, e: Entity): boolean {
  const type = contentIndex(ctx.content).buildings.get(world.get(e, Building).buildingType);
  return type !== undefined && isTowerType(type);
}

/**
 * While the seat's defence comes first, the buildings facing where its forecast scripted attacks set out
 * ({@link forecastAttackOrigin}, owner ruling: on a map whose waves come from one side, the towers stand
 * on that side): those no farther from it than the base, nearest the base first (ascending id on a tie),
 * so the towers stand between the attack and the heart of the settlement. None for an even ring.
 */
function facingBuildings(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  baseNode: HalfCellNode,
): Entity[] {
  if (!seatDefenceFirst(world, ctx, player)) return [];
  const origin = forecastAttackOrigin(world, ctx, player);
  if (origin === null) return [];
  const reach = hexDistance(baseNode, origin);
  const facing: { e: Entity; fromBase: number }[] = [];
  for (const e of owned) {
    const node = anchorNodeOf(world, e);
    if (node === null || hexDistance(node, origin) > reach) continue;
    facing.push({ e, fromBase: hexDistance(node, baseNode) });
  }
  facing.sort((a, b) => a.fromBase - b.fromBase || a.e - b.e);
  return facing.map((f) => f.e);
}

/** What a circle of `value` over `(hx, hy)` within `radius` adds toward the plan's short targets: each
 *  target takes up to what it still lacks. */
export function defenceGain(plan: TowerPlan, hx: number, hy: number, radius: number, value: number): number {
  let gain = 0;
  for (const t of plan.short) {
    if (hexDistanceBetween(hx, hy, t.node.hx, t.node.hy) <= radius) gain += Math.min(value, t.want - t.has);
  }
  return gain;
}

/** How far from a short target, in percent of the tower's radius, the ring's candidate centres stand
 *  (authored): halfway out, so a centre still covers its target with room to reach its neighbours. */
const CANDIDATE_OFFSET_PCT = 50;

/** How near another defence building a new tower may stand at least, in percent of its radius (authored):
 *  half, so two towers holding a front overlap over most of it without standing side by side. On
 *  krwawa_rzeka a front slot wanting a second tower got it 6 map points from the first. */
export const TOWER_APART_PCT = 50;

/** How far around a candidate centre a tower spot is looked for, in percent of the tower's radius
 *  (authored): a quarter, so neighbouring centres' searches barely overlap. */
const CANDIDATE_SPREAD_PCT = 25;

/**
 * The spot of the next tower of `type`, or null when no short target has one: for each short target in
 * plan order, the candidate centres around it (the target and six points halfway to its circle's edge)
 * by the defence they add ({@link defenceGain}), on a tie the nearest to where the enemies come in first, or
 * with no road known the farthest from the base, so the ring stands at the settlement's edge. The first
 * legal node near a centre wins that still covers the target and stands {@link TOWER_APART_PCT} of a radius
 * from every defence building.
 * With `reserveGrass` it looks off the grass around every centre of a target first, and it takes only a
 * spot a fair walk from the base door, as `placementSpot` does.
 */
export function towerSpot(search: SiteSearch, plan: TowerPlan, type: BuildingType): HalfCellNode | null {
  const { world, ctx, terrain, player, tribe } = search;
  const base = seatBaseOf(world, ctx, player);
  const baseNode = base === null ? null : anchorNodeOf(world, base);
  if (baseNode === null) return null;
  const acceptor = seatSpotAcceptor(world, ctx, terrain, player, type.typeId, tribe);
  const walkable = baseWalkTest(world, ctx, terrain, player);
  const spareGrass = search.reserveGrass && !grassBound(ctx.content, type, tribe);
  for (const target of plan.short) {
    const circle = defenceCircleOf(ctx, placingHouse(ctx.content, type.typeId, tribe), target.node);
    if (circle === null) return null;
    const { radius, value } = circle;
    const offset = Math.floor((radius * CANDIDATE_OFFSET_PCT) / 100);
    const spread = Math.max(1, Math.floor((radius * CANDIDATE_SPREAD_PCT) / 100));
    const apart = Math.floor((radius * TOWER_APART_PCT) / 100);
    const { hx, hy } = target.node;
    const half = Math.floor(offset / 2);
    const centres = [
      { hx, hy },
      { hx: hx + offset, hy },
      { hx: hx - offset, hy },
      { hx: hx + half, hy: hy - offset },
      { hx: hx - half, hy: hy - offset },
      { hx: hx + half, hy: hy + offset },
      { hx: hx - half, hy: hy + offset },
    ]
      .filter((c) => terrain.inBounds(c.hx, c.hy))
      .map((c, i) => ({
        c,
        i,
        gain: defenceGain(plan, c.hx, c.hy, radius, value),
        behind: plan.ways?.exposure(c.hx, c.hy) ?? -hexDistance(c, baseNode),
      }))
      .sort((a, b) => b.gain - a.gain || a.behind - b.behind || a.i - b.i);
    // A tower guards the land it stands on: one across the water covers nothing of the target's.
    const land = terrain.componentOf(terrain.nodeAtClamped(hx, hy));
    const nearCentre = (c: HalfCellNode, offGrass: boolean): HalfCellNode | null => {
      const reach = plan.reach.around(c, spread);
      const accept = acceptor.around(search.underFire(), c, spread, offGrass);
      return firstRingNode(c.hx, c.hy, spread, (x, y) => {
        if (hexDistanceBetween(x, y, hx, hy) > radius) return false;
        if (!terrain.inBounds(x, y) || terrain.componentOf(terrain.nodeAt(x, y)) !== land) return false;
        if (plan.circles.some((d) => hexDistanceBetween(d.hx, d.hy, x, y) < apart)) return false;
        if (!reach.contains(x, y)) return false;
        return accept(x, y) && (walkable === null || walkable(x, y));
      });
    };
    for (const offGrass of spareGrass ? [true, false] : [false]) {
      for (const { c } of centres) {
        const spot = nearCentre(c, offGrass);
        if (spot !== null) return spot;
      }
    }
  }
  return null;
}

/**
 * The standing lower tower a short ring upgrades ahead of a new tower (owner ruling: later in the game the
 * upgrade goes first), or null: from {@link TOWER_UPGRADE_FIRST_FROM_TICKS}, a finished tower whose
 * upgrade lifts a short target, the one adding most first, else one whose circle reaches the front's band;
 * ascending id on a tie. `upper` is the tier it rises to.
 */
export function towerToUpgrade(
  world: World,
  ctx: SystemContext,
  owned: readonly Entity[],
  plan: TowerPlan,
  upper: BuildingType,
): Entity | null {
  if (ctx.tick < TOWER_UPGRADE_FIRST_FROM_TICKS || plan.short.length === 0) return null;
  const index = contentIndex(ctx.content);
  let best: Entity | null = null;
  let bestGain = 0;
  for (const e of owned) {
    const building = world.get(e, Building);
    if (building.built < ONE || world.has(e, UnderConstruction) || world.has(e, Upgrading)) continue;
    const type = index.buildings.get(building.buildingType);
    if (type?.upgradeTarget !== upper.typeId || !isTowerType(type) || upgradeBarred(world, ctx, e)) continue;
    const node = anchorNodeOf(world, e);
    if (node === null) continue;
    const look = houseLookOf(ctx.content, building);
    const raised = look === undefined ? undefined : upgradedLook(index.looks, look, upper.typeId);
    const now = defenceCircleOf(ctx, building, node);
    const next = raised === undefined ? null : defenceCircleOf(ctx, { look: raised.id }, node);
    if (now === null || next === null || next.value <= now.value) continue;
    const lifts = defenceGain(plan, node.hx, node.hy, next.radius, next.value - now.value);
    // A front tower whose band already holds its want still goes up before a new tower elsewhere, ranked
    // under every upgrade that lifts a short target.
    const atFront = plan.front.some((f) => hexDistanceBetween(node.hx, node.hy, f.hx, f.hy) <= now.radius);
    const gain = lifts > 0 ? lifts + 1 : atFront ? 1 : 0;
    if (gain > bestGain) {
      best = e;
      bestGain = gain;
    }
  }
  return best;
}

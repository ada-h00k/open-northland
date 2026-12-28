import { hexDistanceBetween } from '@open-northland/data';
import {
  aiControlEntity,
  ComputerIntel,
  ComputerStrategy,
  diplomacyStance,
  Engagement,
  mapBriefOf,
  Settler,
} from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import { TICKS_PER_SECOND } from '../../../../core/loop.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../../nav/terrain/index.js';
import { computerProfileOf } from '../../../computer-player/difficulty.js';
import type { SystemContext } from '../../../context.js';
import { interactionCell } from '../../../settlers/targets/index.js';
import { hexNodeDistance } from '../../../spatial/metric.js';
import { entityNode } from '../../../spatial/nodes.js';
import { anchorNodeOf } from '../../node-geometry.js';
import { isBuilt } from '../../seat-roster.js';
import { type EnemyBody, enemyBodies, nodesBefore } from '../approach/enemy-bodies.js';
import { joinsBand, onErrand } from '../errand.js';
import { LIGHT_RAID_MEN } from './alarm.js';
import { garrisonSlots, type PostOrders, postedMen, postOfMan } from './posts.js';
import type { Raider } from './threat.js';
import { COVERED_NODES, towersOnTheWay } from './tower-watch.js';

// The garrison of a hard computer seat (owner ruling: by default nobody or one archer on a tower, and once an
// attack is seen coming as many as the seat has, on the towers it will meet, before it hits). An archer on a
// tower is worth two on the ground and an empty tower falls to a pair of men, but a posted man marches with
// no wave: so the archers stay with the army until an enemy walks in, and come out once he is gone.

/** How far ahead on its road a body meets a tower for the crew to go in, and for it to stay in, in hex nodes
 *  (authored): the first lets an archer cross a grown town ahead of the enemy, the wider second keeps a body
 *  that paces the rim from sending the men out and back. */
const CREW_GOES_IN_NODES = 48;
const CREW_STAYS_NODES = 60;

/** How much of its road an army has left to a tower beyond an archer's own walk there when he sets out for it, in
 *  hex nodes (authored): some twenty seconds in hand, however far from the tower he waits. */
const HEAD_START_NODES = 30;

/** How near a tower a man of a body stands for the body to have met it whatever its road, in hex nodes (authored):
 *  a posted bow's reach and a few steps. An army gathers for minutes beside a town before it comes on. */
const BESIDE_NODES = 32;

/** How many men of a raid, {@link LIGHT_RAID_MEN} at most, one archer answers (authored): a raid empties no field,
 *  and a posted archer is worth two on the ground. */
const RAIDERS_PER_ARCHER = 2;

/** The crew an army feels (authored: the lower tower full). The first tower it meets gets as many before the next
 *  gets a man: two in each of three towers held none of them (observed). */
const CREW_THAT_HURTS = 5;

/** By how many hex nodes an archer has to be nearer the tower's door than any enemy in sight to set out for it
 *  (authored): his way then crosses none of theirs, and he is inside before they stand at the door. */
const AHEAD_OF_ENEMY_NODES = 4;

/** From how far off every enemy in sight a tower's crew leaves although the town is still attacked, in hex nodes:
 *  past where an army has it manned. The bodies of a fight break up and close again, and a crew that left a
 *  nearer one went out and back every ten seconds (observed). */
const OUT_OF_FIGHT_NODES = CREW_STAYS_NODES + COVERED_NODES;

/** How long after the seat last saw an enemy about its town the crews stay in (authored): a body that steps
 *  out of sight behind a wood is still coming. */
const LAST_SEEN_TICKS = 30 * TICKS_PER_SECOND;

/** How long before a forecast scripted attack the crews go in (authored): time to cross the town. */
const FORECAST_LEAD_TICKS = 90 * TICKS_PER_SECOND;

/** One archer in this many keeps watch on a tower while no enemy is seen (authored), so a seat of few archers
 *  keeps them with its army. */
const ARCHERS_PER_WATCHMAN = 4;

/** A standing tower: its posts and the men each kind takes, its door, and the men who hold it or walk to it. */
interface Post {
  readonly tower: Entity;
  readonly at: HalfCellNode;
  readonly door: NodeId;
  readonly slots: ReadonlyMap<number, number>;
  readonly room: number;
  readonly crew: Entity[];
  /** How far the nearest enemy in sight stands from the door, in hex nodes. */
  readonly enemyAway: number;
}

/** Whether `player` keeps its archers with the army and mans its towers as attacks come: a computer seat that
 *  `guardsRoads` (`../../../computer-player/difficulty.ts`). */
export function keepsMobileGarrison(world: World, player: number): boolean {
  return aiControlEntity(world, player) !== null && computerProfileOf(world, player).guardsRoads;
}

/**
 * The posts of `player`'s towers among `owned` as the attack in sight asks for. The archers of `ready` go to
 * the towers each body of the `raiders` meets on its road to the base, the first met first, up to
 * {@link CREW_THAT_HURTS} each and with more archers as many as those hold, or against a mere raid a man for
 * every {@link RAIDERS_PER_ARCHER}, as long as they get inside ahead of the enemy. Against more than a raid
 * those on their way somewhere by the seat's own order are called in too, and the archers `inAction` in the
 * field, who on those terms have no enemy at arm's length. With none left, the men of towers no body meets move
 * there, and those of a tower met later with no larger a crew. Once no enemy is about, all but a watch come out.
 */
export function mobileGarrisonOrders(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  owned: readonly Entity[],
  ready: readonly Entity[],
  inAction: readonly Entity[],
  raiders: readonly Raider[],
): PostOrders {
  const commands: PlayerCommand[] = [];
  const claimed = new Set<Entity>();
  const posts = towerPosts(world, ctx, terrain, owned, raiders);
  if (posts.length === 0) return { commands, claimed };

  const meetings = meetingsOf(posts, enemyBodies(world, terrain, player, raiders));
  const inFight = new Set(meetings.map(({ post }) => post));
  const forecast = attackForecast(world, player);
  const alarmed = forecast || meetings.length > 0;
  const free = ready.filter((e) => !onErrand(world, e));
  const spare = alarmed ? posts.filter((post) => !inFight.has(post)) : [];

  /** Bring the crew of `post` up to `men`, from the archers of `band` first and then from the `donors`, but for
   *  those with less than `least` hex nodes to walk there, who can wait. A donor an army meets too gives its men
   *  only to a crew no smaller than its own, which outgrows it with the first of them, so no two towers trade
   *  men back and forth. */
  const fill = (
    post: Post,
    men: number,
    band: readonly Entity[] = free,
    least = 0,
    donors: readonly Post[] = spare,
  ): void => {
    while (post.crew.length < Math.min(men, post.room)) {
      const unclaimed = band.filter((e) => !claimed.has(e));
      const from = (e: Entity): NodeId => entityNode(world, terrain, e);
      let man = nearestArcher(world, ctx, terrain, post, unclaimed, from, least);
      if (man === null) {
        const giving = donors.filter(
          (other) => other !== post && (!inFight.has(other) || other.crew.length <= post.crew.length),
        );
        const doors = new Map(
          giving.flatMap(({ crew, door }) =>
            crew.flatMap((e): [Entity, NodeId][] =>
              claimed.has(e) || world.has(e, Engagement) ? [] : [[e, door]],
            ),
          ),
        );
        const doorOf = (e: Entity): NodeId => doors.get(e) ?? post.door;
        man = nearestArcher(world, ctx, terrain, post, [...doors.keys()], doorOf, least);
        const left = man;
        if (left !== null) {
          commands.push({ kind: 'unassignWorker', entity: left });
          for (const { crew } of giving) if (crew.includes(left)) crew.splice(crew.indexOf(left), 1);
        }
      }
      const jobType = man === null ? null : world.get(man, Settler).jobType;
      if (man === null || jobType === null) return;
      claimed.add(man);
      post.crew.push(man);
      commands.push({ kind: 'assignWorker', entity: man, building: post.tower, jobPriority: [jobType] });
    }
  };

  const towers = posts.map(({ tower }) => tower);
  const ranked = towersOnTheWay(world, ctx, terrain, player, towers).flatMap(
    (tower) => posts.find((post) => post.tower === tower) ?? [],
  );
  const archers = posts.reduce((sum, { crew }) => sum + crew.length, archersAmong(world, ctx, posts, free));
  const watchmen = Math.ceil(archers / ARCHERS_PER_WATCHMAN);
  // A watchman already up stays on one tower more, so an archer more or less sends nobody in and out.
  const watched = new Set(ranked.slice(0, watchmen + 1));
  /** Send the crew of `post` out but for a watchman, unless an enemy is about it; nobody moved already or in a
   *  fight. */
  const standDown = (post: Post): void => {
    if (post.enemyAway <= OUT_OF_FIGHT_NODES) return;
    for (const man of post.crew.slice(watched.has(post) ? 1 : 0)) {
      if (claimed.has(man) || world.has(man, Engagement)) continue;
      commands.push({ kind: 'unassignWorker', entity: man });
    }
  };

  const everyArcher = [...ready.filter((e) => joinsBand(world, e)), ...inAction].sort((a, b) => a - b);
  const menAt = new Map<Post, number>();
  for (const { post, body } of meetings) menAt.set(post, (menAt.get(post) ?? 0) + body.men.length);
  // Several bands at one tower are an army to it.
  const raided = ({ post }: Meeting): boolean => (menAt.get(post) ?? 0) <= LIGHT_RAID_MEN;
  const byArmy = meetings.filter((meeting) => !raided(meeting));
  const donors = [...spare, ...byArmy.map(({ post }) => post)];
  for (const most of [CREW_THAT_HURTS, Number.POSITIVE_INFINITY]) {
    for (const { post, ahead, onRoad } of byArmy) {
      const early = ahead > CREW_GOES_IN_NODES;
      if (early && !onRoad) continue;
      fill(
        post,
        most,
        everyArcher,
        early ? ahead - HEAD_START_NODES : 0,
        most === CREW_THAT_HURTS ? donors : spare,
      );
    }
  }
  const wanted = new Map<EnemyBody, number>();
  for (const { post, body, ahead } of meetings.filter(raided)) {
    if (ahead > CREW_GOES_IN_NODES) continue;
    const men = wanted.get(body) ?? Math.ceil(body.men.length / RAIDERS_PER_ARCHER);
    fill(post, men);
    wanted.set(body, men - post.crew.length);
  }
  if (forecast) for (const post of ranked) fill(post, post.room);
  if (alarmed) {
    if (!forecast) for (const post of spare) standDown(post);
    return { commands, claimed };
  }
  if (enemySeenLately(world, ctx, player, posts)) return { commands, claimed };
  for (const post of ranked.slice(0, watchmen)) fill(post, 1);
  for (const post of posts) standDown(post);
  return { commands, claimed };
}

function isRaid({ men }: EnemyBody): boolean {
  return men.length <= LIGHT_RAID_MEN;
}

/** The standing towers of `owned` with a fighter's post. */
function towerPosts(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  owned: readonly Entity[],
  raiders: readonly Raider[],
): Post[] {
  const posts: Post[] = [];
  for (const tower of owned) {
    if (!isBuilt(world, tower)) continue;
    const slots = garrisonSlots(world, ctx, tower);
    const at = anchorNodeOf(world, tower);
    if (slots.size === 0 || at === null) continue;
    const door = interactionCell(world, ctx, terrain, tower);
    let enemyAway = Number.POSITIVE_INFINITY;
    for (const { x, y } of raiders)
      enemyAway = Math.min(enemyAway, hexNodeDistance(terrain, terrain.nodeAt(x, y), door));
    posts.push({
      tower,
      at,
      door,
      slots,
      room: [...slots.values()].reduce((sum, count) => sum + count, 0),
      crew: [...postedMen(world, ctx, tower).values()].flat(),
      enemyAway,
    });
  }
  return posts;
}

/** A tower a body of the enemy meets, how many hex nodes it walks before, and whether it lies on its road. */
interface Meeting {
  readonly body: EnemyBody;
  readonly post: Post;
  readonly ahead: number;
  readonly onRoad: boolean;
}

/**
 * Every meeting of `bodies` and `posts` within {@link CREW_STAYS_NODES}, an army's as far as its road is
 * followed: first the towers on a body's road to the base, the soonest first, one a man of it stands by
 * ({@link BESIDE_NODES}) being met already, then the others as near to an army, since it may turn on any house
 * of the town (observed: it goes for the nearest).
 */
function meetingsOf(posts: readonly Post[], bodies: readonly EnemyBody[]): Meeting[] {
  const meetings: Meeting[] = [];
  for (const body of bodies) {
    for (const post of posts) {
      const beside = body.men.some(
        ({ x, y }) => hexDistanceBetween(x, y, post.at.hx, post.at.hy) <= BESIDE_NODES,
      );
      const byRoad = beside ? 0 : nodesBefore(body.road, post.at, COVERED_NODES);
      const onRoad = byRoad !== null && (byRoad <= CREW_STAYS_NODES || !isRaid(body));
      if (!onRoad && isRaid(body)) continue;
      const ahead = onRoad ? byRoad : body.awayFrom(post.at) - COVERED_NODES;
      if (onRoad || ahead <= CREW_STAYS_NODES) meetings.push({ body, post, ahead, onRoad });
    }
  }
  return meetings.sort(
    (a, b) => Number(b.onRoad) - Number(a.onRoad) || a.ahead - b.ahead || a.post.tower - b.post.tower,
  );
}

/** The man of `men`, each standing at `from`, nearest the door of `post` of those at least `least` hex nodes off
 *  it, whose kind it has a place for and who gets inside ahead of every enemy in sight; the first listed on a
 *  tie, or null. */
function nearestArcher(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  post: Post,
  men: readonly Entity[],
  from: (e: Entity) => NodeId,
  least: number,
): Entity | null {
  const land = terrain.componentOf(post.door);
  let best: Entity | null = null;
  let nearest = post.enemyAway - AHEAD_OF_ENEMY_NODES;
  for (const e of men) {
    const at = from(e);
    if (terrain.componentOf(at) !== land) continue;
    const away = hexNodeDistance(terrain, at, post.door);
    if (away < least || away >= nearest || !hasPlaceFor(world, ctx, post, e)) continue;
    best = e;
    nearest = away;
  }
  return best;
}

/** Whether a post of the tower takes `e` beside the crew it has. */
function hasPlaceFor(world: World, ctx: SystemContext, { tower, slots, crew }: Post, e: Entity): boolean {
  const kind = postOfMan(world, ctx, tower, e);
  const places = kind === undefined ? 0 : (slots.get(kind) ?? 0);
  return places > 0 && crew.filter((man) => postOfMan(world, ctx, tower, man) === kind).length < places;
}

/** How many of `men` some tower has a post for. */
function archersAmong(
  world: World,
  ctx: SystemContext,
  posts: readonly Post[],
  men: readonly Entity[],
): number {
  return men.filter((e) => posts.some(({ tower }) => postOfMan(world, ctx, tower, e) !== undefined)).length;
}

/** Whether the seat's last posture review found a scripted attack due within {@link FORECAST_LEAD_TICKS}. */
function attackForecast(world: World, player: number): boolean {
  const carrier = aiControlEntity(world, player);
  const threatIn =
    carrier === null ? undefined : world.tryGet(carrier, ComputerStrategy)?.military?.threatInTicks;
  return threatIn !== undefined && threatIn !== null && threatIn <= FORECAST_LEAD_TICKS;
}

/** Whether the seat saw an enemy's fighters about its towers within {@link LAST_SEEN_TICKS}, by the zone its
 *  memory last had most of them in. */
function enemySeenLately(world: World, ctx: SystemContext, player: number, posts: readonly Post[]): boolean {
  const carrier = aiControlEntity(world, player);
  const forces = carrier === null ? undefined : world.tryGet(carrier, ComputerIntel)?.forces;
  const brief = mapBriefOf(world);
  if (forces === undefined || brief === null) return false;
  const { zonesWide, zoneNodes } = brief;
  const half = Math.floor(zoneNodes / 2);
  return forces.some(({ player: other, lastSeenAt, lastZone }) => {
    if (ctx.tick - lastSeenAt > LAST_SEEN_TICKS || diplomacyStance(world, player, other) !== 'enemy')
      return false;
    const centre = {
      hx: (lastZone % zonesWide) * zoneNodes + half,
      hy: Math.floor(lastZone / zonesWide) * zoneNodes + half,
    };
    return posts.some(({ at }) => hexDistance(at, centre) <= CREW_STAYS_NODES + half);
  });
}

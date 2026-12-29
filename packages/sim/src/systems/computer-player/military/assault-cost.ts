import type { ContentSet } from '@open-northland/data';
import {
  Building,
  Health,
  NEVER_SEEN,
  Position,
  playerCombatLedger,
  Settler,
  Vehicle,
} from '../../../components/index.js';
import { TICKS_PER_MINUTE, TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../nav/halfcell.js';
import { everySettlerOf } from '../../ai-shared/home-roster.js';
import { threatWatchNodes } from '../../ai-shared/military/defence/index.js';
import { anchorCentroid, anchorNodeOf } from '../../ai-shared/node-geometry.js';
import { isBuilt } from '../../ai-shared/seat-roster.js';
import { SHELTER_SHOT_PERIOD_TICKS } from '../../conflict/shelter-fire.js';
import { armedWith, vehicleWeapon } from '../../conflict/weapons.js';
import type { SystemContext } from '../../context.js';
import {
  buildingCombatClass,
  houseBow,
  houseHitpointsOf,
  houseNationOf,
  placingHouse,
  shelterCapacityOf,
  sheltersOnAlarm,
} from '../../readviews/index.js';
import { playerSeesEntity } from '../../vision/gates.js';
import type { Share } from '../difficulty.js';
import { minutesToTicks } from '../game-phase.js';
import { believedBuildings, rememberedBuildings, rememberedFighterPeak } from '../knowledge/intel/index.js';
import { peaceDeadlineTick } from './deadline.js';
import { knownDefendingPoints, ownArmyPoints } from './enemy-strength.js';
import { COUNTED_ONCE, meanBodyDamage, postedBowRate, razeRate, unitPoints } from './points.js';

// What storming a town costs a wave. Its soldiers fight by the square law the points are made for
// (`points.ts`), all of its houses in reach shooting on meanwhile, and then the houses fall one after another. So
// forty men die to the last where sixty raze the town and bring most of their number home. Rates are a minute's
// damage. Approximation: the town's people fill its shelters evenly. Fitted to 1100 storms by 20 to 100 men of up
// to three houses and 35 soldiers: of those priced from 800 to 1000 four in five won, of those up to 1500 a third.

/** What the men sent in bring. */
export interface AssaultForce {
  readonly points: number;
  readonly hitpoints: number;
  /** Their damage a minute on a house. */
  readonly razing: number;
  /** The middle of where they stand, null for nobody. */
  readonly at: HalfCellNode | null;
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
  /** The points of his soldiers outside the towers, as the seat knows them; an army it knows nothing of
   *  counts as {@link expectedPoints}. */
  readonly fieldPoints: number;
  /** What to be ready for on setting out: {@link fieldPoints}, or the army a seat like him has by now where
   *  that is more ({@link expectedArmyPoints}). */
  readonly expectedPoints: number;
  readonly strongholds: readonly Stronghold[];
}

const PERMILLE = 1000;
const PERCENT = 100;

/** The part of its nominal damage a house's fire lands: arrows miss, and mail stops some (fitted). */
const FIRE_LANDED_PCT = 40;

/** How long the men stand under the fire of a town's houses on the way to each of them (fitted). */
const APPROACH_TICKS = 9 * TICKS_PER_SECOND;
const APPROACH_PERMILLE = Math.floor((PERMILLE * APPROACH_TICKS) / TICKS_PER_MINUTE);

/** How long they stand under all of it while they fight a field army of their own strength, a weaker one its share
 *  of that (fitted). */
const FIELD_FIGHT_TICKS = 72 * TICKS_PER_SECOND;
const FIELD_FIGHT_PERMILLE = Math.floor((PERMILLE * FIELD_FIGHT_TICKS) / TICKS_PER_MINUTE);

/** The archers a town posts on a tower as an army comes, while it has them (observed: nobody stands there before),
 *  and the part of its men who are archers (authored). */
const TOWER_CREW = 5;
const ARCHERS_PCT = 40;

/** The ceiling of a ratio, far past any assault a seat sets out on: the product of two stays an exact
 *  integer. */
const MOST_PERMILLE = 10_000_000;

/** How far a wave spreads round its way and its target, in map points (authored): a stronghold that reaches
 *  no farther than the edge of it still shoots at it. */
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
  return { points, hitpoints, razing, at: anchorCentroid(world, men) };
}

/** The {@link TownDefence} `seat` believes `owner` has. A stronghold out of sight counts as the house of its
 *  type `nation` builds, since its look is unknown. A seat that `expects` more than it has seen reckons with
 *  {@link expectedArmyPoints}; another goes by its sight alone. Costs his fighters and his believed buildings. */
export function believedTownDefence(
  world: World,
  ctx: SystemContext,
  seat: number,
  owner: number,
  nation: number | undefined,
  expects: boolean,
): TownDefence {
  const { content } = ctx;
  const posted = new Map<Entity, number>();
  let postedPoints = 0;
  for (const b of rememberedBuildings(world, seat)) {
    if (b.owner !== owner) continue;
    posted.set(b.entity, b.posted);
    postedPoints += b.postedPoints;
  }
  const found: (Omit<Stronghold, 'fire'> & {
    nation: number | undefined;
    tower: boolean;
    room: number;
    men: number;
  })[] = [];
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
      tower: buildingCombatClass(ctx, type) === 'tower',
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
  const unseen = remembered.filter(
    (b) => b.seenAt === NEVER_SEEN || ctx.tick - b.seenAt > TOWN_SEEN_TICKS,
  ).length;
  const army = expects && unseen > 0 ? expectedArmyPoints(world, ctx, seat, owner) : 0;
  const expected = Math.floor(
    (Math.max(0, army - postedPoints) * unseen) / Math.max(1, seen.length + remembered.length),
  );
  const known = knownDefendingPoints(world, ctx, seat, owner, COUNTED_ONCE) ?? expected;
  // The remembered posts do not age as the remembered army does, so they come off it as the part of its
  // unaged peak they were.
  const peak = Math.max(known, rememberedFighterPeak(world, seat, owner) ?? 0);
  const inField = Math.max(0, peak - postedPoints);
  const fieldPoints = Math.floor((known * inField) / Math.max(1, peak));
  const expectedPoints = Math.max(fieldPoints, expected);
  const people = Math.min(room, believedShelterers(world, ctx, seat, owner));
  const crew = expects ? towerCrew(world, ctx, seat, expectedPoints, found.filter((h) => h.tower).length) : 0;
  const strongholds = found.map((house): Stronghold => {
    const inside = Math.ceil((house.room * people) / room);
    const posted = house.tower ? Math.max(house.men, crew) : house.men;
    const fire = shelterRate(content, house.nation, inside) + posted * postedBowRate(content);
    return { at: house.at, reach: house.reach, hitpoints: house.hitpoints, fire };
  });
  return { fieldPoints, expectedPoints, strongholds };
}

/** How many archers a town whose army is worth `points` posts on each of its `towers`, its men taken for as good as
 *  `seat`'s own. */
function towerCrew(world: World, ctx: SystemContext, seat: number, points: number, towers: number): number {
  const own = ownArmyPoints(world, ctx, seat);
  if (towers === 0 || own.points === 0) return 0;
  const archers = Math.floor((points * own.men * ARCHERS_PCT) / (own.points * PERCENT));
  return Math.min(TOWER_CREW, Math.floor(archers / towers));
}

/** How long a house of his the seat has seen vouches for the men about it (authored): as long as an army a
 *  hard seat remembers takes to halve. The army expected of him is thinned by the part of his town seen within it. */
const TOWN_SEEN_TICKS = minutesToTicks(10);

/** The soldiers a seat has per hundred civilians as the peace ends (measured on hard seats that call their
 *  opening army up), and how many more every ten minutes on (measured over their second hour), up to a most
 *  (authored). */
const ARMY_PCT_AT_PEACE_END = 18;
const ARMY_PCT_PER_TEN_MINUTES = 6;
const MOST_ARMY_PCT = 60;

/**
 * The points `seat` expects `owner` to have in the field although it has not seen them: the soldiers a town of
 * its own size has by now, at its own men's worth, less those it killed. A man sees a few of an army at a time,
 * so what waves set out on was about half of what stood there (measured), and this comes closer. Costs the
 * seat's people.
 */
function expectedArmyPoints(world: World, ctx: SystemContext, seat: number, owner: number): number {
  const own = ownArmyPoints(world, ctx, seat);
  if (own.men === 0) return 0;
  const civilians = everySettlerOf(world, seat).length - own.men;
  const sincePeace = Math.max(0, ctx.tick - peaceDeadlineTick(world, seat));
  const grown = Math.floor((ARMY_PCT_PER_TEN_MINUTES * sincePeace) / minutesToTicks(10));
  const pct = Math.min(MOST_ARMY_PCT, ARMY_PCT_AT_PEACE_END + grown);
  const men = Math.floor((civilians * pct) / PERCENT) - killedBy(world, seat, owner, 'soldier');
  return Math.max(0, Math.floor((men * own.points) / own.men));
}

/** How many of `owner`'s people of `kind` the seat's men have killed. */
function killedBy(world: World, seat: number, owner: number, kind: 'civilian' | 'soldier'): number {
  let killed = 0;
  for (const men of playerCombatLedger(world, seat).kills.get(owner)?.[kind].values() ?? []) killed += men;
  return killed;
}

/**
 * How many of `owner`'s people `seat` expects to hide and shoot in an alarm: as many as it has itself, less
 * those it killed, and never fewer than it sees now. Approximation: the seats of a map grow at about one pace,
 * and a town's people are mostly indoors, where nobody counts them. Costs both seats' people.
 */
function believedShelterers(world: World, ctx: SystemContext, seat: number, owner: number): number {
  let own = 0;
  for (const e of everySettlerOf(world, seat)) if (shelters(world, ctx, e)) own++;
  let seen = 0;
  for (const e of everySettlerOf(world, owner)) {
    if (shelters(world, ctx, e) && world.has(e, Position) && playerSeesEntity(world, ctx.fog, seat, e))
      seen++;
  }
  return Math.max(seen, own - killedBy(world, seat, owner, 'civilian'));
}

function shelters(world: World, ctx: SystemContext, e: Entity): boolean {
  return sheltersOnAlarm(ctx.content, world.get(e, Settler).jobType);
}

/** The damage a minute `people` sheltering in a house of `nation` make it shoot. */
export function shelterRate(content: ContentSet, nation: number | undefined, people: number): number {
  const bow = houseBow(content, nation);
  if (bow === undefined) return 0;
  return Math.floor((people * meanBodyDamage(bow) * TICKS_PER_MINUTE) / SHELTER_SHOT_PERIOD_TICKS);
}

/**
 * How dearly `force` takes what stands at `target` from a town of `fieldPoints` and `strongholds`, in
 * permille: 1000 is a force spent to the last man as the last defender falls, and a force charged `c` keeps
 * about `sqrt(1 - c / 1000)` of its men.
 * The strongholds whose bows reach the target or the way there are what it storms once the field is won, the one
 * that shoots most first, and each shoots until it falls. `edge` scales the field army it has to be ready for.
 * Infinite for a force of nobody.
 */
export function assaultCost(
  force: AssaultForce,
  fieldPoints: number,
  strongholds: readonly Stronghold[],
  target: HalfCellNode,
  edge: Share,
): number {
  if (force.points <= 0 || force.hitpoints <= 0) return Number.POSITIVE_INFINITY;
  const field = Math.floor((fieldPoints * edge.num) / edge.den);
  const outmatch = permilleOf(field, force.points);
  const onField = Math.floor((outmatch * outmatch) / PERMILLE);
  const stormed = strongholds
    .filter((house) => shootsOnTheWay(house, force.at ?? target, target))
    .sort((a, b) => b.fire - a.fire);
  let shooting = stormed.reduce((sum, house) => sum + house.fire, 0);
  const landed = (minutes: number): number =>
    Math.floor((Math.floor((shooting * FIRE_LANDED_PCT) / PERCENT) * minutes) / PERMILLE);
  let damage = landed(Math.floor((outmatch * FIELD_FIGHT_PERMILLE) / PERMILLE));
  for (const house of stormed) {
    damage += landed(permilleOf(house.hitpoints, force.razing) + APPROACH_PERMILLE);
    shooting -= house.fire;
  }
  // Men who lose the part `x` of their hitpoints under fire they cannot answer are left with `1 - x` of their
  // strength, which the square law puts at a cost of `2x` while it is small.
  return onField + 2 * permilleOf(damage, force.hitpoints);
}

/** Whether the bows of `house` reach the straight way from `from`, where a wave stands, to `target`: one sent past
 *  the front of a town at a house behind it stopped and died at the front (observed). */
function shootsOnTheWay(house: Stronghold, from: HalfCellNode, target: HalfCellNode): boolean {
  const dx = target.hx - from.hx;
  const dy = target.hy - from.hy;
  const along = (house.at.hx - from.hx) * dx + (house.at.hy - from.hy) * dy;
  const length = dx * dx + dy * dy;
  // Integers divided once and truncated: exact, and so the same on every machine.
  const part = (span: number): number =>
    along <= 0 ? 0 : along >= length ? span : Math.trunc((span * along) / length);
  const nearest = { hx: from.hx + part(dx), hy: from.hy + part(dy) };
  return hexDistance(house.at, nearest) <= house.reach + ASSAULT_SPREAD_HEX;
}

/** `part` in permille of `whole`, up to {@link MOST_PERMILLE}: both integers, so the quotient floors
 *  exactly. */
function permilleOf(part: number, whole: number): number {
  return Math.min(MOST_PERMILLE, Math.floor((PERMILLE * part) / Math.max(1, whole)));
}

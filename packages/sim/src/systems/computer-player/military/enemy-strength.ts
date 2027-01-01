import {
  deathRecords,
  diplomacyStance,
  isScriptedEconomySeat,
  MAX_PLAYERS,
  mapBriefOf,
  NEVER_SEEN,
  Position,
  seatPeaceEndTick,
} from '../../../components/index.js';
import { isPlayerDead } from '../../../components/match.js';
import type { Entity, World } from '../../../ecs/world.js';
import { nodeHxOfPosition, nodeHyOfPosition } from '../../../nav/halfcell.js';
import { everySettlerOf } from '../../ai-shared/home-roster.js';
import { TOWER_POST_STRENGTH } from '../../ai-shared/military/census.js';
import {
  type ArmyPoints,
  armyPointsOf,
  COUNTED_ONCE,
  isLiveFighter,
  unitPoints,
} from '../../ai-shared/military/points.js';
import { isManningPost } from '../../conflict/tower-post.js';
import type { SystemContext } from '../../context.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { fogHides, playerSeesNode } from '../../vision/gates.js';
import { computerProfileOf, shareOf } from '../difficulty.js';
import { minutesToTicks } from '../game-phase.js';
import {
  believedEnemyBuildings,
  believedFighterPoints,
  believedFighterStrength,
  rememberedBuildings,
} from '../knowledge/intel/index.js';
import { peaceDeadlineTick } from './deadline.js';
import { armourWaiters, isFitSoldier } from './fit.js';
import { waveBandAt } from './plan.js';

/** `player`'s own fighters and points, tower garrisons counted once: the army the seat commands, its fit
 *  soldiers alone ({@link isFitSoldier}). */
export function ownArmyPoints(
  world: World,
  ctx: SystemContext,
  player: number,
  waiting: ReadonlySet<Entity> = armourWaiters(world, ctx, player),
): ArmyPoints {
  return armyPointsOf(world, ctx, player, COUNTED_ONCE, NEVER_POSTED, (e) =>
    isFitSoldier(world, ctx, e, waiting),
  );
}

/**
 * The points the seat expects a wave to meet at `owner`'s settlement, each man holding a tower post weighed
 * {@link TOWER_POST_STRENGTH} times. With nothing hidden that is the live army. An enemy the seat knows nothing of
 * counts as `own`: parity, so the launch rule neither benches a wave nor sends one into odds it has seen.
 */
export function believedDefendingPoints(
  world: World,
  ctx: SystemContext,
  seat: number,
  owner: number,
  own: number,
): number {
  return knownDefendingPoints(world, ctx, seat, owner) ?? own;
}

/** {@link believedDefendingPoints} with each posted man weighed `postedWeight` times, null for an enemy the
 *  seat knows nothing of. */
export function knownDefendingPoints(
  world: World,
  ctx: SystemContext,
  seat: number,
  owner: number,
  postedWeight: number = TOWER_POST_STRENGTH,
): number | null {
  if (!fogHides(ctx.fog)) {
    return armyPointsOf(world, ctx, owner, postedWeight, (e) => isManningPost(world, ctx, e)).points;
  }
  return knownArmy(world, ctx, seat, owner, postedWeight)?.points ?? null;
}

/**
 * `owner`'s army as `seat` reckons with it, his tower posts counted once: what it knows of him ({@link knownArmy}),
 * and a part of what that falls short of an army of that age ({@link armyOfAge}) less the men it killed lately, the
 * larger the less of his town it has looked at lately ({@link unseenPct}): a seat sees a few of an army at a time.
 * Measured under the fog, the men it knows of are half of those he has, and this comes to all of them. Null for an enemy it knows nothing of
 * where no army of that age is reckoned. With nothing hidden the live army. Costs his fighters and the seat's.
 */
export function reckonedArmy(
  world: World,
  ctx: SystemContext,
  seat: number,
  owner: number,
  usual: ArmyPoints | null = armyOfAge(world, ctx, seat),
): ArmyPoints | null {
  if (!fogHides(ctx.fog)) return armyPointsOf(world, ctx, owner, COUNTED_ONCE, NEVER_POSTED);
  const known = knownArmy(world, ctx, seat, owner, COUNTED_ONCE);
  // A slot nobody started in trains no army, and neither does a map's own seat as the match goes on.
  if (usual === null || !startedOnMap(world, owner) || isScriptedEconomySeat(world, owner)) return known;
  const { men, points } = known ?? NO_ARMY;
  const pct = unseenPct(world, ctx, seat, owner);
  const left = Math.max(0, usual.men - killedLately(world, ctx, seat, owner));
  const leftPoints = Math.floor((usual.points * left) / Math.max(1, usual.men));
  return {
    men: men + Math.ceil((Math.max(0, left - men) * pct) / PERCENT),
    points: points + Math.ceil((Math.max(0, leftPoints - points) * pct) / PERCENT),
  };
}

/** How long a dead soldier is missing from his town's army before another stands in his place (authored). */
const REPLACED_AFTER_TICKS = minutesToTicks(10);

/** The soldiers of `owner` the men of `seat` killed so lately that nobody replaced them yet. Costs his death log. */
function killedLately(world: World, ctx: SystemContext, seat: number, owner: number): number {
  let killed = 0;
  for (const { tick, kind, killer } of deathRecords(world, owner))
    if (killer === seat && kind === 'soldier' && ctx.tick - tick <= REPLACED_AFTER_TICKS) killed++;
  return killed;
}

function startedOnMap(world: World, player: number): boolean {
  return mapBriefOf(world)?.seats.some((start) => start.player === player) ?? false;
}

/** The soldiers a seat has as the peace ends and how many more every ten minutes on (measured on hard seats of four
 *  maps from minute 60 to 140), at most a part of its people, which a small map's town never gets to (authored). */
const MEN_AT_PEACE_END = 15;
const MEN_PER_TEN_MINUTES = 12;
const MOST_ARMY_PCT = 50;
const PERCENT = 100;

/** The army a town has by now, with as many people as the seat's own at most, at the worth of the seat's own men,
 *  less what the seat's level makes light of (`watch.unseenShare`, `../difficulty.ts`). Null while nobody attacks
 *  yet and for a seat with no army to measure a man by. Costs the seat's fighters. */
export function armyOfAge(world: World, ctx: SystemContext, seat: number): ArmyPoints | null {
  const sincePeace = ctx.tick - peaceDeadlineTick(world, seat);
  if (sincePeace < 0 || !fogHides(ctx.fog)) return null;
  const own = ownArmyPoints(world, ctx, seat);
  if (own.men === 0) return null;
  const grown = MEN_AT_PEACE_END + Math.floor((MEN_PER_TEN_MINUTES * sincePeace) / minutesToTicks(10));
  const civilians = everySettlerOf(world, seat).length - own.men;
  const { unseenShare } = computerProfileOf(world, seat).watch;
  const men = shareOf(Math.min(grown, Math.floor((civilians * MOST_ARMY_PCT) / PERCENT)), unseenShare);
  return { men, points: Math.floor((men * own.points) / own.men) };
}

/** The part of the missing men reckoned with, in percent, where the seat has lately looked at every house it knows of
 *  his and where at none (fitted on 90 seats of four maps), and how long a look vouches for a house (authored). */
const UNSEEN_PCT_LOOKED_AT = 25;
const UNSEEN_PCT_IN_THE_DARK = 75;
const LOOKED_AT_TICKS = minutesToTicks(10);

/** The part of the men `owner` may have beyond those `seat` knows of that it reckons with, in percent. */
function unseenPct(world: World, ctx: SystemContext, seat: number, owner: number): number {
  const { houses, dark } = housesKnown(world, ctx, seat, owner);
  if (houses === 0) return UNSEEN_PCT_IN_THE_DARK;
  return UNSEEN_PCT_LOOKED_AT + Math.floor(((UNSEEN_PCT_IN_THE_DARK - UNSEEN_PCT_LOOKED_AT) * dark) / houses);
}

/** Whether `seat` has lately looked at most of the houses it knows `owner` to have. */
export function townLookedAt(world: World, ctx: SystemContext, seat: number, owner: number): boolean {
  if (!fogHides(ctx.fog)) return true;
  const { houses, dark } = housesKnown(world, ctx, seat, owner);
  return 2 * dark < houses;
}

/** How many houses of `owner` the `seat` knows of, and how many of them it has not looked at lately. */
function housesKnown(world: World, ctx: SystemContext, seat: number, owner: number) {
  let houses = 0;
  let dark = 0;
  for (const b of rememberedBuildings(world, seat)) {
    if (b.owner !== owner) continue;
    houses++;
    if (b.seenAt === NEVER_SEEN || ctx.tick - b.seenAt > LOOKED_AT_TICKS) dark++;
  }
  return { houses, dark };
}

/** The strongest enemy as the seat believes him: his men, and his points, null when it knows none. */
export interface BelievedArmy {
  readonly men: number;
  readonly points: number | null;
}

/**
 * The strongest enemy the seat reckons with ({@link reckonedArmy}), by points; none with no live enemy. Where
 * that is null for every one of them, they count as the opening band of a wave sent at the seat's own phase of
 * the game, points unknown, so a blind seat still arms while its enemies' peace lasts. Seats in `skip` are left out. Costs the enemies'
 * fighters and the seat's.
 */
export function strongestBelievedEnemy(
  world: World,
  ctx: SystemContext,
  seat: number,
  skip: ReadonlySet<number> = NOBODY,
): BelievedArmy {
  const hidden = fogHides(ctx.fog);
  const usual = armyOfAge(world, ctx, seat);
  let strongest: ArmyPoints | null = null;
  let anyEnemy = false;
  for (let other = 0; other < MAX_PLAYERS; other++) {
    if (other === seat || skip.has(other) || diplomacyStance(world, seat, other) !== 'enemy') continue;
    if (hidden && isPlayerDead(world, other)) continue;
    anyEnemy = true;
    const army = reckonedArmy(world, ctx, seat, other, usual);
    if (army !== null && (strongest === null || army.points > strongest.points)) strongest = army;
  }
  if (strongest !== null) return strongest;
  if (!hidden || !anyEnemy) return NO_ARMY;
  return { men: waveBandAt(ctx.tick - seatPeaceEndTick(world, seat)).min, points: null };
}

const NO_ARMY: ArmyPoints = { men: 0, points: 0 };
const NOBODY: ReadonlySet<number> = new Set();

const NEVER_POSTED = (): boolean => false;

/**
 * `owner`'s army as `seat` knows it, each man holding a post weighed `postedWeight`: the larger of those in
 * sight now (a man aboard a vehicle has no `Position` and is never in sight) and the remembered peak with
 * the posts it saw manned; null when it has neither. Costs `owner`'s fighters and the seat's memory.
 */
function knownArmy(
  world: World,
  ctx: SystemContext,
  seat: number,
  owner: number,
  postedWeight: number,
): ArmyPoints | null {
  let men = 0;
  let points = 0;
  const ownedFighters = ownedFightersOf(world, ctx.content, owner);
  for (let i = 0; i < ownedFighters.length; i++) {
    const e = ownedFighters[i] as Entity;
    if (!isLiveFighter(world, e)) continue;
    const pos = world.tryGet(e, Position);
    if (pos === undefined) continue;
    if (!playerSeesNode(ctx.fog, seat, nodeHxOfPosition(pos.x, pos.y), nodeHyOfPosition(pos.x, pos.y)))
      continue;
    men++;
    const value = unitPoints(world, ctx, e);
    points += postedWeight !== COUNTED_ONCE && isManningPost(world, ctx, e) ? value * postedWeight : value;
  }
  const peakPoints = believedFighterPoints(world, seat, owner, ctx.tick);
  if (peakPoints === null) return men > 0 ? { men, points } : null;
  let postedPoints = 0;
  const enemyBuildings = believedEnemyBuildings(world, seat);
  for (let i = 0; i < enemyBuildings.length; i++) {
    const b = enemyBuildings[i];
    if (b === undefined) continue;
    if (b.owner === owner) postedPoints += b.postedPoints;
  }
  // The peak counts each posted man once already.
  return {
    men: Math.max(men, believedFighterStrength(world, seat, owner, ctx.tick) ?? 0),
    points: Math.max(points, peakPoints + postedPoints * (postedWeight - COUNTED_ONCE)),
  };
}

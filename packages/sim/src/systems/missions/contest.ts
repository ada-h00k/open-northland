import {
  type ContestSeat,
  type ContestStanding,
  contestSeatOf,
  countedSeatBits,
  isValidPlayer,
  playerBit,
  setContestSeat,
} from '../../components/index.js';
import type { World } from '../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../nav/halfcell.js';
import type { SystemContext } from '../context.js';
import { countGoodsInArea } from './goals/goods.js';
import { playerNearPoint } from './goals/proximity.js';
import { playerVehicleNearPoint } from './goals/vehicles.js';
import {
  type MissionGoalOp,
  type MissionResultOp,
  type MissionScript,
  missionResultsRun,
  readsLive,
  SUCCESSFUL_IF,
} from './script.js';

type ScoreLine = Extract<MissionResultOp, { opcode: 'InfoCountGoodsInArea' }>;
type PresenceGoal = Extract<MissionGoalOp, { opcode: 'FindPosByPlayersMapMoveable' }>;

/** One player's side of a contest, as the script writes it. */
interface ContestEntrant {
  readonly player: number;
  /** The player's own info line, which counts his points as the goods laid for him. */
  readonly score: ScoreLine;
  /** The points that win. */
  readonly need: number;
  /** Where a unit of the player earns him points; absent where the points come another way. */
  readonly ground: PresenceGoal | undefined;
}

const entrantsByScript = new WeakMap<MissionScript, readonly ContestEntrant[]>();

/**
 * The contest a script sets, ascending by player: two players or more, each with an info line of his own
 * that counts goods in an area, and a rule that wins him the match once as many lie there. Empty for
 * any other script. The script never says "points", so this is a reading of its lines.
 */
function contestEntrants(script: MissionScript): readonly ContestEntrant[] {
  const known = entrantsByScript.get(script);
  if (known !== undefined) return known;
  const results = missionResultsRun(script);
  const scores = new Map<number, ScoreLine>();
  for (const op of results.flat()) {
    if (op.opcode !== 'InfoCountGoodsInArea' || readsLive(op) || op.counted !== undefined) continue;
    if (isValidPlayer(op.player) && !scores.has(op.player)) scores.set(op.player, op);
  }
  const entrants: ContestEntrant[] = [];
  for (const [player, score] of [...scores].sort(([a], [b]) => a - b)) {
    const need = pointsToWin(script, results, score);
    if (need !== undefined)
      entrants.push({ player, score, need, ground: earningGround(script, results, score) });
  }
  const contest = entrants.length > 1 ? entrants : [];
  entrantsByScript.set(script, contest);
  return contest;
}

/** How many goods in the area `score` counts win its player the match. */
function pointsToWin(
  script: MissionScript,
  results: readonly (readonly MissionResultOp[])[],
  score: ScoreLine,
): number | undefined {
  for (const [index, mission] of script.missions.entries()) {
    if (mission.successfullIf === SUCCESSFUL_IF.none) continue;
    const wins = results[index]?.some((op) => op.opcode === 'MissionWon' && op.player === score.player);
    if (wins !== true) continue;
    for (const goal of mission.goals) {
      // The goal's player counts only houses, so a map may name another there.
      if (goal.opcode !== 'NumberOfGoodsInArea' || readsLive(goal) || goal.amount <= 0) continue;
      if (goal.good === score.good && goal.range === score.range && samePoint(goal.point, score.point))
        return goal.amount;
    }
  }
  return undefined;
}

/** The area the player must stand in for the rule that lays his goods, or for the one that starts it. */
function earningGround(
  script: MissionScript,
  results: readonly (readonly MissionResultOp[])[],
  score: ScoreLine,
): PresenceGoal | undefined {
  const lays = (op: MissionResultOp): boolean =>
    op.opcode === 'AddGoodsToMapArea' &&
    op.good === score.good &&
    !readsLive(op) &&
    hexDistance(op.point, score.point) <= score.range;
  const paying = new Set(results.flatMap((ops, index) => (ops.some(lays) ? [index] : [])));
  const starts = (op: MissionResultOp): boolean =>
    op.opcode === 'ActivateMission' && paying.has(op.missionIndex);
  for (const [index, mission] of script.missions.entries()) {
    if (mission.successfullIf === SUCCESSFUL_IF.none) continue;
    if (!paying.has(index) && results[index]?.some(starts) !== true) continue;
    for (const goal of mission.goals) {
      if (goal.opcode === 'FindPosByPlayersMapMoveable' && !readsLive(goal) && goal.player === score.player)
        return goal;
    }
  }
  return undefined;
}

const samePoint = (a: HalfCellNode, b: HalfCellNode): boolean => a.hx === b.hx && a.hy === b.hy;

/** The entrants who play the match; every one where the world counts no seats. */
function playingEntrants(world: World, script: MissionScript): readonly ContestEntrant[] {
  const counted = countedSeatBits(world);
  const entrants = contestEntrants(script);
  return counted === 0 ? entrants : entrants.filter(({ player }) => (counted & playerBit(player)) !== 0);
}

/** Take the contest's points and who holds its ground after a mission pass, and tell of the players who
 *  gained points since the one before. */
export function trackContest(world: World, ctx: SystemContext, script: MissionScript): void {
  const gained = new Set<number>();
  for (const { player, score, ground } of playingEntrants(world, script)) {
    const points = countGoodsInArea(world, ctx, player, score.good, score.point, score.range);
    const holds =
      ground !== undefined &&
      (playerNearPoint(world, ground) || playerVehicleNearPoint(world, player, ground.point, ground.range));
    const before = contestSeatOf(world, player);
    const heldSince = holds ? (before?.heldSince ?? ctx.tick) : undefined;
    if (before !== undefined && before.points === points && before.heldSince === heldSince) continue;
    if (before !== undefined && points > before.points) gained.add(player);
    const seat: ContestSeat = heldSince === undefined ? { points } : { points, heldSince };
    setContestSeat(world, player, seat);
  }
  if (gained.size === 0) return;
  const standings = contestStandings(world, script).filter(({ player }) => gained.has(player));
  ctx.events.emit({ kind: 'contestPoints', standings });
}

/** Every playing entrant's standing as of the last mission pass, ascending by player; empty for a script
 *  without a contest. */
export function contestStandings(world: World, script: MissionScript | undefined): ContestStanding[] {
  if (script === undefined) return [];
  return playingEntrants(world, script).map(({ player, score, need, ground }) => {
    const seat = contestSeatOf(world, player);
    return {
      player,
      stringId: score.stringId,
      extra: score.extra,
      points: seat?.points ?? 0,
      need,
      ground: ground !== undefined,
      ...(seat?.heldSince === undefined ? {} : { heldSinceTick: seat.heldSince }),
    };
  });
}

import {
  alliedPlayers,
  Building,
  computerControllerRuns,
  isPlayerDead,
  isScriptedEconomySeat,
  matchOutcome,
  matchParticipantBits,
  playerCombatLedger,
  playersOfBits,
  scriptedMatchVictory,
} from '../../../components/index.js';
import { ONE } from '../../../core/fixed.js';
import type { World } from '../../../ecs/world.js';
import { everyBuildingOf } from '../../ai-shared/home-roster.js';
import type { SystemContext } from '../../context.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { believedEnemyArmy } from '../knowledge/intel/read.js';
import { underAttack } from '../strategy/military.js';

// When a computer seat gives the match up (owner ruling: with no chance left and its town being razed, so nobody
// has to hunt its last settlers).

/** Every how many of its decisions a seat asks itself whether its cause is lost (authored): once a minute. */
export const SURRENDER_LOOK_EVERY_DECISIONS = 12;
/** The most soldiers of a lost cause, the part of the houses it ever had standing, in percent, that enemies razed,
 *  and the fewest houses that may be: half of a hamlet is soon gone, and soon built again. Owner ruling: rather
 *  too late than too early. Of the recorded matches none of the 108 seats down to a few soldiers and half its
 *  houses came back to a dozen soldiers (measured). */
export const LOST_CAUSE_SOLDIERS = 5;
const LOST_CAUSE_RAZED_PCT = 50;
export const LOST_CAUSE_RAZED = 10;
/** The fewest enemy fighters a seat believes in as it gives up, and how many times its own (authored): two
 *  towns that ruined each other fight on. */
export const LOST_CAUSE_ENEMIES = 10;
const LOST_CAUSE_ODDS = 3;

const PERCENT = 100;

/**
 * Whether `seat` gives up now: its town is under attack, and it and every ally still in the match have lost their
 * cause ({@link lostCause}). An ally who fights on may win for both, and a person at his side is never left alone.
 * Never in a match whose victory the map script alone decides, nor for a seat whose economy the script runs: the
 * script may wait for its people.
 */
export function givesUp(world: World, ctx: SystemContext, seat: number): boolean {
  if (scriptedMatchVictory(world) || !underAttack(world, seat)) return false;
  const standing = playersOfBits(matchParticipantBits(world)).filter(
    (player) => !isPlayerDead(world, player) && matchOutcome(world, player) === 'undecided',
  );
  if (!standing.includes(seat) || !lostCause(world, ctx, seat)) return false;
  return standing.every(
    (ally) => ally === seat || !alliedPlayers(world, seat, ally) || lostCause(world, ctx, ally),
  );
}

/** Whether `seat` is a computer's, has next to no army left, lost most of its town, and faces an army that
 *  outnumbers its own many times. Only the armies of enemies with an economy of their own count: on a map whose
 *  own army lays siege, holding out to the last man is the game. Costs its buildings, once its army is gone. */
function lostCause(world: World, ctx: SystemContext, seat: number): boolean {
  if (!computerControllerRuns(world, seat) || isScriptedEconomySeat(world, seat)) return false;
  const soldiers = ownedFightersOf(world, ctx.content, seat).length;
  if (soldiers > LOST_CAUSE_SOLDIERS) return false;
  let razed = 0;
  for (const count of playerCombatLedger(world, seat).buildingsLost.values()) razed += count;
  if (razed < LOST_CAUSE_RAZED) return false;
  const standing = everyBuildingOf(world, seat).filter((e) => world.get(e, Building).built >= ONE).length;
  if (razed * PERCENT < LOST_CAUSE_RAZED_PCT * (razed + standing)) return false;
  const { men } = believedEnemyArmy(world, seat, ctx.tick, (enemy) => !isScriptedEconomySeat(world, enemy));
  return men >= Math.max(LOST_CAUSE_ENEMIES, LOST_CAUSE_ODDS * soldiers);
}

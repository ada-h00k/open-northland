import {
  aiControlEntity,
  ComputerStrategy,
  deathRecords,
  diplomacyStance,
  type MilitaryPlan,
} from '../../../../components/index.js';
import type { World } from '../../../../ecs/world.js';
import type { HalfCellNode } from '../../../../nav/halfcell.js';
import { isRangedFighter } from '../../../ai-shared/military/census.js';
import { TOWER_GARRISON_ARCHERS } from '../../../ai-shared/military/defence/index.js';
import type { SystemContext } from '../../../context.js';
import { ownedFightersOf } from '../../../movement/collision/owned-fighters.js';
import { computerProfileOf, type Share, shareOf } from '../../difficulty.js';
import { minutesToTicks } from '../../game-phase.js';
import { peaceDeadlineTick, TOWER_LEAD_TICKS } from '../../military/deadline.js';
import { strongestBelievedEnemy } from '../../military/enemy-strength.js';
import { stayingGuardians } from '../../military/operations/hold-area.js';
import { waveBandAt } from '../../military/plan.js';
import { militaryWaits } from '../order/seat-order.js';
import type { Entry } from './ways-in.js';

// How many towers a hard computer seat wants (owner ruling: a seat that means to attack hard may play without
// any, one that means to defend raises as many as it takes to hold the attack it has to expect).

/** How a plan reckons with an attack on its home (authored): how many times the expected attackers its men and
 *  towers together have to outnumber them, and how many of its men it counts on for that, the rest being out
 *  to attack. */
interface HomeDefence {
  readonly margin: Share;
  readonly menAtHome: Share;
}

/** A seat that waits for the late game sits behind its towers with its whole army. */
const SITS_AT_HOME: HomeDefence = { margin: { num: 3, den: 2 }, menAtHome: { num: 1, den: 1 } };
/** One that also marches out defends what it leaves. */
const MARCHES_TOO: HomeDefence = { margin: { num: 1, den: 1 }, menAtHome: { num: 1, den: 2 } };

/** What each plan defends its home with; none for a plan that lives by attacking. */
const HOME_DEFENCE: Readonly<Record<MilitaryPlan, HomeDefence | null>> = {
  defensive: SITS_AT_HOME,
  balanced: MARCHES_TOO,
  aggressive: null,
  harasser: null,
};

/** How long before its military deadline a hard seat wants its first tower (authored): a lower one with every
 *  builder on it stands in five to ten game minutes, so about as the peace ends and not much sooner (owner
 *  ruling), the stone going to the economy until then. */
const FIRST_TOWER_LEAD_TICKS = minutesToTicks(14);

/** The attackers a full tower makes up for: what one cost the band that felled it (measured). */
const ATTACKERS_PER_TOWER = 17;

/** The most towers a hard seat wants on all its ways in together, before those for the spots it keeps being
 *  attacked at (authored): past this many the archers and the stone do more elsewhere. */
const MOST_TOWERS = 10;

/** How many towers the seat raises past those its archers man at {@link TOWER_GARRISON_ARCHERS} each
 *  (authored): an empty tower falls to a pair of men (measured), but archers are armed in less time than a
 *  tower takes. */
const TOWERS_AHEAD_OF_CREWS = 2;

/** How many of the seat's people have to fall about its home, and within how long, for it to count as hurt
 *  there (authored): more than a stray gatherer, by an attack its rivals may well repeat. */
const HURT_DEAD = 3;
const HURT_MEMORY_TICKS = minutesToTicks(60);

/**
 * How many towers `player`'s hard seat wants by now, its sites included, against `entries`, the ways its
 * enemies come in by ({@link import('./ways-in.js').waysIn}), asked for only when they count; null for no limit, on
 * the levels below hard, before its plan is drawn and while a scripted attack is still to come. By the time a tower
 * opened now stands, on each way as many as make up for the men by whom the expected attack outnumbers the seat's
 * own at home ({@link HomeDefence}), a less likely way counting less, as if by one way where no road by land is
 * known, at least one on the likeliest, and no more than its archers can man. A seat whose plan lives by
 * attacking wants none until it was hurt at home (`near`) or a clearly stronger enemy keeps it there, and then
 * defends as one that marches too.
 */
export function towerWish(
  world: World,
  ctx: SystemContext,
  player: number,
  entries: () => readonly Entry[],
  near: (node: HalfCellNode) => boolean,
): number | null {
  if (!computerProfileOf(world, player).guardsRoads) return null;
  const carrier = aiControlEntity(world, player);
  const military = carrier === null ? undefined : world.tryGet(carrier, ComputerStrategy)?.military;
  if (military === undefined || military.threatInTicks !== null) return null;
  if (militaryWaits(world, ctx, player, FIRST_TOWER_LEAD_TICKS)) return 0;
  const defence =
    HOME_DEFENCE[military.plan] ??
    (military.evidence.includes('outmatched') || hurtAtHome(world, ctx, player, near) ? MARCHES_TOO : null);
  if (defence === null) return 0;
  const attackers = shareOf(expectedAttackers(world, ctx, player), defence.margin);
  const fighters = ownedFightersOf(world, ctx.content, player);
  const short = attackers - shareOf(fighters.length, defence.menAtHome);
  if (short <= 0) return 1;
  const ways = entries();
  const weights = ways.length === 0 ? [1] : ways.map(({ weight }) => weight);
  const likeliest = Math.max(1, weights[0] ?? 1);
  let towers = 0;
  for (const weight of weights) towers += Math.ceil((short * weight) / (likeliest * ATTACKERS_PER_TOWER));
  const archers = fighters.filter((e) => isRangedFighter(world, ctx, e)).length;
  const manned = TOWERS_AHEAD_OF_CREWS + Math.floor(archers / TOWER_GARRISON_ARCHERS);
  return Math.min(MOST_TOWERS, manned, Math.max(1, towers));
}

/** The men of the largest attack the seat has to expect by the time a tower opened now stands: the most a
 *  computer rival's wave musters by then, or the strongest army it knows of when that is larger, but for a
 *  guardian of the map's that never leaves its place. */
function expectedAttackers(world: World, ctx: SystemContext, player: number): number {
  const sincePeace = ctx.tick + TOWER_LEAD_TICKS - peaceDeadlineTick(world, player);
  const known = strongestBelievedEnemy(world, ctx, player, stayingGuardians(world, ctx, player));
  return Math.max(waveBandAt(sincePeace).max, known.men);
}

/** Whether {@link HURT_DEAD} or more of the seat's people fell to its enemies at places `near` takes within
 *  {@link HURT_MEMORY_TICKS}. Costs the seat's kept deaths, a few hundred at most. */
function hurtAtHome(
  world: World,
  ctx: SystemContext,
  player: number,
  near: (node: HalfCellNode) => boolean,
): boolean {
  let dead = 0;
  for (const { tick, cause, at, killer } of deathRecords(world, player)) {
    if (at === undefined || cause !== 'combat' || ctx.tick - tick > HURT_MEMORY_TICKS) continue;
    if (killer === undefined || killer < 0 || diplomacyStance(world, player, killer) !== 'enemy') continue;
    if (near(at) && ++dead >= HURT_DEAD) return true;
  }
  return false;
}

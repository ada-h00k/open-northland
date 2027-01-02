import { deathRecords, diplomacyStance } from '../../../../components/index.js';
import { TICKS_PER_MINUTE } from '../../../../core/loop.js';
import type { World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import type { SystemContext } from '../../../context.js';

// Where the seat keeps being attacked, read off its own dead (owner ruling: a place attacked again and again
// gets more towers). The log is the seat's own, so nothing here looks through the fog.

/** How long a death marks its spot (authored): long enough to see two waves or a string of raids, short
 *  enough that a front that has moved on is forgotten. */
const MEMORY_TICKS = 30 * TICKS_PER_MINUTE;

/** Deaths this near one another, in hex nodes, fell on one spot (authored): what one tower reaches. */
const SPOT_NODES = 20;

/** Deaths on a spot this far apart fell to two attacks (authored): longer than a fight ebbs, shorter than a
 *  seat's armies take to come again. */
const LULL_TICKS = 4 * TICKS_PER_MINUTE;

/** From how many attacks within {@link MEMORY_TICKS} a spot is attacked again and again (authored). */
const REPEATED_ATTACKS = 2;

/** A spot the seat's people fell on in {@link REPEATED_ATTACKS} attacks or more. */
export interface AttackedSpot {
  readonly node: HalfCellNode;
  readonly attacks: number;
}

/** The combat deaths of `player`'s people to its enemies within `memory` ticks before now, oldest first. Costs the
 *  seat's kept deaths, a few hundred at most. */
export function* deathsToEnemies(
  world: World,
  ctx: SystemContext,
  player: number,
  memory: number,
): Generator<{ readonly tick: number; readonly at: HalfCellNode }> {
  for (const { tick, cause, at, killer } of deathRecords(world, player)) {
    if (at === undefined || cause !== 'combat' || ctx.tick - tick > memory) continue;
    if (killer === undefined || killer < 0 || diplomacyStance(world, player, killer) !== 'enemy') continue;
    yield { tick, at };
  }
}

/**
 * The spots `player`'s people keep falling on to its enemies, the most attacked first, among those `near`
 * takes.
 */
export function attackedSpots(
  world: World,
  ctx: SystemContext,
  player: number,
  near: (node: HalfCellNode) => boolean,
): AttackedSpot[] {
  const spots: {
    first: HalfCellNode;
    hx: number;
    hy: number;
    dead: number;
    last: number;
    attacks: number;
  }[] = [];
  for (const { tick, at } of deathsToEnemies(world, ctx, player, MEMORY_TICKS)) {
    const spot = spots.find(({ first }) => hexDistance(first, at) <= SPOT_NODES);
    if (spot === undefined) {
      spots.push({ first: at, hx: at.hx, hy: at.hy, dead: 1, last: tick, attacks: 1 });
      continue;
    }
    if (tick - spot.last > LULL_TICKS) spot.attacks++;
    spot.hx += at.hx;
    spot.hy += at.hy;
    spot.dead++;
    spot.last = tick;
  }
  return spots
    .filter(({ attacks }) => attacks >= REPEATED_ATTACKS)
    .map(({ hx, hy, dead, attacks }) => ({
      node: { hx: Math.floor(hx / dead), hy: Math.floor(hy / dead) },
      attacks,
    }))
    .filter(({ node }) => near(node))
    .sort((a, b) => b.attacks - a.attacks);
}

import type { DeepReadonly, World } from '../../ecs/world.js';
import { defineWorldSingleton } from '../../ecs/world-singleton.js';

/** How a player stood in the script's contest at the last mission pass. */
export interface ContestSeat {
  points: number;
  /** The tick of the pass that found the player on the ground that earns points; absent while nobody of
   *  his stands there. */
  heldSince?: number | undefined;
}

/** How a player stands in the contest a map's script sets. */
export interface ContestStanding {
  readonly player: number;
  /** The map's own string for the score, whose first `%d` takes the points and second the `extra`. */
  readonly stringId: number;
  readonly extra: number;
  readonly points: number;
  /** The points that win. */
  readonly need: number;
  /** Whether points come from standing on a ground. */
  readonly ground: boolean;
  /** Since when the player stands on it, found every mission pass; absent while he does not. */
  readonly heldSinceTick?: number;
}

/** Keyed by player; empty until the first pass over a script with a contest. */
const contestSeats = defineWorldSingleton<{ seats: Map<number, ContestSeat> }>(
  'ContestSeats',
  'players',
  () => ({ seats: new Map() }),
);

export function contestSeatOf(world: World, player: number): DeepReadonly<ContestSeat> | undefined {
  return contestSeats.read(world).seats.get(player);
}

export function setContestSeat(world: World, player: number, seat: ContestSeat): void {
  contestSeats.write(world, ({ seats }) => {
    seats.set(player, seat);
  });
}

import { AiControl, aiControlEntity, type ComputerDifficulty } from '../../components/index.js';
import type { World } from '../../ecs/world.js';

/** The levels that play a map won by holding an area for that area before anything else, with everything that
 *  goes with it; the others keep to a plain hold while no enemy outmatches them (`military/operations/hold.ts`).
 *  Apart from the profiles (`difficulty.ts`), which lead back to the home roster that asks it. */
const HOLDS_ABOVE_ALL: Readonly<Record<ComputerDifficulty, boolean>> = {
  easy: false,
  medium: false,
  hard: true,
};

/** Whether `player`'s seat is of such a level; a seat with no computer player reads as hard. */
export function holdsAboveAll(world: World, player: number): boolean {
  const carrier = aiControlEntity(world, player);
  return carrier === null || HOLDS_ABOVE_ALL[world.get(carrier, AiControl).difficulty];
}

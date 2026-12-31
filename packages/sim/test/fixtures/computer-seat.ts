import { AiControl, type ComputerDifficulty, computerModuleEnables } from '../../src/components/index.js';
import type { Entity } from '../../src/ecs/world.js';
import type { Simulation } from '../../src/index.js';

/** Lay the state `setAiControl` leaves for `player`'s seat at `difficulty`, no module running. */
export function computerSeat(sim: Simulation, player: number, difficulty: ComputerDifficulty): Entity {
  const seat = sim.world.create();
  sim.world.add(seat, AiControl, {
    player,
    computerEnabled: true,
    modules: computerModuleEnables(),
    mapAiEnabled: false,
    difficulty,
  });
  return seat;
}

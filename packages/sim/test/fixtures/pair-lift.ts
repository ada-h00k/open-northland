import { Settler } from '../../src/components/index.js';
import type { Entity } from '../../src/ecs/world.js';
import type { Simulation } from '../../src/index.js';
import { keepCredit } from '../../src/systems/progression/index.js';
import { setTrackXp } from './skill.js';

/** The raw XP at which a trade's percent reads its full 100. */
export const FULL_TRADE_XP = 10_000;
/** One pair lift earned, in the percents a trip adds. */
export const PAIR_EARNED = 100;

/** Give `carrier` his trade's full experience and one pair lift earned, so he may take two on every trip. */
export function practisedLifter(sim: Simulation, carrier: Entity): void {
  const { jobType } = sim.world.get(carrier, Settler);
  const track = sim.content.jobExperience.find((t) => t.jobType === jobType && t.goodTypes.length === 0);
  if (track === undefined) throw new Error(`fixture: job ${jobType} has no general track`);
  setTrackXp(sim.world, carrier, track.typeId, FULL_TRADE_XP);
  keepCredit(sim.world, carrier, 'trips', PAIR_EARNED);
}

import { defineComponent, type Entity, type World } from '../ecs/world.js';

/**
 * A rage draught at work in a body: `raging` it strikes and walks faster and takes less of each blow,
 * then `spent` it strikes and walks slower until `until`. The percents are the running phase's, written
 * as the phase starts.
 */
export const Rage = defineComponent<{
  phase: 'raging' | 'spent';
  /** The tick the phase ends at. */
  until: number;
  /** The good whose sip started it, which the spent phase reads its paces from. */
  goodType: number;
  attackPacePct: number;
  walkPacePct: number;
  damageTakenPct: number;
}>('Rage', 'settlers', {
  simOnlyFields: ['until', 'goodType', 'attackPacePct', 'walkPacePct', 'damageTakenPct'],
});

const PERCENT = 100;

/** The percent of an incoming blow's damage `e`'s rage lets through: all of it outside a rage. */
export function rageDamageTakenPct(world: World, e: Entity): number {
  return world.tryGet(e, Rage)?.damageTakenPct ?? PERCENT;
}

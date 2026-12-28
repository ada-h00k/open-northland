import { type DeepReadonly, defineComponent, type World } from '../../../ecs/world.js';
import { ensureLedgerCarrier, ledgerCarrier } from './ledger.js';

/**
 * What a player's people learned at work and what it gave, as cumulative counts by key. Skill is raw XP,
 * keyed by experience track (`humanjobexperiencetypes` id); units are tenths of a good, keyed by
 * {@link workGoodKey}. Fight experience, school lessons and a map's starting experience count nowhere.
 */
export const EXPERIENCE_FLOWS = [
  /** Skill the work itself taught. */
  'skillWorked',
  /** Skill a carried raise, the parchment, added on top. */
  'skillRaised',
  /** Units made before any bonus. */
  'unitsBase',
  /** Bonus units the workers' skill gave, then what their nation's experience above 100 percent and their
   *  school practice added. */
  'unitsSkill',
  'unitsNationSkill',
  'unitsPractice',
  /** Bonus units beside them: what the workers' tools added, their nation's flat tenths for the good, those
   *  of the house they work in, and a golden age. */
  'unitsTool',
  'unitsNation',
  'unitsHouse',
  'unitsGoldenAge',
  /** Pace of stroke-counted work by track: what the work done was worth at a novice's pace with the same
   *  tool, and what it took. Their ratio is how much faster experience made it. */
  'paceWorth',
  'paceSpent',
] as const;

export type ExperienceFlow = (typeof EXPERIENCE_FLOWS)[number];

export interface PlayerExperience {
  readonly flows: Record<ExperienceFlow, Map<number, number>>;
}

export type PlayerExperienceView = DeepReadonly<PlayerExperience>;

/** Sim-only beside the ledger, on its carrier: a taught work folds this alone into the sync digest. */
const PlayerExperiences = defineComponent<PlayerExperience>('PlayerExperience', 'players', { simOnly: true });

function emptyExperience(): PlayerExperience {
  return {
    flows: Object.fromEntries(EXPERIENCE_FLOWS.map((flow) => [flow, new Map()])) as Record<
      ExperienceFlow,
      Map<number, number>
    >,
  };
}

const NO_EXPERIENCE: PlayerExperienceView = emptyExperience();

/** `player`'s experience counts; a player nothing was counted for, or an invalid slot, reads zeroes. */
export function playerExperience(world: World, player: number): PlayerExperienceView {
  const carrier = ledgerCarrier(world, player);
  return (carrier === null ? undefined : world.tryGet(carrier, PlayerExperiences)) ?? NO_EXPERIENCE;
}

/** Add `amounts` under `key` to `player`'s flows. */
export function recordExperience(
  world: World,
  player: number | undefined,
  key: number,
  amounts: Partial<Record<ExperienceFlow, number>>,
): void {
  const carrier = ensureLedgerCarrier(world, player);
  if (carrier === null) return;
  if (!world.has(carrier, PlayerExperiences)) world.add(carrier, PlayerExperiences, emptyExperience());
  const counts = world.mut(carrier, PlayerExperiences);
  for (const flow of EXPERIENCE_FLOWS) {
    const amount = amounts[flow] ?? 0;
    if (amount !== 0) counts.flows[flow].set(key, (counts.flows[flow].get(key) ?? 0) + amount);
  }
}

/** Exclusive bound of a good id in a {@link workGoodKey}: two parts fill the 52 bits a number holds
 *  exactly. */
const WORK_GOOD_SPAN = 2 ** 26;

/** One number naming a good and the experience track of the work that made it: two trades may make one
 *  good. */
export function workGoodKey(track: number, goodType: number): number {
  return track * WORK_GOOD_SPAN + goodType;
}

/** The track and the good a {@link workGoodKey} names. */
export function workGoodOf(key: number): { readonly track: number; readonly goodType: number } {
  return { track: Math.floor(key / WORK_GOOD_SPAN), goodType: key % WORK_GOOD_SPAN };
}

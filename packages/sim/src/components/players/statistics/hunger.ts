import { type Fixed, fx, ZERO } from '../../../core/fixed.js';
import type { DeepReadonly, World } from '../../../ecs/world.js';
import { defineWorldSingleton } from '../../../ecs/world-singleton.js';
import type { NeedDrain } from '../../settler.js';
import { isValidPlayer } from '../ownership.js';

/**
 * What lowered the people's Energy, a fighter's apart: the time that passed, walking, and what they did.
 * A fighter's `deeds` are his blows and shots; anyone else's are mostly work. The order is persisted, as
 * the key of a history column.
 */
export const HUNGER_CAUSES = [
  'time',
  'walking',
  'deeds',
  'fighterTime',
  'fighterWalking',
  'fighterDeeds',
] as const;

export type HungerCause = (typeof HUNGER_CAUSES)[number];

/** A cause before the bearer's kind splits it. */
export type HungerSource = 'time' | 'walking' | 'deeds';

const FIGHTER_CAUSES: Readonly<Record<HungerSource, HungerCause>> = {
  time: 'fighterTime',
  walking: 'fighterWalking',
  deeds: 'fighterDeeds',
};

/** What the uses of one carried good did for its bearers' food bars. */
export interface EnergyAid {
  /** Sips or pinches taken. */
  uses: number;
  /** Food bars it gave back or kept from being lost. */
  energy: Fixed;
}

/** One player's food bars, a full bar being `ONE`. */
export interface PlayerHunger {
  /** Bars lost to each cause. */
  lost: Record<HungerCause, Fixed>;
  /** Bars the meals off a store, a heap, a ship's hold or the eater's own load gave back: neither the
   *  berries off a bush nor the food of a soldier's bag. */
  meals: Fixed;
  /** Good type -> what its uses did, for a carried good that spares food: mead and spices. */
  aids: Map<number, EnergyAid>;
}

/** Every player's hunger on one carrier, by player: walkers write it nearly every tick, and one lookup
 *  serves them all. Apart from the ledgers, so those writes fold no goods map into the sync digest. */
const hungerLedger = defineWorldSingleton<{ players: Map<number, PlayerHunger> }>(
  'HungerLedger',
  'players',
  () => ({ players: new Map() }),
  { simOnly: true },
);

function noHunger(): PlayerHunger {
  const lost = Object.fromEntries(HUNGER_CAUSES.map((cause) => [cause, ZERO])) as Record<HungerCause, Fixed>;
  return { lost, meals: ZERO, aids: new Map() };
}

const NO_HUNGER: DeepReadonly<PlayerHunger> = Object.freeze(noHunger());

/** `player`'s hunger; one nothing was counted for reads zeroes. */
export function playerHunger(world: World, player: number): DeepReadonly<PlayerHunger> {
  return hungerLedger.read(world).players.get(player) ?? NO_HUNGER;
}

/** The cause `source` counts as for a person whose bars run under `drain`: only a fighter's company bar
 *  stands still, and only fighters crew a siege engine. */
export function hungerCauseOf(drain: NeedDrain, source: HungerSource): HungerCause {
  return drain === 'hunger' || drain === 'body' || drain === 'held' ? FIGHTER_CAUSES[source] : source;
}

/** Change `player`'s hunger; nobody's people count nowhere. */
function writeHunger(world: World, player: number | undefined, apply: (hunger: PlayerHunger) => void): void {
  if (player === undefined || !isValidPlayer(player)) return;
  hungerLedger.write(world, ({ players }) => {
    let hunger = players.get(player);
    if (hunger === undefined) {
      hunger = noHunger();
      players.set(player, hunger);
    }
    apply(hunger);
  });
}

/** Count `lost` of a food bar that `source` took off one of `player`'s people, whose bars run under `drain`. */
export function recordHunger(
  world: World,
  player: number | undefined,
  drain: NeedDrain,
  source: HungerSource,
  lost: Fixed,
): void {
  if (lost === ZERO) return;
  const cause = hungerCauseOf(drain, source);
  writeHunger(world, player, (hunger) => {
    hunger.lost[cause] = fx.add(hunger.lost[cause], lost);
  });
}

/** Count the `energy` of a food bar a meal gave one of `player`'s people. */
export function recordMealEnergy(world: World, player: number | undefined, energy: Fixed): void {
  if (energy === ZERO) return;
  writeHunger(world, player, (hunger) => {
    hunger.meals = fx.add(hunger.meals, energy);
  });
}

/** Count `uses` of the carried `goodType` by one of `player`'s people and the `energy` of a food bar it gave
 *  or spared. */
export function recordEnergyAid(
  world: World,
  player: number | undefined,
  goodType: number,
  uses: number,
  energy: Fixed,
): void {
  if (uses === 0 && energy === ZERO) return;
  writeHunger(world, player, ({ aids }) => {
    const aid = aids.get(goodType);
    if (aid === undefined) aids.set(goodType, { uses, energy });
    else {
      aid.uses += uses;
      aid.energy = fx.add(aid.energy, energy);
    }
  });
}

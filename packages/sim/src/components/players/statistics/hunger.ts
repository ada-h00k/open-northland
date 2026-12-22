import { type Fixed, fx, ZERO } from '../../../core/fixed.js';
import { type DeepReadonly, defineComponent, type World } from '../../../ecs/world.js';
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

/** Food bars lost to each cause, a full bar being `ONE`. */
export type PlayerHunger = Record<HungerCause, Fixed>;

/** Every player's hunger on one carrier, by player: walkers write it nearly every tick, and one lookup
 *  serves them all. Apart from the ledgers, so those writes fold no goods map into the sync digest. */
const HungerLedger = defineComponent<{ players: Map<number, PlayerHunger> }>('HungerLedger', 'players', {
  simOnly: true,
});

function noHunger(): PlayerHunger {
  return Object.fromEntries(HUNGER_CAUSES.map((cause) => [cause, ZERO])) as PlayerHunger;
}

const NO_HUNGER: DeepReadonly<PlayerHunger> = Object.freeze(noHunger());

/** `player`'s hunger; one nothing was counted for reads zeroes. */
export function playerHunger(world: World, player: number): DeepReadonly<PlayerHunger> {
  return world.lowestValue(HungerLedger)?.players.get(player) ?? NO_HUNGER;
}

/** The cause `source` counts as for a person whose bars run under `drain`: only a fighter's company bar
 *  stands still. */
export function hungerCauseOf(drain: NeedDrain, source: HungerSource): HungerCause {
  return drain === 'body' || drain === 'held' ? FIGHTER_CAUSES[source] : source;
}

/**
 * Count `lost` of a food bar that `source` took off one of `player`'s people, whose bars run under
 * `drain`. Negative for a loss counted ahead of its cause and given back. Nobody's people count nowhere.
 */
export function recordHunger(
  world: World,
  player: number | undefined,
  drain: NeedDrain,
  source: HungerSource,
  lost: Fixed,
): void {
  if (lost === ZERO || player === undefined || !isValidPlayer(player)) return;
  let carrier = world.lowestEntityWith(HungerLedger);
  if (carrier === null) {
    carrier = world.create();
    world.add(carrier, HungerLedger, { players: new Map() });
  }
  const { players } = world.mut(carrier, HungerLedger);
  let hunger = players.get(player);
  if (hunger === undefined) {
    hunger = noHunger();
    players.set(player, hunger);
  }
  const cause = hungerCauseOf(drain, source);
  hunger[cause] = fx.add(hunger[cause], lost);
}

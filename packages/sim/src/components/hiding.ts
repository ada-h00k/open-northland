import { defineComponent, type Entity, type World } from '../ecs/world.js';
import { playerBit } from './match.js';
import { isValidPlayer, MAX_PLAYERS } from './players/ownership.js';

/** The bit of {@link Hiding} `seenBy` the animals of nobody share, past every player's. */
export const WILD_SIGHT_BIT = 1 << MAX_PLAYERS;

/**
 * A person who carries a good that hides its bearer while he keeps still (`equip.hidesAfterSeconds`).
 * `systems/conflict/effects/hiding.ts` keeps it on exactly those people.
 */
export const Hiding = defineComponent<{
  /** The tick he has kept still since; undefined while he walks, works or fights. */
  stillSince: number | undefined;
  /** The players who see him while he is hidden, as slot bits with {@link WILD_SIGHT_BIT}; undefined while he
   *  is not hidden and everybody does. */
  seenBy: number | undefined;
  /** The last tick a hand-to-hand blow or a throw he begins counts as struck from hiding, set as he comes out
   *  of it; undefined while he hides and once his first blow has landed. */
  ambushUntil: number | undefined;
  /** The percent of his walking pace he leaves his hiding at, a fighter with a hand-to-hand weapon alone: set
   *  as he hides, undefined again past `ambushUntil` or once that first blow has landed. */
  rushPacePct: number | undefined;
}>('Hiding', 'settlers', { simOnlyFields: ['stillSince', 'rushPacePct'] });

/** Whether `e` is hidden from `player`, or from the animals of nobody when that is undefined. */
export function hiddenFrom(world: World, player: number | undefined, e: Entity): boolean {
  const seenBy = world.tryGet(e, Hiding)?.seenBy;
  if (seenBy === undefined) return false;
  if (player === undefined) return (seenBy & WILD_SIGHT_BIT) === 0;
  return isValidPlayer(player) && (seenBy & playerBit(player)) === 0;
}

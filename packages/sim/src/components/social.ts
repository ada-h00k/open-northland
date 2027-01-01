import { defineComponent, type Entity, type World } from '../ecs/world.js';
import type { NodeId } from '../nav/terrain/index.js';
import { CurrentAtomic } from './settler.js';

/**
 * A gossip chat in progress: the pair walks together, then alternates the paired talk/listen atomics
 * (14/15) on adjacent cells, each animation pulse restoring `enjoyment`. Mirrored on both partners and
 * driven from the `seeker` half - the settler whose company need started the chat. `speaks` marks the half
 * that talks next round and flips each round, so both bodies animate over a long chat. A `pastime` chat is
 * idle chatter, which yields to work the moment a drive finds either half some; a `company` chat holds
 * both halves, since the seeker left its work for it or was ordered to talk. A `passing` chat holds them
 * too, for the single round two neighbours short of company take between their tasks. The last
 * two are one talk of a market merchant's, the seeker, with a customer, holding both all the way: the customer
 * walks up to him at his stalls in a `visit`, and the one short round of a `deal` earns his house a little and
 * sends him inside to see to the bargain.
 */
export const Chat = defineComponent<{
  partner: Entity;
  seeker: boolean;
  talking: boolean;
  speaks: boolean;
  kind: ChatKind;
}>('Chat', 'settlers');

export type ChatKind = 'pastime' | 'passing' | 'company' | MerchantChatKind;
export type MerchantChatKind = 'visit' | 'deal';

/** Whether a chat of `kind` is a market merchant's with a customer, at any stage of it. */
export function isMerchantChat(kind: ChatKind): kind is MerchantChatKind {
  return kind === 'visit' || kind === 'deal';
}

export function inPastimeChat(world: World, e: Entity): boolean {
  return world.tryGet(e, Chat)?.kind === 'pastime';
}

export function chatHoldsSettler(world: World, e: Entity): boolean {
  const kind = world.tryGet(e, Chat)?.kind;
  return kind !== undefined && kind !== 'pastime';
}

/** The paired talk/listen atomic ids - `logicdefines.inc` `MAP_MOVEABLES_ATOMIC_ACTION_TYPE_TALK = 14` /
 *  `LISTEN = 15`, bound per tribe in `tribetypes.ini` (`setatomic 5/6 14 "..._talk"`, `... 15 "..._listen"`). */
export const TALK_ATOMIC_ID = 14;
export const LISTEN_ATOMIC_ID = 15;

/** Whether `e` is currently playing its half of a chat round (a talk or listen atomic in flight). */
export function chatAtomicRunning(world: World, e: Entity): boolean {
  const atomic = world.tryGet(e, CurrentAtomic);
  return atomic !== undefined && (atomic.atomicId === TALK_ATOMIC_ID || atomic.atomicId === LISTEN_ATOMIC_ID);
}

/**
 * A short post-chat breather stamped on both halves when a chat ends: until tick `until` the settler
 * neither starts a chat nor may be pulled into one, so a freed settler beside an idle neighbour is not
 * re-grabbed in the very planner pass that freed it. The stamp expires in place, overwritten by the next
 * chat rather than removed.
 */
export const ChatCooldown = defineComponent<{ until: number }>('ChatCooldown', 'settlers', { simOnly: true });

/** Set after a search for a passing chat found nobody: until tick `until` the settler searches no
 *  partner in passing again. Unlike {@link ChatCooldown} it leaves the settler free to be chatted up. */
export const ChatSearchRest = defineComponent<{ until: number }>('ChatSearchRest', 'settlers', {
  simOnly: true,
});

/** Set on a settler who visits a market merchant: until tick `until` it visits none again. `from` is the node one
 *  with nothing to do was called from, where it goes back once the talk is over. */
export const VisitRest = defineComponent<{ until: number; from?: NodeId }>('VisitRest', 'settlers', {
  simOnly: true,
});

/** Set on a market merchant as he calls a customer or takes up a deal inside: until tick `until` he waits for his
 *  next customer before he sees to another, and idle neighbours do not draw him into chatter. `talked` once he had
 *  the talk: a deal the house has open is his to see to. */
export const CustomerWait = defineComponent<{ until: number; talked?: true }>('CustomerWait', 'settlers', {
  simOnly: true,
});

export function waitsForCustomer(world: World, tick: number, e: Entity): boolean {
  return (world.tryGet(e, CustomerWait)?.until ?? 0) > tick;
}

/** Whether a market merchant has talked to a customer since his last deal. */
export function hasTalkedToCustomer(world: World, e: Entity): boolean {
  return world.tryGet(e, CustomerWait)?.talked === true;
}

/**
 * The tick from which a settler has done nothing but stand idle or chat, which the idle-chat rung waits
 * out before its first chat. Stamped on the settler's first idle-chat try, removed by {@link endIdleStreak}.
 */
export const IdleSince = defineComponent<{ since: number }>('IdleSince', 'settlers', { simOnly: true });

/** Restart `e`'s idle count as a walk or clip starts. A chat keeps it, as the original's talk task keeps
 *  its idle count. */
export function endIdleStreak(world: World, e: Entity): void {
  if (world.has(e, IdleSince) && !world.has(e, Chat)) world.remove(e, IdleSince);
}

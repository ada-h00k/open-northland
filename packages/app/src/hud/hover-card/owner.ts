import { teamSwatchHex } from '@open-northland/client-shell/accessibility/team-colour';
import type { DiplomacyState } from '@open-northland/sim';
import { ownerPlayerOf, type SnapshotEntity } from '@open-northland/world/game/snapshot/index';
import { ownedByAnotherSeat, pickableSeat, type ViewerSeat } from '@open-northland/world/game/viewer-seat';
import type { HoverOwner } from './model.js';

/** Whose the thing under the cursor is, read against the seat the view shows. */
export interface HoverOwnerContext {
  /** The viewer's own things, or every one on the whole map, show their store. */
  readonly viewer: ViewerSeat;
  /** Whether the viewer only watches: nothing is theirs, so the card names every owner, the followed
   *  seat's too. Absent, the viewer plays. */
  readonly watching?: (() => boolean) | undefined;
  /** The seat's name in play (`seatNameMap`); absent, the card numbers the seat. */
  readonly seatNameOf?: ((player: number) => string | undefined) | undefined;
  /** The viewer seat's stance toward `owner`; absent, the card names the owner without one. */
  readonly diplomacyStance?: ((owner: number) => DiplomacyState) | undefined;
  /** Owner slot to team-colour slot; default identity. */
  readonly playerColourOf?: ((player: number) => number) | undefined;
}

/** Whether another seat owns it, which keeps its goods, its route and its training off the card. */
export function isForeign(ent: SnapshotEntity, ctx: HoverOwnerContext): boolean {
  return ownedByAnotherSeat(ownerPlayerOf(ent), pickableSeat(ctx.viewer));
}

/** The owner the card names, or null for a player's own thing and an ownerless one (a scene's ruin or
 *  stray). The stance is told only toward another seat than the one the view shows. */
export function namedOwner(ent: SnapshotEntity, ctx: HoverOwnerContext): HoverOwner | null {
  const player = ownerPlayerOf(ent);
  if (player === undefined) return null;
  if (player === pickableSeat(ctx.viewer) && ctx.watching?.() !== true) return null;
  const name = ctx.seatNameOf?.(player);
  return {
    player,
    ...(name !== undefined ? { name } : {}),
    stance: isForeign(ent, ctx) ? (ctx.diplomacyStance?.(player) ?? null) : null,
    colour: teamSwatchHex(ctx.playerColourOf?.(player) ?? player),
  };
}

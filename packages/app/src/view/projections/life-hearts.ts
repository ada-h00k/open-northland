import { teamColour } from '@open-northland/client-shell/accessibility/team-colour';
import { PLAYER_SWATCH_COLORS } from '@open-northland/content/catalog/roster';
import type { LifeHeart } from '@open-northland/render';
import { bucketedWhere, type TileBox, type WorldSnapshot } from '@open-northland/sim';
import {
  healthOf,
  isSettler,
  ownerPlayerOf,
  type SnapshotEntity,
  settlerTribeOf,
} from '@open-northland/world/game/snapshot/index';
import { ownedByAnotherSeat } from '@open-northland/world/game/viewer-seat';
import { overheadMarks } from './overhead-marks.js';

const UNKNOWN_PLAYER_HEART_COLOUR = 0xffffff;

/** What the projection resolves outside the snapshot. */
export interface LifeHeartInputs {
  readonly isLivestockTribe: (tribe: number) => boolean;
  /** Owner slot to swatch slot; absent = identity. */
  readonly playerColourOf?: ((player: number) => number) | undefined;
  readonly selected?: ReadonlySet<number> | undefined;
  /** The seat whose selected people show their heart; null or absent on a spectator's whole map, where
   *  every selected person shows it. */
  readonly viewer?: number | null | undefined;
}

/**
 * One faction-coloured heart per unit, filled to its remaining life fraction, ascending by id. Only units
 * standing in `box` are read; no box reads the whole map. Source basis: the permanent heart over claimed
 * stock is observed in the original. Original behavior (reading, unconfirmed against the running
 * original): a person wears it only while his own player has him selected, however wounded. A spectator
 * watching the whole map sees it over any selected person.
 */
export function computeLifeHearts(
  snapshot: WorldSnapshot,
  inputs: LifeHeartInputs,
  box?: TileBox,
): LifeHeart[] {
  const candidates = { wearers: UNASKED_WEARERS, selected: inputs.selected };
  return overheadMarks(snapshot, candidates, box, (e, { x, y }): LifeHeart | undefined => {
    if (!isSettler(e)) return undefined;
    const player = ownerPlayerOf(e);
    if (player === undefined) return undefined; // wild - no faction, no heart
    const tribe = settlerTribeOf(e);
    if (tribe === undefined || !wearsHeart(e.id, player, tribe, inputs)) return undefined;
    const slot = inputs.playerColourOf?.(player) ?? player;
    const swatch = PLAYER_SWATCH_COLORS[slot % PLAYER_SWATCH_COLORS.length];
    const colour = swatch === undefined ? UNKNOWN_PLAYER_HEART_COLOUR : teamColour(swatch);
    return { id: e.id, x, y, colour, life: lifeFractionOf(e) };
  });
}

/** The owned units that may wear a heart whatever the selection: every owned animal (the stock test is
 *  content's, so the reader applies it). */
const UNASKED_WEARERS = bucketedWhere(
  mayWearUnasked,
  'heart wearers',
  { values: ['Settler', 'Owner', 'Health'], presence: ['Person'] },
  'few',
);

function mayWearUnasked(e: SnapshotEntity): boolean {
  if (!isSettler(e) || ownerPlayerOf(e) === undefined || settlerTribeOf(e) === undefined) return false;
  return e.components.Person === undefined;
}

/** Claimed stock always; a person only while selected by his own player or a whole-map spectator. */
function wearsHeart(id: number, player: number, tribe: number, inputs: LifeHeartInputs): boolean {
  if (inputs.isLivestockTribe(tribe)) return true;
  return inputs.selected?.has(id) === true && !ownedByAnotherSeat(player, inputs.viewer ?? null);
}

/** The unit's `Health` as a `[0, 1]` fill level; a missing or empty pool projects as full. */
function lifeFractionOf(e: SnapshotEntity): number {
  const health = healthOf(e);
  if (health === undefined || health.max <= 0) return 1;
  return Math.max(0, Math.min(1, health.hitpoints / health.max));
}

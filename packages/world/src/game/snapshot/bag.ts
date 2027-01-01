import { num } from './base.js';

/** One carried unit as a snapshot tells it. */
export interface BagUnit {
  readonly goodType: number;
  readonly degreeOfUse: number | undefined;
}

type RawUnit =
  | { readonly goodType?: unknown; readonly degreeOfUse?: unknown; readonly holds?: unknown }
  | null
  | undefined;

function unitOf(raw: RawUnit): BagUnit[] {
  const goodType = num(raw?.goodType);
  return goodType === undefined ? [] : [{ goodType, degreeOfUse: num(raw?.degreeOfUse) }];
}

/** The units one place of a snapshot's `Equipment.misc` row carries: those a bundle there holds (provisions),
 *  else its own; none for an empty place. */
export function bagUnitsAt(slot: unknown): readonly BagUnit[] {
  const raw = slot as RawUnit;
  return Array.isArray(raw?.holds) ? (raw.holds as RawUnit[]).flatMap(unitOf) : unitOf(raw);
}

/** Every unit of a snapshot's `Equipment.misc` row ({@link bagUnitsAt}). */
export function bagUnitsOf(misc: unknown): readonly BagUnit[] {
  return Array.isArray(misc) ? misc.flatMap(bagUnitsAt) : [];
}

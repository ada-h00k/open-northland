import {
  type MenuSettings,
  patchStoredSettings,
  readStoredSettings,
} from '@open-northland/client-shell/settings/store';

/** What was last chosen for a side of a ranked game or of training, in this room or another. */
export type KeptSide = Pick<
  MenuSettings,
  'rankedNation' | 'rankedNationDraw' | 'rankedNations' | 'rankedColor'
>;

/** Where a side's choices are kept from one game to the next. */
export interface SideMemory {
  read(): KeptSide;
  keep(next: Partial<KeptSide>): void;
}
/** The player's own, for every ranked game. */
export const STORED_SIDE: SideMemory = { read: readStoredSettings, keep: patchStoredSettings };

/** What of `kept` a match may draw from: the one nation or those to draw from, as far as `pool` has them.
 *  Without any that is the first nation, and all of them for a draw. */
export function wantedNations(
  { rankedNation, rankedNationDraw, rankedNations }: KeptSide,
  pool: readonly number[],
): readonly number[] {
  const wanted = pool.filter((nation) =>
    rankedNationDraw ? rankedNations.includes(nation) : nation === rankedNation,
  );
  if (wanted.length > 0) return wanted;
  return rankedNationDraw ? pool : pool.slice(0, 1);
}

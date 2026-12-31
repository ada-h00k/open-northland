import type { MenuSettings } from '@open-northland/client-shell/settings/store';

/** The nations last chosen for a side of a ranked game or of training, in this room or another. */
export type KeptNations = Pick<MenuSettings, 'rankedNation' | 'rankedNationDraw' | 'rankedNations'>;

/** What of `kept` a match may draw from: the one nation or those to draw from, as far as `pool` has them.
 *  Without any that is the first nation, and all of them for a draw. */
export function wantedNations(
  { rankedNation, rankedNationDraw, rankedNations }: KeptNations,
  pool: readonly number[],
): readonly number[] {
  const wanted = pool.filter((nation) =>
    rankedNationDraw ? rankedNations.includes(nation) : nation === rankedNation,
  );
  if (wanted.length > 0) return wanted;
  return rankedNationDraw ? pool : pool.slice(0, 1);
}

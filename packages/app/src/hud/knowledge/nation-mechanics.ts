import { PRAYER_SITE } from '@open-northland/data';
import type { KnowledgeBase, KnowledgeBuilding } from '@open-northland/world-view/knowledge/model';
import { nationHas } from './nations.js';

/** The articles that tell how a house only one nation has, or uses its own way, works. */
export type MechanicArticle = 'bazaar' | 'hunter-hut' | 'pyramid' | 'rites';

const hasRites = (base: KnowledgeBase, tribe: number): boolean =>
  base.content.tribes.some((row) => row.typeId === tribe && row.templeRites !== undefined);

/** The article on how `house` works for `tribe`; null for a house every nation runs alike. */
export function houseMechanic(
  base: KnowledgeBase,
  house: Pick<KnowledgeBuilding, 'row'>,
  tribe: number,
): MechanicArticle | null {
  const { row } = house;
  if (row.game !== undefined) return 'hunter-hut';
  if (row.market !== undefined) return 'bazaar';
  if (row.sandstorm !== undefined) return 'pyramid';
  return row.prayerSite === PRAYER_SITE.temple && hasRites(base, tribe) ? 'rites' : null;
}

/** The articles of the houses among `houses` that `tribe` may build. */
export function mechanicsOf(
  base: KnowledgeBase,
  houses: readonly KnowledgeBuilding[],
  tribe: number,
): readonly MechanicArticle[] {
  const own = houses.filter((house) => nationHas(base, { kind: 'building', id: house.id }, tribe));
  return [...new Set(own.flatMap((house) => houseMechanic(base, house, tribe) ?? []))];
}

import type { BuildingType } from '@open-northland/data';
import { formatMessage, formatNumber, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';

/** What a house's own bonus adds to each cycle worked in it, naming the goods it is kept to; empty for a house
 *  with none. */
export function houseBonusText(
  house: Pick<BuildingType, 'productionBonus'> | undefined,
  goodLabel: (goodType: number) => string,
): string {
  const bonus = house?.productionBonus;
  if (bonus === undefined) return '';
  const copy = messages().hud.buildingPanel;
  const units = formatNumber(bonus.tenths / systems.OUTPUT_TENTHS_PER_UNIT, 1);
  if (bonus.goodTypes.length === 0) return formatMessage(copy.houseBonus, { units });
  return formatMessage(copy.houseBonusGoods, { units, goods: bonus.goodTypes.map(goodLabel).join(', ') });
}

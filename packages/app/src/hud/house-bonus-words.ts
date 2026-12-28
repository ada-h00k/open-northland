import type { BuildingType } from '@open-northland/data';
import { formatMessage, formatNumber, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';

/** What a house's own bonus adds to each cycle worked in it; empty for a house with none. */
export function houseBonusText(house: Pick<BuildingType, 'productionBonusTenths'> | undefined): string {
  const tenths = house?.productionBonusTenths;
  if (tenths === undefined) return '';
  const units = formatNumber(tenths / systems.OUTPUT_TENTHS_PER_UNIT, 1);
  return formatMessage(messages().hud.buildingPanel.houseBonus, { units });
}

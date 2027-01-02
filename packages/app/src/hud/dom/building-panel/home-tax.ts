import { formatMessage, messages } from '@open-northland/i18n';
import type { HomeTaxModel } from '../../details-panel/model/index.js';
import type { BuildingPanelDeps } from './actions.js';
import { createGoodLineSection, type GoodLineSection } from './good-line-section.js';

const FULL_PCT = 100;

/** What the tax line says beside the count: when a unit falls, and nothing while one lies there. */
export function nextTax({ lies, minutesLeft, payers }: HomeTaxModel): string {
  const copy = messages().hud.buildingPanel.homeTax;
  if (lies) return '';
  if (payers === 0 || minutesLeft === null) return copy.nobodyPays;
  return formatMessage(copy.next, { minutes: minutesLeft });
}

/** The tax of a home: the unit that lies there, or the rule filling toward it. */
export function createHomeTaxSection(deps: Pick<BuildingPanelDeps, 'icons'>): GoodLineSection {
  return createGoodLineSection(deps.icons, ({ homeTax: tax }) => {
    if (tax === null) return null;
    const copy = messages().hud.buildingPanel.homeTax;
    return {
      title: copy.title,
      line: {
        goodId: tax.goodId,
        label: tax.label,
        value: tax.lies ? '1/1' : '0/1',
        aside: nextTax(tax),
        fill: `${tax.lies ? FULL_PCT : tax.pct}%`,
        tooltip: formatMessage(copy.tooltip, { payers: tax.payers, families: tax.families }),
      },
    };
  });
}

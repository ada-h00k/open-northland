import { formatMessage, messages } from '@open-northland/i18n';
import { element, setHidden } from '@open-northland/ui/parts/dom';
import { createSection } from '@open-northland/ui/parts/section';
import type { BuildingPanelModel, HomeTaxModel } from '../../details-panel/model/index.js';
import type { BuildingPanelDeps } from './actions.js';
import { createGoodLine } from './good-line.js';

/** The tax of a home: the unit that lies there, or the rule filling toward it. */
export interface HomeTaxSection {
  readonly element: HTMLElement;
  update(model: BuildingPanelModel): void;
}

const FULL_PCT = 100;

/** What the tax line says beside the count: when a unit falls, and nothing while one lies there. */
export function nextTax({ lies, minutesLeft, payers }: HomeTaxModel): string {
  const copy = messages().hud.buildingPanel.homeTax;
  if (lies) return '';
  if (payers === 0 || minutesLeft === null) return copy.nobodyPays;
  return formatMessage(copy.next, { minutes: minutesLeft });
}

export function createHomeTaxSection(deps: Pick<BuildingPanelDeps, 'icons'>): HomeTaxSection {
  const title = createSection();
  const line = createGoodLine(deps.icons);
  const list = element('ul', 'on-manifest');
  list.append(line.element);
  const root = element('div', '');
  root.append(title.element, list);

  return {
    element: root,
    update(model): void {
      const tax = model.homeTax;
      setHidden(root, tax === null);
      if (tax === null) return;
      const copy = messages().hud.buildingPanel.homeTax;
      title.update(copy.title);
      line.update({
        goodId: tax.goodId,
        label: tax.label,
        value: tax.lies ? '1/1' : '0/1',
        aside: nextTax(tax),
        fill: `${tax.lies ? FULL_PCT : tax.pct}%`,
        tooltip: formatMessage(copy.tooltip, { payers: tax.payers, families: tax.families }),
        muted: false,
      });
    },
  };
}

import { formatMessage, messages } from '@open-northland/i18n';
import { element, setHidden } from '@open-northland/ui/parts/dom';
import { createSection } from '@open-northland/ui/parts/section';
import type { BuildingPanelModel } from '../../details-panel/model/index.js';
import { stormWords } from '../../storm-words.js';
import type { BuildingPanelDeps } from './actions.js';
import { createGoodLine } from './good-line.js';

/** What the house has stirred up toward its next sandstorm, its rule filling as the priests pray. */
export interface StormChargeSection {
  readonly element: HTMLElement;
  update(model: BuildingPanelModel): void;
}

export function createStormChargeSection(deps: Pick<BuildingPanelDeps, 'icons'>): StormChargeSection {
  const title = createSection();
  const list = element('ul', 'on-manifest');
  const line = createGoodLine(deps.icons);
  list.append(line.element);
  const root = element('div', '');
  root.append(title.element, list);

  const update = (model: BuildingPanelModel): void => {
    const charge = model.stormCharge;
    setHidden(root, charge === null);
    if (charge === null) return;
    const copy = messages().hud.sandstorm;
    title.update(copy.name);
    line.update({
      goodId: charge.goodId,
      label: charge.label,
      value: `${charge.pct}%`,
      fill: `${charge.pct}%`,
      tooltip: `${charge.ready ? copy.ready : formatMessage(copy.charging, { pct: charge.pct })}\n${stormWords(charge.power)}`,
      muted: false,
    });
  };

  return { element: root, update };
}

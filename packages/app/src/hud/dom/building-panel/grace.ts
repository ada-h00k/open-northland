import { formatMessage, messages } from '@open-northland/i18n';
import { riteIconMarkup } from '@open-northland/ui/parts/button-icon';
import { element, setHidden, setTip, write } from '@open-northland/ui/parts/dom';
import { meterFill } from '@open-northland/ui/parts/meter-row';
import { createSection } from '@open-northland/ui/parts/section';
import type { BuildingPanelModel } from '../../details-panel/model/index.js';
import type { BuildingPanelDeps } from './actions.js';
import { createGoodLine } from './good-line.js';

/** The grace the owner's temples share, and how many of this one's priests gather it, which each priest's own
 *  panel sets. The rites it pays for are called from the Actions sheet. */
export interface GraceSection {
  readonly element: HTMLElement;
  update(model: BuildingPanelModel): void;
}

export function createGraceSection(deps: Pick<BuildingPanelDeps, 'icons'>): GraceSection {
  const title = createSection();
  const line = createGoodLine(deps.icons);
  // Grace is no good and has no icon among them.
  const well = line.element.querySelector('.on-good-well');
  if (well !== null) well.innerHTML = riteIconMarkup('grace', 'on-grace__icon');
  const list = element('ul', 'on-manifest');
  list.append(line.element);
  const gatherers = element('p', 'on-grace');
  const root = element('div', '');
  root.append(title.element, list, gatherers);

  return {
    element: root,
    update(model): void {
      const shown = model.templeRites;
      setHidden(root, shown === null);
      if (shown === null) return;
      const copy = messages().hud.buildingPanel.rites;
      const { graceMax, gracePerUnit } = shown.rules;
      title.update(copy.title);
      line.update({
        goodId: undefined,
        label: copy.grace,
        value: `${shown.grace}/${graceMax}`,
        fill: meterFill(shown.grace, graceMax),
        tooltip: formatMessage(copy.graceTooltip, { good: shown.good, grace: gracePerUnit }),
      });
      write(gatherers, formatMessage(copy.gatherers, { gatherers: shown.gatherers, priests: shown.priests }));
      setTip(gatherers, copy.gatherersTooltip);
    },
  };
}

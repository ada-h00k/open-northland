import { formatMessage, messages } from '@open-northland/i18n';
import { riteIconMarkup } from '@open-northland/ui/parts/button-icon';
import { meterFill } from '@open-northland/ui/parts/meter-row';
import type { BuildingPanelDeps } from './actions.js';
import { createGoodLineSection, type GoodLineSection } from './good-line-section.js';

/** The grace the owner's temples share. The rites it pays for are called from the Actions sheet. */
export function createGraceSection(deps: Pick<BuildingPanelDeps, 'icons'>): GoodLineSection {
  const section = createGoodLineSection(deps.icons, ({ templeGrace }) => {
    if (templeGrace === null) return null;
    const copy = messages().hud.buildingPanel.rites;
    const { graceMax, gracePerUnit } = templeGrace.rules;
    return {
      title: copy.title,
      line: {
        goodId: undefined,
        label: copy.grace,
        value: `${templeGrace.grace}/${graceMax}`,
        fill: meterFill(templeGrace.grace, graceMax),
        tooltip: formatMessage(copy.graceTooltip, { good: templeGrace.good, grace: gracePerUnit }),
      },
    };
  });
  // Grace is no good and has no icon among them.
  const well = section.element.querySelector('.on-good-well');
  if (well !== null) well.innerHTML = riteIconMarkup('grace', 'on-grace__icon');
  return section;
}

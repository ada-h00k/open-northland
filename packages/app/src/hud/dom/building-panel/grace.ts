import { formatMessage, messages } from '@open-northland/i18n';
import { components } from '@open-northland/sim';
import { riteIconMarkup } from '@open-northland/ui/parts/button-icon';
import { element, setHidden, write } from '@open-northland/ui/parts/dom';
import { meterFill } from '@open-northland/ui/parts/meter-row';
import { createSection } from '@open-northland/ui/parts/section';
import { createSegmented, type SegmentedOption } from '@open-northland/ui/parts/segmented';
import type { BuildingPanelModel } from '../../details-panel/model/index.js';
import type { BuildingPanelDeps } from './actions.js';
import { createGoodLine } from './good-line.js';

/** The grace the owner's temples share, and what this one's priests do. The rites it pays for are called from
 *  the Actions sheet. */
export interface GraceSection {
  readonly element: HTMLElement;
  update(model: BuildingPanelModel): void;
}

export function createGraceSection(deps: Pick<BuildingPanelDeps, 'icons' | 'building'>): GraceSection {
  let building: number | null = null;
  const title = createSection();
  const line = createGoodLine(deps.icons);
  // Grace is no good and has no icon among them.
  const well = line.element.querySelector('.on-good-well');
  if (well !== null) well.innerHTML = riteIconMarkup('grace', 'on-grace__icon');
  const list = element('ul', 'on-manifest');
  list.append(line.element);
  const label = element('span', '');
  const duties = createSegmented(components.PRIEST_DUTIES, '', (duty) => {
    if (building !== null) deps.building.setPriestDuty(building, duty);
  });
  duties.element.classList.add('on-segmented--auto');
  const controls = element('div', 'on-grace');
  controls.append(label, duties.element);
  const root = element('div', '');
  root.append(title.element, list, controls);

  return {
    element: root,
    update(model): void {
      const shown = model.templeRites;
      building = model.entityId;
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
      write(label, copy.work);
      const option = (duty: components.PriestDuty): SegmentedOption => ({
        label: copy.duties[duty].label,
        tooltip: formatMessage(copy.duties[duty].tooltip, { good: shown.good }),
      });
      const options = { bless: option('bless'), both: option('both'), grace: option('grace') };
      duties.update(options, shown.duty, copy.work);
    },
  };
}

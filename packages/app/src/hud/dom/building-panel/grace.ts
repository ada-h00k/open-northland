import { BUTTON_ICONS, type ButtonIcon } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import { buttonIconMarkup } from '@open-northland/ui/parts/button-icon';
import { element, setHidden, setTip, write } from '@open-northland/ui/parts/dom';
import { meterFill } from '@open-northland/ui/parts/meter-row';
import { createSection } from '@open-northland/ui/parts/section';
import { createSwitch } from '@open-northland/ui/parts/switch';
import type { BuildingPanelModel } from '../../details-panel/model/index.js';
import type { BuildingPanelDeps } from './actions.js';
import { createGoodLine } from './good-line.js';

/** The grace the owner's temples share, and the switch that sets this one's priests to gather it. The rites it
 *  pays for are called from the Actions sheet. */
export interface GraceSection {
  readonly element: HTMLElement;
  update(model: BuildingPanelModel): void;
}

/** The picture of the grace, which is no good and has no icon among them. */
const GRACE_ICON: ButtonIcon = 'candle';

export function createGraceSection(deps: Pick<BuildingPanelDeps, 'icons' | 'building'>): GraceSection {
  let building: number | null = null;
  const title = createSection();
  const line = createGoodLine(deps.icons);
  const well = line.element.querySelector('.on-good-well');
  if (well !== null) well.innerHTML = buttonIconMarkup(BUTTON_ICONS.indexOf(GRACE_ICON), 'on-grace__icon');
  const list = element('ul', 'on-manifest');
  list.append(line.element);
  const label = element('span', 'on-building-minimum__good');
  const burn = createSwitch('', '', (on) => {
    if (building !== null) deps.building.setTempleBurning(building, on);
  });
  const controls = element('div', 'on-ledger on-ledger--ctl on-grace');
  controls.append(label, burn.element);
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
      write(label, copy.burn);
      const tip = formatMessage(copy.burnTooltip, { good: shown.good });
      setTip(label, tip);
      burn.element.setAttribute('aria-label', copy.burn);
      setTip(burn.element, tip);
      burn.update(shown.burning, true);
    },
  };
}

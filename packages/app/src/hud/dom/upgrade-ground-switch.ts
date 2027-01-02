import { messages } from '@open-northland/i18n';
import { setAttribute, setTip } from '@open-northland/ui/parts/dom';
import { attachTipLayer, type TipChip } from '@open-northland/ui/parts/tip-layer';
import { createStripButton } from './strip-button.js';

/** The button in the placement strip that lets the held building ignore the ground upgrades need. */
export interface UpgradeGroundSwitch {
  /** Show the button pressed or not, or hide it for null. */
  show(on: boolean | null): void;
  dispose(): void;
}

/** `keyLabel` names the key of the same switch, null unbound. */
export function createUpgradeGroundSwitch(
  mount: (row: HTMLElement) => void,
  keyLabel: () => string | null,
  tooltip: TipChip,
  onToggle: () => void,
): UpgradeGroundSwitch {
  const copy = messages().hud.construction;
  const element = document.createElement('div');
  element.className = 'on-strip__toggles';
  element.hidden = true;
  const button = createStripButton('on-strip__toggle', '', onToggle);
  setTip(button, copy.levelPlotTip);
  const text = document.createElement('span');
  text.textContent = copy.levelPlot;
  const key = document.createElement('kbd');
  key.className = 'on-key';
  button.append(text, key);
  element.append(button);
  const tips = attachTipLayer(element, tooltip);
  mount(element);
  return {
    show: (on) => {
      if (on === null) {
        tips.hide();
        element.hidden = true;
        return;
      }
      setAttribute(button, 'aria-pressed', String(on));
      const label = keyLabel();
      key.hidden = label === null;
      key.textContent = label ?? '';
      element.hidden = false;
    },
    dispose: () => {
      tips.dispose();
      element.remove();
    },
  };
}

import { BUTTON_ICONS } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import { buttonIconMarkup } from '@open-northland/ui/parts/button-icon';
import { element, setChildren, setTip } from '@open-northland/ui/parts/dom';
import { type GoodIconPainter, goodIconMarkup } from '@open-northland/ui/parts/good-slot';
import type { ActiveEffect } from '../../details-panel/model/index.js';
import { countdownText } from '../countdown.js';

/** Design px of an effect's icon: under the section title's line, so a shown row moves nothing. */
const EFFECT_ICON_PX = 16;

/** An effect's tooltip: what it does, and how long it still lasts when it runs out on its own. */
export function effectTooltip(effect: ActiveEffect): string {
  if (effect.secondsLeft === null) return effect.text;
  const left = formatMessage(messages().hud.effects.timeLeft, { time: countdownText(effect.secondsLeft) });
  return `${effect.text} ${left}`;
}

/** The icons of the effects acting on a person, one each with its tooltip. Empty, it takes no room. */
export interface EffectsRow {
  readonly element: HTMLElement;
  update(effects: readonly ActiveEffect[]): void;
}

export function createEffectsRow(icons: GoodIconPainter): EffectsRow {
  const root = element('span', 'on-effects');
  let shown = '';
  let cells: HTMLElement[] = [];
  const cellOf = (effect: ActiveEffect): HTMLElement => {
    const { icon } = effect;
    if (icon.kind === 'picture') {
      return element(
        'span',
        'on-effect',
        buttonIconMarkup(BUTTON_ICONS.indexOf(icon.name), 'on-effect__picture'),
      );
    }
    const cell = element('span', 'on-effect', goodIconMarkup(EFFECT_ICON_PX));
    const frame = cell.querySelector('.on-good__frame');
    if (frame instanceof HTMLElement) icons(frame, icon.goodId, EFFECT_ICON_PX);
    return cell;
  };
  return {
    element: root,
    update(effects): void {
      const key = effects
        .map(({ kind, icon }) => `${kind}:${icon.kind === 'good' ? icon.goodId : icon.name}`)
        .join(',');
      if (key !== shown) {
        shown = key;
        cells = effects.map(cellOf);
        setChildren(root, cells);
      }
      effects.forEach((effect, index) => {
        const cell = cells[index];
        if (cell !== undefined) setTip(cell, effectTooltip(effect));
      });
    },
  };
}

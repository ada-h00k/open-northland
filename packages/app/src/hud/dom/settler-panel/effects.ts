import { formatMessage, messages } from '@open-northland/i18n';
import { element, setAttribute, setChildren, setTip, write } from '@open-northland/ui/parts/dom';
import { effectIconMarkup } from '@open-northland/ui/parts/effect-icon';
import { countdownText } from '../../countdown.js';
import type { ActiveEffect, ActiveEffectTone } from '../../details-panel/model/index.js';

/** The cells the strip beside the equipment holds: as many as fit the height of the two socket rows. */
export const EFFECT_STRIP_CELLS = 3;

/** One cell of the strip: an effect, or the last cell standing for the effects that did not fit. */
export type EffectCell =
  | { readonly kind: 'effect'; readonly effect: ActiveEffect }
  | { readonly kind: 'more'; readonly effects: readonly ActiveEffect[] };

/** The strip's cells: every effect while they fit, else the first ones and a last cell for the rest, so
 *  the strip never grows past the equipment. */
export function effectCells(effects: readonly ActiveEffect[]): readonly EffectCell[] {
  const one = (effect: ActiveEffect): EffectCell => ({ kind: 'effect', effect });
  if (effects.length <= EFFECT_STRIP_CELLS) return effects.map(one);
  const shown = EFFECT_STRIP_CELLS - 1;
  return [...effects.slice(0, shown).map(one), { kind: 'more', effects: effects.slice(shown) }];
}

/** The seal an effect's glyph sits on: a notice's wax for what harms or helps, the bronze rim of the rest of
 *  the panel for what the map set. */
const TONE_CLASS: Readonly<Record<ActiveEffectTone, string>> = {
  danger: 'on-seal on-seal--danger',
  warn: 'on-seal on-seal--warn',
  boon: 'on-seal',
  rule: 'on-effect--rule',
};

/** An effect's tooltip: its name, what it changes, then how long it still lasts or what ends it. */
export function effectTooltip(effect: ActiveEffect): string {
  const lines = [effect.title, effect.text];
  if (effect.secondsLeft !== null) {
    lines.push(formatMessage(messages().hud.effects.timeLeft, { time: countdownText(effect.secondsLeft) }));
  } else if (effect.until !== null) {
    lines.push(effect.until);
  }
  return lines.join('\n');
}

/** A cell's tooltip; the last cell's lists the effects it stands for. */
export function cellTooltip(cell: EffectCell): string {
  return cell.kind === 'effect' ? effectTooltip(cell.effect) : cell.effects.map(effectTooltip).join('\n\n');
}

/** What decides a cell's element: a change rebuilds the strip, anything else patches its tooltips. */
function cellKey(cell: EffectCell): string {
  return cell.kind === 'effect' ? cell.effect.kind : `+${cell.effects.length}`;
}

/** The states acting on a person, a column of icons beside the equipment, each with its tooltip. Its
 *  room is kept while it is empty, so a shown effect moves nothing. */
export interface EffectsStrip {
  readonly element: HTMLElement;
  update(effects: readonly ActiveEffect[]): void;
}

export function createEffectsStrip(): EffectsStrip {
  const root = element('div', 'on-effects');
  setAttribute(root, 'role', 'list');
  let shown = '';
  let nodes: HTMLElement[] = [];
  const nodeOf = (cell: EffectCell): HTMLElement => {
    if (cell.kind === 'more') {
      const node = element('span', `on-effect ${TONE_CLASS.rule}`);
      write(node, `+${cell.effects.length}`);
      return node;
    }
    const { effect } = cell;
    return element('span', `on-effect ${TONE_CLASS[effect.tone]}`, effectIconMarkup(effect.kind));
  };
  return {
    element: root,
    update(effects): void {
      const cells = effectCells(effects);
      const key = cells.map(cellKey).join(',');
      if (key !== shown) {
        shown = key;
        nodes = cells.map(nodeOf);
        for (const node of nodes) {
          node.tabIndex = 0;
          setAttribute(node, 'role', 'listitem');
        }
        setChildren(root, nodes);
      }
      cells.forEach((cell, index) => {
        const node = nodes[index];
        if (node === undefined) return;
        setAttribute(
          node,
          'aria-label',
          cell.kind === 'effect'
            ? cell.effect.title
            : formatMessage(messages().hud.effects.more, { count: cell.effects.length }),
        );
        setTip(node, cellTooltip(cell));
      });
    },
  };
}

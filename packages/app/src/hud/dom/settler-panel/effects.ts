import { formatMessage, messages } from '@open-northland/i18n';
import { element, setAttribute, setChildren, setReadout, write } from '@open-northland/ui/parts/dom';
import { EFFECT_GLYPH } from '@open-northland/ui/parts/effect-icon';
import { countdownText } from '../../countdown.js';
import type { ActiveEffect } from '../../details-panel/model/index.js';

/** The marks the strip holds in its two columns. */
export const EFFECT_STRIP_CELLS = 8;

/** One cell: an effect, or the ones the strip has no room for. */
export type EffectCell =
  | { readonly kind: 'effect'; readonly effect: ActiveEffect }
  | { readonly kind: 'more'; readonly effects: readonly ActiveEffect[] };

/** The cells the effects take: each its own while they fit, else the last cell stands for the rest. */
export function effectCells(effects: readonly ActiveEffect[]): readonly EffectCell[] {
  const one = (effect: ActiveEffect): EffectCell => ({ kind: 'effect', effect });
  if (effects.length <= EFFECT_STRIP_CELLS) return effects.map(one);
  const shown = EFFECT_STRIP_CELLS - 1;
  return [...effects.slice(0, shown).map(one), { kind: 'more', effects: effects.slice(shown) }];
}

/** What an effect's tooltip says under its name: what it changes, then how long it still lasts or what
 *  ends it. */
export function effectLines(effect: ActiveEffect): readonly string[] {
  const lines = [effect.text];
  if (effect.secondsLeft !== null) {
    lines.push(formatMessage(messages().hud.effects.timeLeft, { time: countdownText(effect.secondsLeft) }));
  } else if (effect.until !== null) {
    lines.push(effect.until);
  }
  return lines;
}

/** A cell's tooltip under its heading; the last cell's lists the effects it stands for. */
export function cellLines(cell: EffectCell): readonly string[] {
  if (cell.kind === 'effect') return effectLines(cell.effect);
  return cell.effects.flatMap((effect) => ['', effect.title, ...effectLines(effect)]);
}

/** What decides a cell's mark: the marks whose key stays are kept, so their open tooltip and focus are too. */
function cellKey(cell: EffectCell): string {
  return cell.kind === 'effect' ? cell.effect.kind : `+${cell.effects.length}`;
}

/** The states acting on a person, as marks beside the equipment, each with its tooltip. Their room is kept
 *  while there are none, so a shown effect moves nothing. */
export interface EffectsStrip {
  readonly element: HTMLElement;
  update(effects: readonly ActiveEffect[]): void;
}

export function createEffectsStrip(): EffectsStrip {
  const root = element('div', 'on-effects');
  setAttribute(root, 'role', 'list');
  let shown = '';
  let marks: ReadonlyMap<string, HTMLElement> = new Map();
  const markOf = (cell: EffectCell): HTMLElement => {
    const mark =
      cell.kind === 'effect'
        ? element('span', 'on-effect', EFFECT_GLYPH[cell.effect.kind])
        : element('span', 'on-effect');
    if (cell.kind === 'more') write(mark, `+${cell.effects.length}`);
    mark.tabIndex = 0;
    setAttribute(mark, 'role', 'listitem');
    return mark;
  };
  return {
    element: root,
    update(effects): void {
      const cells = effectCells(effects);
      const key = cells.map(cellKey).join(',');
      if (key !== shown) {
        shown = key;
        const kept = marks;
        marks = new Map(cells.map((cell) => [cellKey(cell), kept.get(cellKey(cell)) ?? markOf(cell)]));
        setChildren(root, [...marks.values()]);
      }
      for (const cell of cells) {
        const mark = marks.get(cellKey(cell));
        if (mark === undefined) continue;
        const title =
          cell.kind === 'effect'
            ? cell.effect.title
            : formatMessage(messages().hud.effects.more, { count: cell.effects.length });
        setAttribute(mark, 'aria-label', title);
        setReadout(mark, title, cellLines(cell));
      }
    },
  };
}

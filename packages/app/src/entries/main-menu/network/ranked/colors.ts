import { PLAYER_COLOR_COUNT, playerSwatchHex } from '@open-northland/content/catalog/roster';
import { messages } from '@open-northland/i18n';
import type { RankedColorChoice } from '@open-northland/net-protocol';
import { node } from '../../dom.js';
import { type SideMemory, STORED_SIDE } from './kept-side.js';
import { ownChoice } from './own-choice.js';

interface ColorCardOptions {
  readonly memory?: SideMemory;
  readonly title?: string;
  /** The name of its radio buttons, another one for each card shown at a time. */
  readonly group?: string;
}

interface ColorCardView {
  readonly chosen: RankedColorChoice;
  /** What the other side chose, which keeps it from this one. */
  readonly taken: RankedColorChoice;
  /** The room is past the choice. */
  readonly settled: boolean;
  /** What the side wears in the match, once that began. */
  readonly worn: number | null;
  readonly connected: boolean;
}

const COLORS = Array.from({ length: PLAYER_COLOR_COUNT }, (_, color) => color);

export const playerColorName = (color: number): string =>
  messages().animation.playerColors[color] ?? String(color);

/** Fills `swatch` with a side's colour, or with a bit of every one while it is a random one. */
export function paintSwatch(swatch: HTMLElement, color: RankedColorChoice): void {
  swatch.classList.toggle('is-random', color === null);
  swatch.style.backgroundColor = color === null ? '' : playerSwatchHex(color);
}

/** A side's colour: one of the swatches the other side did not take, or a random one. */
export function colorCard(
  change: (color: RankedColorChoice) => void,
  {
    memory = STORED_SIDE,
    title = messages().networkRanked.colors.title,
    group = 'ranked-color',
  }: ColorCardOptions = {},
) {
  const copy = messages().networkRanked.colors;
  const root = node('section', 'network-colors');
  root.setAttribute('role', 'radiogroup');
  root.setAttribute('aria-label', title);
  const own = ownChoice<RankedColorChoice>(String);
  let last: ColorCardView | null = null;

  const option = (color: RankedColorChoice, className: string) => {
    const input = node('input');
    input.type = 'radio';
    input.name = group;
    input.addEventListener('change', () => {
      const before = last === null ? null : own.over(last.chosen);
      memory.keep({ rankedColor: color });
      ask(before);
    });
    const label = node('label', className);
    label.append(input);
    return { color, input, label };
  };
  const random = option(null, 'network-choice network-colors__random');
  const mixed = node('span', 'network-swatch');
  paintSwatch(mixed, null);
  random.label.append(mixed, node('span', '', copy.random));
  const swatches = COLORS.map((color) => {
    const swatch = option(color, 'network-swatch network-colors__color');
    paintSwatch(swatch.label, color);
    return swatch;
  });
  const head = node('header', 'network-nations__head');
  head.append(node('h3', 'network-caption', title), random.label);
  const list = node('div', 'network-colors__list');
  list.append(...swatches.map(({ label }) => label));
  root.append(head, list);

  /** Asks for the colour last chosen, unless the relay was already told so with `before` or the other side has
   *  it. */
  function ask(before: RankedColorChoice): void {
    if (last === null) return;
    const wanted = memory.read().rankedColor;
    if (wanted !== null && wanted === last.taken) own.refused();
    else {
      own.make(wanted);
      if (wanted !== before) change(wanted);
    }
    paint();
  }
  function paint(): void {
    if (last === null) return;
    const { taken, settled, worn, connected } = last;
    const shown = worn ?? own.over(last.chosen);
    const held = settled || !connected;
    random.input.checked = shown === null;
    random.input.disabled = held;
    random.label.hidden = settled && shown !== null;
    for (const { color, input, label } of swatches) {
      const isTaken = color === taken && color !== shown;
      input.checked = color === shown;
      input.disabled = held || isTaken;
      label.classList.toggle('is-taken', isTaken);
      const name = color === null ? '' : playerColorName(color);
      label.title = isTaken ? `${name} (${copy.taken})` : name;
      input.setAttribute('aria-label', label.title);
    }
  }
  return {
    root,
    update(view: ColorCardView): void {
      const isLinked = view.connected && last?.connected !== true;
      last = view;
      own.seen(view.chosen, !view.settled);
      // A choice made as the last link broke may never have reached the relay.
      if (isLinked && !view.settled) ask(view.chosen);
      else paint();
    },
    refused(): void {
      own.refused();
      paint();
    },
  };
}

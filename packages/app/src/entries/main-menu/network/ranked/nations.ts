import { patchStoredSettings, readStoredSettings } from '@open-northland/client-shell/settings/store';
import { messages, tribeName } from '@open-northland/i18n';
import { tribeEmblem } from '@open-northland/world-view/art/tribe-emblems';
import { node } from '../../dom.js';
import { switchRow } from '../../lobby-controls/switch-row.js';
import { type KeptNations, wantedNations } from './kept-nations.js';
import { ownChoice } from './own-choice.js';

/** Where a side's nations are kept from one game to the next. */
export interface NationMemory {
  read(): KeptNations;
  keep(next: Partial<KeptNations>): void;
}
/** The player's own, for every ranked game. */
export const STORED_NATIONS: NationMemory = { read: readStoredSettings, keep: patchStoredSettings };

interface NationCardOptions {
  readonly memory?: NationMemory;
  readonly title?: string;
  /** The name of its radio buttons, another one for each card shown at a time. */
  readonly group?: string;
}

interface NationCardView {
  readonly pool: readonly number[];
  readonly chosen: readonly number[];
  /** The room is past the choice. */
  readonly settled: boolean;
  /** The one drawn from `chosen`, once the start revealed it. */
  readonly drawn: number | null;
  readonly connected: boolean;
}

const nationsKey = (nations: readonly number[]): string => nations.join();
/** A side's nation: one of the tiles, or with the switch on several for the match to draw from. `change`
 *  hears the nations it may draw from, one for a player who chose it. */
export function nationCard(
  change: (nations: readonly number[]) => void,
  {
    memory = STORED_NATIONS,
    title = messages().networkRanked.nations.title,
    group = 'ranked-nation',
  }: NationCardOptions = {},
) {
  const copy = messages().networkRanked.nations;
  const root = node('section', 'network-nations');
  const list = node('div', 'network-nations__list');
  list.setAttribute('aria-label', title);
  const several = switchRow(copy.draw, () => keep({ rankedNationDraw: !drawing }));
  several.label.addEventListener('click', () => several.pill.click());
  const head = node('header', 'network-nations__head');
  head.append(node('h3', 'network-caption', title), several.row);
  root.append(head, list);
  const inputs = new Map<number, HTMLInputElement>();
  const own = ownChoice(nationsKey);
  let kept = memory.read();
  let last: NationCardView | null = null;
  /** As shown: the relay's or the player's own of a moment ago. */
  let chosen: readonly number[] = [];
  let drawing = false;

  function pick(nation: number): void {
    if (last === null) return;
    if (!drawing) {
      keep({ rankedNation: nation });
      return;
    }
    const marked = last.pool.filter((each) => (each === nation) !== chosen.includes(each));
    if (marked.length > 0) keep({ rankedNationDraw: true, rankedNations: marked });
    // One always stays, and the click has just cleared it.
    else paint();
  }
  function keep(next: Partial<KeptNations>): void {
    memory.keep(next);
    kept = { ...kept, ...next };
    ask(chosen);
  }
  /** Asks for what the player last chose, unless the relay was already told so with `before`. */
  function ask(before: readonly number[]): void {
    if (last === null) return;
    const wanted = wantedNations(kept, last.pool);
    own.make(wanted);
    if (nationsKey(wanted) !== nationsKey(before)) change(wanted);
    paint();
  }
  function lay(pool: readonly number[]): void {
    if (nationsKey(pool) === nationsKey([...inputs.keys()])) return;
    inputs.clear();
    list.replaceChildren(
      ...pool.map((nation) => {
        const input = node('input');
        input.name = group;
        input.addEventListener('change', () => pick(nation));
        inputs.set(nation, input);
        const tile = node('label', 'network-choice network-nations__nation');
        tile.append(
          input,
          tribeEmblem(nation, 'network-nations__emblem'),
          node('span', '', tribeName(nation)),
        );
        return tile;
      }),
    );
  }
  function paint(): void {
    if (last === null) return;
    const { pool, settled, drawn, connected } = last;
    lay(pool);
    chosen = own.over(last.chosen);
    drawing = drawn === null && (kept.rankedNationDraw || chosen.length > 1);
    const held = settled || !connected;
    list.setAttribute('role', drawing ? 'group' : 'radiogroup');
    for (const [nation, input] of inputs) {
      // The type comes last: a ticked box that turns into a radio button clears the others.
      input.checked = drawn === null ? chosen.includes(nation) : nation === drawn;
      input.type = drawing ? 'checkbox' : 'radio';
      input.disabled = held;
    }
    several.paint(drawing, held);
    several.row.hidden = settled;
  }
  return {
    root,
    update(view: NationCardView): void {
      const before = last;
      last = view;
      own.seen(view.chosen, !view.settled);
      paint();
      if (view.settled || !view.connected) return;
      // The relay gives a newcomer the whole pool, and so a player whose nations have all left it.
      if (before?.connected !== true || nationsKey(before.pool) !== nationsKey(view.pool)) ask(view.chosen);
    },
    refused(): void {
      own.refused();
      paint();
    },
  };
}

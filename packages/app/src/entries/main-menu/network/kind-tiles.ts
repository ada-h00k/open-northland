import { messages } from '@open-northland/i18n';
import { node } from '../dom.js';

interface KindTile<Kind extends string> {
  readonly id: Kind;
  /** The markup of its picture, for tiles that have one. */
  readonly icon?: string;
  readonly name: string;
  readonly about: string;
}

/** Numbers the groups, for the radio buttons of each choice belong together alone. */
let groups = 0;

/** The kinds of game to choose from, each a tile with what it is; `pick` hears the one clicked. */
export function kindTiles<Kind extends string>(
  tiles: readonly KindTile<Kind>[],
  pick: (kind: Kind) => void,
): { readonly root: HTMLElement; readonly inputs: ReadonlyMap<Kind, HTMLInputElement> } {
  const group = `network-kind-${++groups}`;
  const inputs = new Map<Kind, HTMLInputElement>();
  const root = node('div', 'network-kinds');
  root.setAttribute('role', 'radiogroup');
  root.setAttribute('aria-label', messages().networkRanked.create.kind);
  for (const { id, icon, name, about } of tiles) {
    const input = node('input');
    input.type = 'radio';
    input.name = group;
    input.addEventListener('change', () => pick(id));
    inputs.set(id, input);
    const tile = node('label', 'network-choice');
    tile.append(input, node('strong', '', name), node('span', 'network-small network-muted', about));
    if (icon !== undefined) input.insertAdjacentHTML('afterend', icon);
    root.append(tile);
  }
  return { root, inputs };
}

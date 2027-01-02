import { element, setHidden } from '@open-northland/ui/parts/dom';
import { createSection } from '@open-northland/ui/parts/section';
import type { BuildingPanelModel } from '../../details-panel/model/index.js';
import type { BuildingPanelDeps } from './actions.js';
import { createGoodLine, type GoodLineModel } from './good-line.js';

/** A titled section of the building panel around one good line, hidden for a house without it. */
export interface GoodLineSection {
  readonly element: HTMLElement;
  update(model: BuildingPanelModel): void;
}

/** `read` gives the section's title and line for a building, null to hide it. */
export function createGoodLineSection(
  icons: BuildingPanelDeps['icons'],
  read: (model: BuildingPanelModel) => { readonly title: string; readonly line: GoodLineModel } | null,
): GoodLineSection {
  const title = createSection();
  const line = createGoodLine(icons);
  const list = element('ul', 'on-manifest');
  list.append(line.element);
  const root = element('div', '');
  root.append(title.element, list);

  return {
    element: root,
    update(model): void {
      const shown = read(model);
      setHidden(root, shown === null);
      if (shown === null) return;
      title.update(shown.title);
      line.update(shown.line);
    },
  };
}

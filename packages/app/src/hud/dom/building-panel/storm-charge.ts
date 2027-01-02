import { formatMessage, messages } from '@open-northland/i18n';
import { stormWords } from '../../storm-words.js';
import type { BuildingPanelDeps } from './actions.js';
import { createGoodLineSection, type GoodLineSection } from './good-line-section.js';

/** What the house has stirred up toward its next sandstorm, its rule filling as the priests pray. */
export function createStormChargeSection(deps: Pick<BuildingPanelDeps, 'icons'>): GoodLineSection {
  return createGoodLineSection(deps.icons, ({ stormCharge: charge }) => {
    if (charge === null) return null;
    const copy = messages().hud.sandstorm;
    return {
      title: copy.name,
      line: {
        goodId: charge.goodId,
        label: charge.label,
        value: `${charge.pct}%`,
        fill: `${charge.pct}%`,
        tooltip: `${charge.ready ? copy.ready : formatMessage(copy.charging, { pct: charge.pct })}\n\n${stormWords(charge)}`,
      },
    };
  });
}

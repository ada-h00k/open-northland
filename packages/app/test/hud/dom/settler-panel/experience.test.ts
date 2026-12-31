import { formatMessage, messages } from '@open-northland/i18n';
import { expect, it } from 'vitest';
import { trainedRow } from '../../../../src/hud/dom/settler-panel/experience.js';

it('shows what a person learned defending as a share of its full, with the accuracy it buys in the tooltip', () => {
  const copy = messages().hud.settlerPanel;
  const row = trainedRow({
    label: 'Defence',
    repeats: 20,
    trade: null,
    fight: null,
    defence: { sharePct: 50, accuracyPct: 31 },
    own: false,
  });
  expect(row.value).toEqual([{ text: '50%' }]);
  expect(row.tooltip?.split('\n')).toEqual([
    formatMessage(copy.defenceShare, { pct: 50 }),
    formatMessage(copy.defenceAccuracy, { pct: 31 }),
  ]);
});

it("shows a trade's percent, and in the tooltip what it gives and counts toward discoveries", () => {
  const row = trainedRow({
    label: 'Fishing',
    repeats: 7,
    trade: { percent: 50, gain: ['Faster', 'A second fish'], discoveryWorks: 7 },
    fight: null,
    defence: null,
    own: true,
  });
  expect(row.value).toEqual([{ text: '50%' }]);
  expect(row.tooltip?.split('\n').slice(1)).toEqual([
    'Faster',
    'A second fish',
    formatMessage(messages().hud.settlerPanel.discoveryWorks, { count: 7 }),
  ]);
});

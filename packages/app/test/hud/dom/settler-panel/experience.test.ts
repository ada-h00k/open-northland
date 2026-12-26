import { formatMessage, messages } from '@open-northland/i18n';
import { expect, it } from 'vitest';
import { trainedRow } from '../../../../src/hud/dom/settler-panel/experience.js';

const PRACTICE_PCT = 25;
const BREAK_MINUTES = 4;

it("shows a trade's school practice as its percent, with the break before the next session beside it", () => {
  const copy = messages().hud.settlerPanel;
  const practiceRow = (breakMinutes: number | null) =>
    trainedRow({
      label: 'School',
      repeats: 0,
      bonusPct: null,
      fight: null,
      defence: null,
      practice: { pct: PRACTICE_PCT, breakMinutes },
      own: true,
    });
  expect(practiceRow(null).value).toEqual([{ text: `${PRACTICE_PCT}%` }]);
  const resting = practiceRow(BREAK_MINUTES);
  expect(resting.value).toEqual([
    { text: formatMessage(copy.practiceBreakShort, { minutes: BREAK_MINUTES }), tone: 'muted' },
    { text: `${PRACTICE_PCT}%` },
  ]);
  expect(resting.tooltip?.split('\n')).toEqual([
    formatMessage(copy.practiceTip, { pct: PRACTICE_PCT }),
    formatMessage(copy.practiceBreak, { minutes: BREAK_MINUTES }),
  ]);
});

it('shows what a person learned defending as a share of its full, with the accuracy it buys in the tooltip', () => {
  const copy = messages().hud.settlerPanel;
  const row = trainedRow({
    label: 'Defence',
    repeats: 20,
    bonusPct: null,
    fight: null,
    defence: { sharePct: 40, accuracyPct: 31 },
    practice: null,
    own: false,
  });
  expect(row.value).toEqual([{ text: '40%' }]);
  expect(row.tooltip?.split('\n')).toEqual([
    formatMessage(copy.defenceShare, { pct: 40 }),
    formatMessage(copy.defenceAccuracy, { pct: 31 }),
  ]);
});

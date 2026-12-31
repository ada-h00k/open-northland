import { formatMessage, messages } from '@open-northland/i18n';
import { escapeHtml } from '@open-northland/ui/parts/dom';
import type { MissionInfoRow } from '@open-northland/world/game/map/info-lines';

/** Entrants up to whom the folded slip tells every score; past them only the reader's own fits. */
const SUMMARY_SEATS = 2;

type ContestRow = Extract<MissionInfoRow, { kind: 'contest' }>;

function trackMarkup(label: string, have: number, need: number): string {
  if (need <= 0) return '';
  const bounded = Math.max(0, Math.min(need, have));
  return `<div class="on-goal-info__track" role="progressbar" aria-label="${escapeHtml(label)}" aria-valuemin="0" aria-valuemax="${need}" aria-valuenow="${bounded}"><div style="width:${(bounded / need) * 100}%"></div></div>`;
}

/** Every player's score, and how long each has held the ground that earns it. */
function contestMarkup({ label, seats }: ContestRow): string {
  const copy = messages().hud.missionBook.contest;
  const items = seats
    .map(({ name, relation, colour, score, have, need, held }) => {
      const tag = relation === null ? '' : ` <small>${escapeHtml(copy.relations[relation])}</small>`;
      const hold =
        held === undefined
          ? ''
          : `<div class="on-goal-info__hold"><span>${escapeHtml(copy.held)}</span><span>${escapeHtml(held ?? copy.notHeld)}</span></div>`;
      return `<div class="on-goal-info__row on-goal-info__row--seat${have >= need ? ' on-goal-info__row--reached' : ''}"><div class="on-goal-info__line"><span><i class="on-goal-info__swatch" style="background:${escapeHtml(colour)}"></i><b>${escapeHtml(name)}</b>${tag}</span><span class="on-goal-info__count">${escapeHtml(score)}</span></div>${trackMarkup(name, have, need)}${hold}</div>`;
    })
    .join('');
  const heading = label === '' ? '' : `<p class="on-goal-info__contest">${escapeHtml(label)}</p>`;
  return `<div role="group" aria-label="${escapeHtml(label)}">${heading}${items}</div>`;
}

/** The contest in a few words for the folded slip; empty where nothing short tells it. */
function contestSummary({ label, seats }: ContestRow): string {
  const copy = messages().hud.missionBook.contest;
  const told = seats.length > SUMMARY_SEATS ? seats.filter(({ relation }) => relation === 'self') : seats;
  const text = told
    .map(({ name, relation, score }) =>
      formatMessage(copy.scoreOf, { player: relation === null ? name : copy.relations[relation], score }),
    )
    .join(', ');
  return text === '' ? '' : summaryMarkup(text, `${label} - ${text}`);
}

const summaryMarkup = (text: string, title: string): string =>
  `<span class="on-slip__progress" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">${escapeHtml(text)}</span>`;

/** Shared by the slip and the book; reaching a counter's target does not complete a script goal. */
export function infoRowsMarkup(rows: readonly MissionInfoRow[]): string {
  if (rows.length === 0) return '';
  const items = rows
    .map((row) => {
      if (row.kind === 'text') return `<p class="on-goal-info__notice">${escapeHtml(row.text)}</p>`;
      if (row.kind === 'contest') return contestMarkup(row);
      const label = escapeHtml(row.label);
      const track = trackMarkup(row.label, row.have, row.need);
      return `<div class="on-goal-info__row${row.have >= row.need ? ' on-goal-info__row--reached' : ''}"><div class="on-goal-info__line"><span>${label}</span><span class="on-goal-info__count">${row.have} <small>/ ${row.need}</small></span></div>${track}</div>`;
    })
    .join('');
  return `<div class="on-goal-info">${items}</div>`;
}

export function infoRowsSummary(rows: readonly MissionInfoRow[]): string {
  const contest = rows.find((row) => row.kind === 'contest');
  if (contest !== undefined) return contestSummary(contest);
  const counters = rows.filter((row) => row.kind === 'progress');
  const first = counters[0];
  if (first === undefined) return '';
  const text =
    counters.length === 1
      ? `${first.have}/${first.need}`
      : formatMessage(messages().hud.missionBook.progressCounters, { count: counters.length });
  const title = counters.map((row) => `${row.label} ${row.have}/${row.need}`).join(', ');
  return summaryMarkup(text, title);
}

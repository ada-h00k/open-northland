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

/** One line a player: his colour and name, how long he has held the ground that earns points, his score. */
function contestMarkup({ label, seats }: ContestRow): string {
  const copy = messages().hud.missionBook.contest;
  const hasGround = seats.some(({ held }) => held !== undefined);
  const lines = seats
    .map(({ name, relation, colour, score, have, need, held }) => {
      // Rivals are the rest, so only the reader and his allies are named as such.
      const tag =
        relation === 'self' || relation === 'ally'
          ? ` <small>${escapeHtml(copy.relations[relation])}</small>`
          : '';
      const time = hasGround ? `<td class="on-contest__held">${escapeHtml(held ?? '-')}</td>` : '';
      return `<tr class="on-contest__seat${relation === 'self' ? ' on-contest__seat--self' : ''}${have >= need ? ' on-contest__seat--reached' : ''}"><th scope="row"><span class="on-contest__name"><i style="background:${escapeHtml(colour)}"></i><span>${escapeHtml(name)}${tag}</span></span></th>${time}<td class="on-contest__score">${escapeHtml(score)}</td></tr>`;
    })
    .join('');
  const ground = hasGround
    ? `<th scope="col" title="${escapeHtml(copy.held)}">${escapeHtml(copy.ground)}</th>`
    : '';
  return `<table class="on-contest"><thead><tr><th scope="col">${escapeHtml(label)}</th>${ground}<td></td></tr></thead><tbody>${lines}</tbody></table>`;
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

import { messages } from '@open-northland/i18n';
import type { ArticleBlock, ArticleTable } from '@open-northland/i18n/knowledge/article';
import { button, element, setHidden, write } from '@open-northland/ui/parts/dom';
import { EFFECT_GLYPH, type EffectIcon } from '@open-northland/ui/parts/effect-icon';
import { goodIconMarkup } from '@open-northland/ui/parts/good-slot';
import { foldText, hasWords, searchWords } from '@open-northland/ui/parts/name-search';
import { quietTextField } from '@open-northland/ui/parts/text-field';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { KnowledgeGood } from '@open-northland/world-view/knowledge/model';
import { fillTokens, type LoadedArticles, parseInline } from '../../../knowledge/articles.js';
import { factText } from '../../../knowledge/facts/index.js';
import { renderFigure } from './figures/index.js';

const GOOD_CELL_ICON_PX = 20;

/** What a line of text needs to fill its facts and links. */
type TextScope = Pick<ArticleScope, 'context'>;

/** What rendering an article's text needs. */
export interface ArticleScope {
  readonly context: KnowledgeContext;
  readonly articles: LoadedArticles;
  readonly dataBlock: (name: Extract<ArticleBlock, { data: unknown }>['data']) => HTMLElement;
}

export function goLink(target: string, label: string): HTMLButtonElement {
  const link = button('kn-link');
  link.dataset.go = target;
  link.append(element('span', ''));
  write(link.lastElementChild ?? link, label);
  return link;
}

const isEffectIcon = (id: string): id is EffectIcon => Object.hasOwn(EFFECT_GLYPH, id);

/** A settler's state: the panel's icon and its name. */
function stateMark(id: string, label: string): HTMLElement {
  const mark = element('span', 'kn-state', isEffectIcon(id) ? EFFECT_GLYPH[id] : '');
  mark.append(label);
  return mark;
}

/** Appends `text` to `host`, with its `{{fact}}` numbers filled and its links live. */
export function appendInline(host: HTMLElement, text: string, scope: TextScope): void {
  const filled = fillTokens(text, (name) => factText(name, scope.context.base));
  for (const part of parseInline(filled)) {
    if ('text' in part) host.append(part.text);
    else if (part.kind === 'state') host.append(stateMark(part.id, part.label));
    else host.append(goLink(`${part.kind}:${part.id}`, part.label));
  }
}

function textNode<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text: string,
  scope: TextScope,
): HTMLElementTagNameMap[K] {
  const node = element(tag, className);
  appendInline(node, text, scope);
  return node;
}

/** A good's link with its icon, for a table cell. */
export function goodCell({ art, base }: KnowledgeContext, id: string): HTMLElement {
  const link = goLink(`good:${id}`, base.goodById.get(id)?.name ?? id);
  link.insertAdjacentHTML('afterbegin', goodIconMarkup(GOOD_CELL_ICON_PX));
  const frame = link.querySelector<HTMLElement>('.on-good__frame');
  if (frame !== null) art.goodIcon(frame, id, GOOD_CELL_ICON_PX);
  return link;
}

/** A good as an article's text links it. */
export const goodMark = ({ id, name }: KnowledgeGood): string => `[[good:${id}|${name}]]`;

export type PlainCell = HTMLElement | number | string;

/** A table of ready cells; a column of numbers aligns itself. */
/** The cell of a row the column says nothing about. */
export const NO_VALUE = '-';

export function plainTable(
  head: readonly string[],
  rows: readonly (readonly PlainCell[])[],
  foot = '',
): HTMLElement {
  const numeric = head.map(
    (_, i) =>
      i > 0 &&
      rows.some((row) => typeof row[i] === 'number') &&
      rows.every((row) => typeof row[i] === 'number' || row[i] === NO_VALUE),
  );
  const table = element('table', 'kn-table');
  const headRow = element('tr', '');
  head.forEach((label, i) => {
    const cell = element('th', numeric[i] === true ? 'kn-num' : '');
    write(cell, label);
    headRow.append(cell);
  });
  const thead = element('thead', '');
  thead.append(headRow);
  const body = element('tbody', '');
  for (const row of rows) {
    const line = element('tr', '');
    row.forEach((value, i) => {
      const cell = element('td', numeric[i] === true ? 'kn-num' : '');
      cell.append(typeof value === 'number' ? String(value) : value);
      line.append(cell);
    });
    body.append(line);
  }
  table.append(thead, body);
  const host = element('div', 'kn-block');
  host.append(table);
  if (foot !== '') {
    const note = element('p', 'kn-foot');
    write(note, foot);
    host.append(note);
  }
  return host;
}

function tableBody(table: ArticleTable, scope: TextScope): HTMLTableElement {
  const { head, rows, num = [] } = table;
  // The first column names the row and stays at the left edge even when it holds numbers.
  const align = (i: number): string => (i > 0 && num.includes(i) ? 'kn-num' : '');
  const node = element('table', 'kn-table');
  const headRow = element('tr', '');
  head.forEach((label, i) => {
    headRow.append(textNode('th', align(i), label, scope));
  });
  const thead = element('thead', '');
  thead.append(headRow);
  const body = element('tbody', '');
  for (const row of rows) {
    const line = element('tr', '');
    row.forEach((value, i) => {
      const cell = textNode(i === 0 ? 'th' : 'td', align(i), String(value), scope);
      if (i === 0) cell.scope = 'row';
      line.append(cell);
    });
    body.append(line);
  }
  node.append(thead, body);
  return node;
}

/** The field over a `filter` table: it stays at the top of the page while the rows scroll under it. */
function filterField(table: HTMLTableElement, placeholder: string): HTMLElement {
  const copy = messages().knowledge.mechanics;
  const rows = [...table.tBodies].flatMap((body) => [...body.rows]);
  const texts = rows.map((row) => foldText(row.textContent ?? ''));
  const bar = element('label', 'kn-filter');
  const input = quietTextField(element('input', 'kn-filter__input'));
  input.type = 'search';
  input.placeholder = placeholder === '' ? copy.filterPlaceholder : placeholder;
  input.setAttribute('aria-label', input.placeholder);
  const count = element('span', 'kn-filter__count');
  count.setAttribute('aria-live', 'polite');
  const empty = element('p', 'kn-empty');
  write(empty, copy.filterEmpty);
  setHidden(empty, true);
  const apply = (): void => {
    const words = searchWords(input.value);
    let shown = 0;
    rows.forEach((row, i) => {
      const hit = hasWords(texts[i] ?? '', words);
      row.hidden = !hit;
      if (hit) shown += 1;
    });
    write(count, `${shown} / ${rows.length}`);
    setHidden(empty, shown > 0);
  };
  input.addEventListener('input', apply);
  bar.append(input, count);
  apply();
  table.after(empty);
  return bar;
}

export function tableBlock(table: ArticleTable, scope: TextScope): HTMLElement {
  const host = element('div', 'kn-block');
  const node = tableBody(table, scope);
  host.append(node);
  if (table.filter !== undefined && table.filter !== false) {
    host.classList.add('kn-block--filter');
    host.prepend(filterField(node, table.filter === true ? '' : table.filter));
  }
  if (table.foot !== undefined) host.append(textNode('p', 'kn-foot', table.foot, scope));
  return host;
}

function faqBlock(rows: readonly (readonly [string, string])[], scope: TextScope): HTMLElement {
  const host = element('div', 'kn-block');
  for (const [question, answer] of rows) {
    const details = element('details', 'kn-faq');
    details.append(textNode('summary', '', question, scope), textNode('p', '', answer, scope));
    host.append(details);
  }
  return host;
}

export function listBlock(
  tag: 'ol' | 'ul',
  className: string,
  items: readonly string[],
  scope: TextScope,
): HTMLElement {
  const list = element(tag, className);
  for (const item of items) list.append(textNode('li', '', item, scope));
  return list;
}

export function renderBlock(block: ArticleBlock, scope: ArticleScope): HTMLElement {
  if ('h' in block) return textNode('h3', 'kn-h', block.h, scope);
  if ('p' in block) return textNode('p', '', block.p, scope);
  if ('table' in block) return tableBlock(block.table, scope);
  if ('list' in block) return listBlock('ul', 'kn-steps', block.list, scope);
  if ('steps' in block) return listBlock('ol', 'kn-formula', block.steps, scope);
  if ('faq' in block) return faqBlock(block.faq, scope);
  if ('data' in block) return scope.dataBlock(block.data);
  return renderFigure(scope.context, block.figure.id, block.figure.caption ?? '');
}

import { EQUIP_CLASS_BY_SLUG } from '@open-northland/content/catalog/ids/economy/goods';
import type { Locale } from '@open-northland/i18n';
import type { Article, ArticleBlock, ArticleGroup } from '@open-northland/i18n/knowledge/article';
import { GIVE_SWITCH_GOODS } from '@open-northland/world/game/assistant-grant-ids';
import { describe, expect, it } from 'vitest';
import { ARTICLE_MODULES, parseInline, tokensOf } from '../../../src/hud/knowledge/articles.js';
import { FACTS } from '../../../src/hud/knowledge/facts/index.js';
import { articleStrings } from '../../support/article-strings.js';

const REFERENCE: Locale = 'pol';
const DECIMAL_COMMA = /(\d),(\d)/g;
const NUMBER = /\d+(?:\.\d+)?/g;
const LINK_OR_TOKEN = /\[\[[^\]]*\]\]|\{\{[\w.]+\}\}/g;

/** The numbers a string states of its own, whatever separator the language writes decimals with. */
const digitsOf = (text: string): readonly string[] =>
  text.replace(LINK_OR_TOKEN, '').replace(DECIMAL_COMMA, '$1.$2').match(NUMBER) ?? [];

const linksOf = (text: string): readonly string[] =>
  parseInline(text).flatMap((part) => ('kind' in part ? [`${part.kind}:${part.id}`] : []));

const blockKind = (block: ArticleBlock): string => Object.keys(block).join();

function tableShape(block: ArticleBlock): unknown {
  if (!('table' in block)) return null;
  const { head, rows, num, filter, foot } = block.table;
  return {
    columns: head.length,
    rows: rows.length,
    num,
    filter: filter !== undefined,
    foot: foot !== undefined,
    cells: rows.map((row) => row.map((cell) => digitsOf(String(cell)))),
  };
}

function articleShape(article: Article): unknown {
  const strings = articleStrings(article);
  return {
    id: article.id,
    blocks: article.blocks.map((block) => ({
      kind: blockKind(block),
      tribes: block.tribes ?? null,
      table: tableShape(block),
      data: 'data' in block ? block.data : null,
      figure: 'figure' in block ? block.figure.id : null,
      when: block.when ?? null,
    })),
    tokens: strings.flatMap(tokensOf).sort(),
    links: strings.flatMap(linksOf).sort(),
    see: article.see,
  };
}

const shapeOf = (groups: readonly ArticleGroup[]): unknown =>
  groups.map((group) => group.items.map(articleShape));

const languages = Object.entries(ARTICLE_MODULES);

const loadGroups = async (language: Locale): Promise<readonly ArticleGroup[]> => {
  const load = ARTICLE_MODULES[language];
  if (load === undefined) throw new Error(`no articles for ${language}`);
  return (await load()).ARTICLES;
};

describe('article languages', () => {
  it.each(languages)('%s has the structure of the reference language', async (language) => {
    const reference = await loadGroups(REFERENCE);
    const groups = await loadGroups(language as Locale);
    expect(shapeOf(groups)).toEqual(shapeOf(reference));
  });

  it('names only known facts and real articles', async () => {
    const groups = await loadGroups(REFERENCE);
    const articles = groups.flatMap((group) => group.items);
    const ids = new Set(articles.map((article) => article.id));
    const strings = articles.flatMap(articleStrings);
    const guards = articles.flatMap((article) => article.blocks.flatMap((block) => block.when ?? []));
    const named = [...strings.flatMap(tokensOf), ...guards];
    expect(named.filter((name) => !Object.hasOwn(FACTS, name))).toEqual([]);
    const links = [...strings.flatMap(linksOf), ...articles.flatMap((article) => article.see ?? [])];
    const articleLinks = links.filter((link) => link.startsWith('article:'));
    expect(articleLinks.filter((link) => !ids.has(link.slice('article:'.length)))).toEqual([]);
  });

  /** The `goods` an article links nowhere. A row that stands for several names them `inPlainText`. */
  const unlinked = async (
    articleId: string,
    goods: readonly string[],
    inPlainText: readonly string[] = [],
  ): Promise<readonly string[]> => {
    const articles = (await loadGroups(REFERENCE)).flatMap((group) => group.items);
    const article = articles.find(({ id }) => id === articleId);
    if (article === undefined) throw new Error(`no article ${articleId}`);
    const linked = new Set(articleStrings(article).flatMap(linksOf));
    return goods.filter((good) => !linked.has(`good:${good}`) && !inPlainText.includes(good));
  };

  it('gives every switch of the Assistant a row', async () => {
    const goods = Object.values(GIVE_SWITCH_GOODS).flat();
    expect(
      await unlinked('assistant', goods, [
        'tool_wooden',
        'tool_iron',
        'potion_heal_big',
        'potion_heal_small',
        'amulet_strength',
        'amulet_defense',
        'amulet_crithit',
        'amulet_speed',
        'amulet_wanderer',
      ]),
    ).toEqual([]);
  });

  it('gives every amulet a row', async () => {
    const amulets = [...EQUIP_CLASS_BY_SLUG.keys()].filter((slug) => slug.startsWith('amulet_'));
    expect(await unlinked('draughts', amulets)).toEqual([]);
  });
});

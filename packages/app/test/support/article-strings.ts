import type { Article, ArticleBlock } from '@open-northland/i18n/knowledge/article';

/** Every string a block shows, in reading order. */
function blockStrings(block: ArticleBlock): readonly string[] {
  if ('h' in block) return [block.h];
  if ('p' in block) return [block.p];
  if ('list' in block) return block.list;
  if ('steps' in block) return block.steps;
  if ('faq' in block) return block.faq.flat();
  if ('data' in block) return [];
  if ('figure' in block) return block.figure.caption === undefined ? [] : [block.figure.caption];
  const { head, rows, foot, filter } = block.table;
  return [
    ...head,
    ...rows.flat().map(String),
    ...(foot === undefined ? [] : [foot]),
    ...(typeof filter === 'string' ? [filter] : []),
  ];
}

/** Every string an article shows, in reading order. */
export function articleStrings(article: Article): readonly string[] {
  return [
    article.name,
    ...(article.lead === undefined ? [] : [article.lead]),
    ...article.blocks.flatMap(blockStrings),
  ];
}

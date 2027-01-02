import { currentLocale, type Locale } from '@open-northland/i18n';
import type {
  Article,
  ArticleBlock,
  ArticleGroup,
  ArticleModule,
} from '@open-northland/i18n/knowledge/article';
import { diag } from '@open-northland/platform/log';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { tribeRecord } from './combat.js';
import { factText } from './facts/index.js';

export interface LoadedArticles {
  readonly groups: readonly ArticleGroup[];
}

/** One lazy chunk per language: no article text enters the first download. */
export const ARTICLE_MODULES: Readonly<Record<Locale, () => Promise<ArticleModule>>> = {
  chs: () => import('@open-northland/i18n/knowledge/chs/index'),
  cht: () => import('@open-northland/i18n/knowledge/cht/index'),
  eng: () => import('@open-northland/i18n/knowledge/eng/index'),
  ger: () => import('@open-northland/i18n/knowledge/ger/index'),
  ita: () => import('@open-northland/i18n/knowledge/ita/index'),
  pol: () => import('@open-northland/i18n/knowledge/pol/index'),
  rus: () => import('@open-northland/i18n/knowledge/rus/index'),
};

const pending = new Map<Locale, Promise<LoadedArticles | null>>();
const loaded = new Map<Locale, LoadedArticles>();

/** Loads the articles once a language; null when the chunk fails, and the next call tries again. */
export function loadArticles(language: Locale = currentLocale()): Promise<LoadedArticles | null> {
  const running = pending.get(language);
  if (running !== undefined) return running;
  const started = ARTICLE_MODULES[language]().then(
    ({ ARTICLES }) => {
      const articles = { groups: ARTICLES };
      loaded.set(language, articles);
      return articles;
    },
    (error: unknown) => {
      diag.warn('hud', `knowledge articles ${language}: ${String(error)}`);
      pending.delete(language);
      return null;
    },
  );
  pending.set(language, started);
  return started;
}

/** What {@link loadArticles} has finished for `locale`; null before that. */
export function loadedArticles(locale: Locale = currentLocale()): LoadedArticles | null {
  return loaded.get(locale) ?? null;
}

export function findArticle(articles: LoadedArticles, id: string): Article | undefined {
  return articles.groups.flatMap((group) => group.items).find((article) => article.id === id);
}

/** `state` leads nowhere: it stands for a settler's state, shown by the icon the panel marks it with. */
export type InlineLinkKind =
  'animal' | 'article' | 'building' | 'good' | 'job' | 'state' | 'tribe' | 'vehicle';

export type InlinePart =
  { readonly text: string } | { readonly kind: InlineLinkKind; readonly id: string; readonly label: string };

const LINK = /\[\[(good|building|job|article|vehicle|animal|tribe|state):([^|\]]+)\|([^\]]+)\]\]/g;
const TOKEN = /\{\{([\w.]+)\}\}/g;

function isLinkKind(kind: string | undefined): kind is InlineLinkKind {
  return (
    kind === 'animal' ||
    kind === 'article' ||
    kind === 'building' ||
    kind === 'good' ||
    kind === 'job' ||
    kind === 'state' ||
    kind === 'tribe' ||
    kind === 'vehicle'
  );
}

/** Splits an article string into plain runs and `[[kind:id|label]]` links. */
export function parseInline(text: string): readonly InlinePart[] {
  const parts: InlinePart[] = [];
  let at = 0;
  for (const match of text.matchAll(LINK)) {
    const [whole, kind, id, label] = match;
    if (!isLinkKind(kind) || id === undefined || label === undefined) continue;
    if (match.index > at) parts.push({ text: text.slice(at, match.index) });
    parts.push({ kind, id, label });
    at = match.index + whole.length;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

/** Replaces each `{{name}}` by what `value` answers; an unknown name stays as written. */
export function fillTokens(text: string, value: (name: string) => string | undefined): string {
  return text.replace(TOKEN, (token, name: string) => value(name) ?? token);
}

export function tokensOf(text: string): readonly string[] {
  return [...text.matchAll(TOKEN)].flatMap((match) => match[1] ?? []);
}

/** Whether a block shows while `tribe` is picked: one with a `when` fact only where the game reads that fact,
 *  one kept to nations only to theirs. */
export function blockShown(block: ArticleBlock, base: KnowledgeBase, tribe: number): boolean {
  if (block.when !== undefined && factText(block.when, base) === undefined) return false;
  if (block.tribes === undefined) return true;
  const slug = tribeRecord(base, tribe)?.id;
  return slug !== undefined && block.tribes.includes(slug);
}

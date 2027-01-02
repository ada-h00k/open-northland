/** The shape of the Knowledge window's articles, as every language's texts write them. */
export type ArticleDataBlock =
  | 'armour'
  | 'courses'
  | 'experience'
  | 'heroBag'
  | 'homes'
  | 'jobs'
  | 'market'
  | 'matrix'
  | 'nations'
  | 'towers';

export interface ArticleTable {
  readonly head: readonly string[];
  readonly rows: readonly (readonly (number | string)[])[];
  /** Column indexes that hold numbers and align right. */
  readonly num?: readonly number[];
  readonly foot?: string;
  /** Puts a search field over the rows; a string is the field's placeholder. */
  readonly filter?: boolean | string;
}

export interface ArticleFigure {
  readonly id: string;
  readonly caption?: string;
}

type ArticleBlockBody =
  | { readonly h: string }
  | { readonly p: string }
  | { readonly table: ArticleTable }
  | { readonly list: readonly string[] }
  | { readonly steps: readonly string[] }
  | { readonly data: ArticleDataBlock }
  | { readonly faq: readonly (readonly [question: string, answer: string])[] }
  | { readonly figure: ArticleFigure };

/** `tribes` keeps a block to a reader who picked one of these nations, by tribe id (`byzantine`); `when`
 *  names a fact: the block shows only where the game can read it, as a nation's bonus. */
export type ArticleBlock = ArticleBlockBody & {
  readonly tribes?: readonly string[];
  readonly when?: string;
};

export interface Article {
  readonly id: string;
  readonly name: string;
  readonly lead?: string;
  readonly blocks: readonly ArticleBlock[];
  /** `kind:id` links, as `data-go` takes them. */
  readonly see?: readonly string[];
}

export interface ArticleGroup {
  readonly group: string;
  readonly items: readonly Article[];
}

export interface ArticleModule {
  readonly ARTICLES: readonly ArticleGroup[];
}

import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Völker',
  items: [
    {
      id: 'nations',
      name: 'Die Völker im Vergleich',
      lead: 'Maßstab sind die Wikinger. Einzelheiten stehen auf der Seite jedes Volkes.',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Völker',
  items: [
    {
      id: 'nations',
      name: 'Die Völker im Vergleich',
      lead: 'Die Tabelle zeigt jede Regel, in der sich die Völker unterscheiden. Ein Punkt heißt, dass das Volk nach dem Standard spielt. Klicke auf ein Volk: Seine eigene Seite zeigt Erklärungen und den Schaden gegen jede Rüstung.',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

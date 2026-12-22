import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Popoli',
  items: [
    {
      id: 'nations',
      name: 'Confronto tra i popoli',
      lead: 'Il riferimento sono i Vichinghi. I dettagli sono nella pagina di ogni popolo.',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

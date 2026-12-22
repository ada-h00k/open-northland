import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Narody',
  items: [
    {
      id: 'nations',
      name: 'Porównanie narodów',
      lead: 'Punktem odniesienia są Wikingowie. Szczegóły na stronie każdego narodu.',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

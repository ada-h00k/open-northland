import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Nations',
  items: [
    {
      id: 'nations',
      name: 'Comparing the Nations',
      lead: 'The Vikings are the point of reference. Details are on each nation’s page.',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

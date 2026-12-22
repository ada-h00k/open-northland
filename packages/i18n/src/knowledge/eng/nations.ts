import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Nations',
  items: [
    {
      id: 'nations',
      name: 'Comparing the Nations',
      lead: 'The table shows every rule the nations differ in. A dot means the nation plays by the standard. Click a nation to open its own page with explanations.',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: '民族',
  items: [
    {
      id: 'nations',
      name: '民族比较',
      lead: '以维京人为基准。详情见各民族的页面。',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

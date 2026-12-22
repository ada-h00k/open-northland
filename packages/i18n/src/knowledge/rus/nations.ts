import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Народы',
  items: [
    {
      id: 'nations',
      name: 'Сравнение народов',
      lead: 'Точка отсчёта - Викинги. Подробности на странице каждого народа.',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

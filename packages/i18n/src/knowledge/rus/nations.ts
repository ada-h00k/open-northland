import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Народы',
  items: [
    {
      id: 'nations',
      name: 'Сравнение народов',
      lead: 'Таблица показывает каждое правило, в котором народы различаются. Точка значит, что народ играет по стандарту. Нажмите на народ: на его странице есть пояснения и урон против каждого доспеха.',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

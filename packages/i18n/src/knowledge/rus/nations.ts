import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Народы',
  items: [
    {
      id: 'nations',
      name: 'Сравнение народов',
      lead: 'Таблица показывает каждое правило, в котором народы различаются. Точка значит, что народ играет по стандарту. Нажмите на народ, чтобы открыть его страницу с пояснениями.',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

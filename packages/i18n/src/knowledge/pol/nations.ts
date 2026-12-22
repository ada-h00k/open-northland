import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Narody',
  items: [
    {
      id: 'nations',
      name: 'Porównanie narodów',
      lead: 'Tabela pokazuje każdą zasadę, w której narody się różnią. Kropka znaczy, że naród gra według standardu. Kliknij naród, żeby zobaczyć na jego stronie objaśnienia i obrażenia przeciw każdemu pancerzowi.',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

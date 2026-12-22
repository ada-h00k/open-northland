import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Popoli',
  items: [
    {
      id: 'nations',
      name: 'Confronto tra i popoli',
      lead: 'La tabella mostra ogni regola in cui i popoli differiscono. Un punto significa che il popolo segue lo standard. Clicca su un popolo: la sua pagina mostra le spiegazioni e i danni contro ogni armatura.',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

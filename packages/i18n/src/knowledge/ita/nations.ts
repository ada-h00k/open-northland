import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Popoli',
  items: [
    {
      id: 'nations',
      name: 'Confronto tra i popoli',
      lead: 'La tabella mostra ogni regola in cui i popoli differiscono. Un punto significa che il popolo segue lo standard. Clicca su un popolo per aprire la sua pagina con le spiegazioni.',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

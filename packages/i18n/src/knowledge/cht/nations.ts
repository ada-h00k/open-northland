import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: '民族',
  items: [
    {
      id: 'nations',
      name: '民族比較',
      lead: '表格列出各民族不同的每一條規則。圓點表示該民族按標準進行。點擊一個民族，它自己的頁面上有說明和對每種盔甲的傷害。',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

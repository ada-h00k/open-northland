import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: '民族',
  items: [
    {
      id: 'nations',
      name: '民族比较',
      lead: '表格列出各民族不同的每一条规则。圆点表示该民族按标准进行。点击一个民族，它自己的页面上有说明和对每种盔甲的伤害。',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:damage', 'article:heroes'],
    },
  ],
};

import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: '民族',
  items: [
    {
      id: 'nations',
      name: '民族加成',
      lead: '每个民族都遵守共同规则，另有几项自己的劳动加成，列在下面。各民族的战士在武器和耐打上也有不同（[[article:damage|伤害计算器]]），有些物资只有一个民族能做，见各自的说明。',
      blocks: [
        {
          p: '批次加成是作坊每一批额外多出的件数。它不随经验或工具增长，零头会累积成整件。',
        },
        {
          h: '维京人',
          when: 'nation.viking.fightXpFactor',
        },
        {
          list: [
            '[[job:fisher|渔夫]]捕鱼快{{nation.viking.fishPacePct}}%，带着渔获走路不受负重减速：陆地上每步少{{nation.viking.fishCarrySaved}}秒。',
            '[[job:collector|采集者]]砍[[good:wood|木材]]快{{nation.viking.woodPacePct}}%，搬运木材不受负重减速：陆地上每步少{{nation.viking.woodCarrySaved}}秒。',
            '批次加成：[[good:mead|蜂蜜酒]] +{{nation.viking.meadBonus}}。',
            '战斗经验增长 ×{{nation.viking.fightXpFactor}}。',
          ],
          when: 'nation.viking.fightXpFactor',
        },
        {
          p: '战斗中的出手和射击每分钟只扣维京人{{nation.viking.combatPct}}%的体力和耐力，而不是{{work.combatPct}}%。[[job:hunter|猎人]]的射击消耗和别人一样。',
          when: 'nation.viking.combatPct',
        },
        {
          h: '法兰克人',
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          list: [
            '[[job:hunter|猎人]]从每只猎物多得{{nation.frank.cadaverPct}}%的件数，向下取整。',
            '批次加成：[[good:sword_short|短剑]] +{{nation.frank.swordShortBonus}}，[[good:sword_long|长剑]] +{{nation.frank.swordLongBonus}}，[[good:spear_iron|铁矛]] +{{nation.frank.spearIronBonus}}，[[good:armor_chain|锁甲]] +{{nation.frank.armorChainBonus}}，[[good:armor_plate|板甲]] +{{nation.frank.armorPlateBonus}}。',
            '在作坊里，每批次计入经验加成的量是{{nation.frank.workshopCurveFactor}}倍，工匠用更少的批次就能达到加成的每一级，直到满产。解锁新职业所需的经验和别人涨得一样快。',
            '生一个孩子比对局规则多花{{nation.frank.childFoodExtra}}份食物。标准游戏中是{{nation.frank.childFood}}份，最多不超过{{family.childFoodMax}}份，这是一座住宅储藏室的容量。',
          ],
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          h: '拜占庭人',
          when: 'nation.byzantine.drillLimit',
        },
        {
          list: [
            '批次加成：[[good:coin|金币]] +{{nation.byzantine.coinBonus}}，[[good:tool_iron|铁质工具]] +{{nation.byzantine.toolIronBonus}}。',
            '生一个孩子比对局规则多花{{nation.byzantine.childFoodExtra}}份食物。标准游戏中是{{nation.byzantine.childFood}}份，最多不超过{{family.childFoodMax}}份。',
            '士兵在[[building:barracks|兵营]]里可以一直操练到 {{nation.byzantine.drillLimit}} 点战斗经验。',
            '战斗中经验增长只有 ×{{nation.byzantine.fightXpFactor}}。',
          ],
          when: 'nation.byzantine.drillLimit',
        },
        {
          p: '拜占庭士兵每花一枚[[good:coin|金币]]操练，得 {{nation.byzantine.coinPoints}} 点。',
          when: 'nation.byzantine.coinPoints',
        },
        {
          h: '萨拉森人',
          when: 'nation.saracen.scoutSight',
        },
        {
          list: [
            '[[job:scout|侦察兵]]能看{{nation.saracen.scoutSight}}格，而不是{{vision.scout}}格。',
            '行军中的士兵只损失别人{{nation.saracen.soldierWalkDrainPct}}%的体力和耐力。',
          ],
          when: 'nation.saracen.scoutSight',
        },
        {
          p: '他们可以在任何能建造的地面上建[[building:work_well_00|水井]]，不只是草地。',
          when: 'nation.saracen.wellAnyGround',
        },
        {
          h: '埃及人',
          when: 'nation.egypt.buildPacePct',
        },
        {
          list: [
            '[[job:builder|建筑工人]]干活快{{nation.egypt.buildPacePct}}%。',
            '[[job:collector|采集者]]开采更快：[[good:stone|毛石]]快{{nation.egypt.stonePacePct}}%，[[good:iron|铁矿]]快{{nation.egypt.ironPacePct}}%，[[good:gold|金矿]]快{{nation.egypt.goldPacePct}}%。搬运它们不受负重减速：陆地上每步少{{nation.egypt.stoneCarrySaved}}秒。',
            '批次加成：[[good:crockery|陶器]] +{{nation.egypt.crockeryBonus}}。',
            '埃及[[job:carrier|搬运工]]每次搬{{haul.egyptCarry}}份同种物资，每个埃及人往工地每次最多搬{{build.egyptCarry}}份。',
          ],
          when: 'nation.egypt.buildPacePct',
        },
        {
          p: '他们可以在任何能建造的地面上建[[building:work_well_00|水井]]，不只是草地。',
          when: 'nation.egypt.wellAnyGround',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:wildlife', 'article:fog'],
    },
  ],
};

import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: '民族',
  items: [
    {
      id: 'nations',
      name: '民族加成',
      lead: '每個民族都遵守共同規則，另有幾項自己的勞動加成，列在下面。各民族的戰士在武器和耐打上也有不同（[[article:damage|傷害計算器]]），有些貨物只有一個民族能做，見各自的說明。',
      blocks: [
        {
          p: '批次加成是作坊每一批額外多出的件數。它不隨經驗或工具增長，零頭會累積成整件。',
        },
        {
          h: '維京人',
          when: 'nation.viking.fightXpFactor',
        },
        {
          list: [
            '[[job:fisher|漁夫]]捕魚快{{nation.viking.fishPacePct}}%，帶著漁獲走路不受負重減速：陸地上每步少{{nation.viking.fishCarrySaved}}秒。',
            '[[job:collector|採集者]]砍[[good:wood|木材]]快{{nation.viking.woodPacePct}}%，搬運木材不受負重減速：陸地上每步少{{nation.viking.woodCarrySaved}}秒。',
            '批次加成：[[good:mead|蜂蜜酒]] +{{nation.viking.meadBonus}}。',
            '戰鬥經驗增長 ×{{nation.viking.fightXpFactor}}。',
          ],
          when: 'nation.viking.fightXpFactor',
        },
        {
          p: '戰鬥中的出手和射擊每分鐘只扣維京人{{nation.viking.combatPct}}%的體力和耐力，而不是{{work.combatPct}}%。[[job:hunter|獵人]]的射擊消耗和別人一樣。',
          when: 'nation.viking.combatPct',
        },
        {
          h: '法蘭克人',
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          list: [
            '[[job:hunter|獵人]]從每隻獵物多得{{nation.frank.cadaverPct}}%的件數，向下取整。',
            '批次加成：[[good:sword_short|短劍]] +{{nation.frank.swordShortBonus}}，[[good:sword_long|長劍]] +{{nation.frank.swordLongBonus}}，[[good:spear_iron|鐵矛]] +{{nation.frank.spearIronBonus}}，[[good:armor_chain|鎖甲]] +{{nation.frank.armorChainBonus}}，[[good:armor_plate|板甲]] +{{nation.frank.armorPlateBonus}}。',
            '在作坊裡，每批次計入經驗加成的量是{{nation.frank.workshopCurveFactor}}倍，工匠用更少的批次就能達到加成的每一級，直到滿產。解鎖新職業所需的經驗和別人漲得一樣快。',
            '生一個孩子比對局規則多花{{nation.frank.childFoodExtra}}份食物。標準遊戲中是{{nation.frank.childFood}}份，最多不超過{{family.childFoodMax}}份，這是一座住宅儲藏室的容量。',
          ],
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          h: '拜占庭人',
          when: 'nation.byzantine.drillLimit',
        },
        {
          list: [
            '批次加成：[[good:coin|金幣]] +{{nation.byzantine.coinBonus}}，[[good:tool_iron|鐵質工具]] +{{nation.byzantine.toolIronBonus}}。',
            '生一個孩子比對局規則多花{{nation.byzantine.childFoodExtra}}份食物。標準遊戲中是{{nation.byzantine.childFood}}份，最多不超過{{family.childFoodMax}}份。',
            '士兵在[[building:barracks|兵營]]裡可以一直操練到 {{nation.byzantine.drillLimit}} 點戰鬥經驗。',
            '戰鬥中經驗增長只有 ×{{nation.byzantine.fightXpFactor}}。',
          ],
          when: 'nation.byzantine.drillLimit',
        },
        {
          p: '拜占庭士兵每花一枚[[good:coin|金幣]]操練，得 {{nation.byzantine.coinPoints}} 點。',
          when: 'nation.byzantine.coinPoints',
        },
        {
          h: '薩拉森人',
          when: 'nation.saracen.scoutSight',
        },
        {
          list: [
            '[[job:scout|偵察兵]]能看{{nation.saracen.scoutSight}}格，而不是{{vision.scout}}格。',
            '行軍中的士兵只損失別人{{nation.saracen.soldierWalkDrainPct}}%的體力和耐力。',
          ],
          when: 'nation.saracen.scoutSight',
        },
        {
          p: '他們可以在任何能建造的地面上建[[building:work_well_00|水井]]，不只是草地。',
          when: 'nation.saracen.wellAnyGround',
        },
        {
          h: '埃及人',
          when: 'nation.egypt.buildPacePct',
        },
        {
          list: [
            '[[job:builder|建築工人]]幹活快{{nation.egypt.buildPacePct}}%。',
            '[[job:collector|採集者]]開採更快：[[good:stone|毛石]]快{{nation.egypt.stonePacePct}}%，[[good:iron|鐵礦]]快{{nation.egypt.ironPacePct}}%，[[good:gold|金礦]]快{{nation.egypt.goldPacePct}}%。搬運它們不受負重減速：陸地上每步少{{nation.egypt.stoneCarrySaved}}秒。',
            '批次加成：[[good:crockery|陶器]] +{{nation.egypt.crockeryBonus}}。',
            '埃及[[job:carrier|搬運工]]每次搬{{haul.egyptCarry}}份同種貨物，每個埃及人往工地每次最多搬{{build.egyptCarry}}份。',
          ],
          when: 'nation.egypt.buildPacePct',
        },
        {
          p: '他們可以在任何能建造的地面上建[[building:work_well_00|水井]]，不只是草地。',
          when: 'nation.egypt.wellAnyGround',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:wildlife', 'article:fog'],
    },
  ],
};

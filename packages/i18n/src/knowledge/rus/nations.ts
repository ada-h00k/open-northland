import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Народы',
  items: [
    {
      id: 'nations',
      name: 'Бонусы народов',
      lead: 'Каждый народ играет по общим правилам и имеет несколько своих бонусов в работе, они перечислены ниже. Воины народов различаются ещё оружием и стойкостью ([[article:damage|Калькулятор урона]]), а некоторые товары делает только один народ, как сказано в их описаниях.',
      blocks: [
        {
          p: 'Бонус к партии - это лишние штуки с каждой партии мастерской. Он не растёт с опытом и инструментом, а дробные части копятся до целых штук.',
        },
        {
          h: 'Викинги',
          when: 'nation.viking.fightXpFactor',
        },
        {
          list: [
            '[[job:fisher|Рыбак]] ловит на {{nation.viking.fishPacePct}}% быстрее и несёт улов без замедления от груза: шаг по земле короче на {{nation.viking.fishCarrySaved}} с.',
            '[[job:collector|Добытчик]] рубит [[good:wood|Дерево]] на {{nation.viking.woodPacePct}}% быстрее и несёт его без замедления от груза: шаг по земле короче на {{nation.viking.woodCarrySaved}} с.',
            'Бонус к партии: [[good:mead|Медовуха]] +{{nation.viking.meadBonus}}.',
            'Боевой опыт растёт ×{{nation.viking.fightXpFactor}}.',
          ],
          when: 'nation.viking.fightXpFactor',
        },
        {
          p: 'Удары и выстрелы в бою снимают с викингов {{nation.viking.combatPct}}% Энергии и Стамины в минуту вместо {{work.combatPct}}%. Выстрел [[job:hunter|Охотника]] стоит им столько же, сколько остальным.',
          when: 'nation.viking.combatPct',
        },
        {
          h: 'Франки',
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          list: [
            '[[job:hunter|Охотник]] получает с каждой добычи на {{nation.frank.cadaverPct}}% больше штук, с округлением вниз.',
            'Бонус к партии: [[good:sword_short|Короткий Меч]] +{{nation.frank.swordShortBonus}}, [[good:sword_long|Длинный Меч]] +{{nation.frank.swordLongBonus}}, [[good:spear_iron|Железное Копье]] +{{nation.frank.spearIronBonus}}, [[good:armor_chain|Кольчуга]] +{{nation.frank.armorChainBonus}}, [[good:armor_plate|Пластинчатые Доспехи]] +{{nation.frank.armorPlateBonus}}.',
            'В мастерских каждая партия засчитывается в бонус опыта в {{nation.frank.workshopCurveFactor}} раза, поэтому ремесленник доходит до любого его уровня, вплоть до полной выработки, за меньшее число партий. Опыт, открывающий новые профессии, растёт как у всех.',
            'Ребёнок стоит на {{nation.frank.childFoodExtra}} еды больше, чем по правилам матча. В стандартной игре это {{nation.frank.childFood}}, и никогда не больше {{family.childFoodMax}}: столько вмещает кладовая дома.',
          ],
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          h: 'Византийцы',
          when: 'nation.byzantine.drillLimit',
        },
        {
          list: [
            'Бонус к партии: [[good:coin|Монета]] +{{nation.byzantine.coinBonus}}, [[good:tool_iron|Железный Инструмент]] +{{nation.byzantine.toolIronBonus}}.',
            'Ребёнок стоит на {{nation.byzantine.childFoodExtra}} еды больше, чем по правилам матча. В стандартной игре это {{nation.byzantine.childFood}}, и никогда не больше {{family.childFoodMax}}.',
            'Солдат тренируется в [[building:barracks|Казармах]] до {{nation.byzantine.drillLimit}} очков боевого опыта.',
            'В бою опыт растёт лишь ×{{nation.byzantine.fightXpFactor}}.',
          ],
          when: 'nation.byzantine.drillLimit',
        },
        {
          p: 'Муштра даёт византийскому солдату {{nation.byzantine.coinPoints}} очков за каждую [[good:coin|Монету]].',
          when: 'nation.byzantine.coinPoints',
        },
        {
          h: 'Сарацины',
          when: 'nation.saracen.scoutSight',
        },
        {
          list: [
            '[[job:scout|Разведчик]] видит на {{nation.saracen.scoutSight}} гексов вместо {{vision.scout}}.',
            'Солдат на марше теряет лишь {{nation.saracen.soldierWalkDrainPct}}% той Энергии и Стамины, что теряют другие.',
          ],
          when: 'nation.saracen.scoutSight',
        },
        {
          p: '[[building:work_well_00|Колодец]] они строят на любой земле, где можно строить, а не только на траве.',
          when: 'nation.saracen.wellAnyGround',
        },
        {
          h: 'Египтяне',
          when: 'nation.egypt.buildPacePct',
        },
        {
          list: [
            '[[job:builder|Строитель]] работает на {{nation.egypt.buildPacePct}}% быстрее.',
            '[[job:collector|Добытчик]] добывает быстрее: [[good:stone|Булыжник]] на {{nation.egypt.stonePacePct}}%, [[good:iron|Железо]] на {{nation.egypt.ironPacePct}}% и [[good:gold|Золото]] на {{nation.egypt.goldPacePct}}%. Он несёт их без замедления от груза: шаг по земле короче на {{nation.egypt.stoneCarrySaved}} с.',
            'Бонус к партии: [[good:crockery|Посуда]] +{{nation.egypt.crockeryBonus}}.',
            'Египетский [[job:carrier|Носильщик]] несёт {{haul.egyptCarry}} шт. одного товара за раз, а каждый египтянин носит на стройку до {{build.egyptCarry}} шт.',
          ],
          when: 'nation.egypt.buildPacePct',
        },
        {
          p: '[[building:work_well_00|Колодец]] они строят на любой земле, где можно строить, а не только на траве.',
          when: 'nation.egypt.wellAnyGround',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:wildlife', 'article:fog'],
    },
  ],
};

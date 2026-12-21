import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Nations',
  items: [
    {
      id: 'nations',
      name: 'Nation Bonuses',
      lead: "Every nation plays by the common rules and has a few work bonuses of its own, listed below. The nations' fighters also differ in weapons and toughness ([[article:damage|Damage calculator]]), and some goods are made by one nation only, as their descriptions say.",
      blocks: [
        {
          p: 'A batch bonus is extra pieces from every workshop batch. It does not grow with experience or tools, and fractions add up to whole pieces.',
        },
        {
          h: 'Vikings',
          when: 'nation.viking.fightXpFactor',
        },
        {
          list: [
            'The [[job:fisher|Fisherman]] fishes {{nation.viking.fishPacePct}}% faster and carries his catch without the load slowing him: a step on land is {{nation.viking.fishCarrySaved}} s shorter.',
            'The [[job:collector|Extractor]] chops [[good:wood|Wood]] {{nation.viking.woodPacePct}}% faster and carries it without the load slowing him: a step on land is {{nation.viking.woodCarrySaved}} s shorter.',
            'Batch bonus: [[good:mead|Mead]] +{{nation.viking.meadBonus}}.',
            'Combat experience grows ×{{nation.viking.fightXpFactor}}.',
          ],
          when: 'nation.viking.fightXpFactor',
        },
        {
          p: "Blows and shots in combat cost Vikings {{nation.viking.combatPct}}% Energy and Stamina a minute instead of {{work.combatPct}}%. The [[job:hunter|Hunter]]'s shot costs them as much as anyone else.",
          when: 'nation.viking.combatPct',
        },
        {
          h: 'Franks',
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          list: [
            'The [[job:hunter|Hunter]] gets {{nation.frank.cadaverPct}}% more pieces from every kill, rounded down.',
            'Batch bonus: [[good:sword_short|Shortsword]] +{{nation.frank.swordShortBonus}}, [[good:sword_long|Longsword]] +{{nation.frank.swordLongBonus}}, [[good:spear_iron|Iron Spear]] +{{nation.frank.spearIronBonus}}, [[good:armor_chain|Chain Mail]] +{{nation.frank.armorChainBonus}}, [[good:armor_plate|Plate Armour]] +{{nation.frank.armorPlateBonus}}.',
            'In workshops each batch counts {{nation.frank.workshopCurveFactor}} times toward the experience bonus, so a craftsman reaches every level of it, full output included, after fewer batches. The experience that unlocks new trades grows as for everyone else.',
            "A child costs {{nation.frank.childFoodExtra}} Food more than the match rules say. In the standard game that is {{nation.frank.childFood}}, and never more than {{family.childFoodMax}}, the most a home's larder holds.",
          ],
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          h: 'Byzantines',
          when: 'nation.byzantine.drillLimit',
        },
        {
          list: [
            'Batch bonus: [[good:coin|Coin]] +{{nation.byzantine.coinBonus}}, [[good:tool_iron|Iron Tool]] +{{nation.byzantine.toolIronBonus}}.',
            'A child costs {{nation.byzantine.childFoodExtra}} Food more than the match rules say. In the standard game that is {{nation.byzantine.childFood}}, and never more than {{family.childFoodMax}}.',
            'A soldier drills in the [[building:barracks|Barracks]] up to {{nation.byzantine.drillLimit}} points of combat experience.',
            'In combat, experience grows only ×{{nation.byzantine.fightXpFactor}}.',
          ],
          when: 'nation.byzantine.drillLimit',
        },
        {
          p: 'Drill gives a Byzantine soldier {{nation.byzantine.coinPoints}} points for every [[good:coin|Coin]].',
          when: 'nation.byzantine.coinPoints',
        },
        {
          h: 'Saracens',
          when: 'nation.saracen.scoutSight',
        },
        {
          list: [
            'The [[job:scout|Scout]] sees {{nation.saracen.scoutSight}} hexes instead of {{vision.scout}}.',
            'A marching soldier loses only {{nation.saracen.soldierWalkDrainPct}}% of the Energy and Stamina others lose.',
          ],
          when: 'nation.saracen.scoutSight',
        },
        {
          p: 'They build the [[building:work_well_00|Well]] on any buildable ground, not only on grass.',
          when: 'nation.saracen.wellAnyGround',
        },
        {
          h: 'Egyptians',
          when: 'nation.egypt.buildPacePct',
        },
        {
          list: [
            'The [[job:builder|Builder]] works {{nation.egypt.buildPacePct}}% faster.',
            'The [[job:collector|Extractor]] mines faster: [[good:stone|Quarrystone]] by {{nation.egypt.stonePacePct}}%, [[good:iron|Iron]] by {{nation.egypt.ironPacePct}}% and [[good:gold|Gold]] by {{nation.egypt.goldPacePct}}%. He carries them without the load slowing him: a step on land is {{nation.egypt.stoneCarrySaved}} s shorter.',
            'Batch bonus: [[good:crockery|Crockery]] +{{nation.egypt.crockeryBonus}}.',
            'An Egyptian [[job:carrier|Carrier]] carries {{haul.egyptCarry}} pieces of one good at once, and every Egyptian carries up to {{build.egyptCarry}} pieces to a building site.',
          ],
          when: 'nation.egypt.buildPacePct',
        },
        {
          p: 'They build the [[building:work_well_00|Well]] on any buildable ground, not only on grass.',
          when: 'nation.egypt.wellAnyGround',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:wildlife', 'article:fog'],
    },
  ],
};

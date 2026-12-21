import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Popoli',
  items: [
    {
      id: 'nations',
      name: 'Bonus dei popoli',
      lead: 'Ogni popolo segue le regole comuni e ha alcuni bonus di lavoro propri, elencati qui sotto. I combattenti dei popoli differiscono anche per armi e resistenza ([[article:damage|Calcolatore dei danni]]), e alcuni beni li produce un solo popolo, come dicono le loro descrizioni.',
      blocks: [
        {
          p: 'Un bonus di produzione è un numero di pezzi in più da ogni ciclo di bottega. Non cresce con l’esperienza né con gli attrezzi, e le frazioni si sommano fino a pezzi interi.',
        },
        {
          h: 'Vichinghi',
          when: 'nation.viking.fightXpFactor',
        },
        {
          list: [
            'Il [[job:fisher|Pescatore]] pesca il {{nation.viking.fishPacePct}}% più in fretta e porta il pescato senza che il carico lo rallenti: un passo sulla terra dura {{nation.viking.fishCarrySaved}} s in meno.',
            'L’[[job:collector|Estrattore]] taglia il [[good:wood|legno]] il {{nation.viking.woodPacePct}}% più in fretta e lo porta senza che il carico lo rallenti: un passo sulla terra dura {{nation.viking.woodCarrySaved}} s in meno.',
            'Bonus di produzione: [[good:mead|Idromele]] +{{nation.viking.meadBonus}}.',
            'L’esperienza di combattimento cresce ×{{nation.viking.fightXpFactor}}.',
          ],
          when: 'nation.viking.fightXpFactor',
        },
        {
          p: 'Colpi e tiri in combattimento costano ai Vichinghi il {{nation.viking.combatPct}}% di Energia e Resistenza al minuto invece del {{work.combatPct}}%. Il tiro del [[job:hunter|cacciatore]] costa loro quanto agli altri.',
          when: 'nation.viking.combatPct',
        },
        {
          h: 'Franchi',
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          list: [
            'Il [[job:hunter|cacciatore]] ricava da ogni preda il {{nation.frank.cadaverPct}}% di pezzi in più, arrotondato per difetto.',
            'Bonus di produzione: [[good:sword_short|Spada corta]] +{{nation.frank.swordShortBonus}}, [[good:sword_long|Spada lunga]] +{{nation.frank.swordLongBonus}}, [[good:spear_iron|Lancia di ferro]] +{{nation.frank.spearIronBonus}}, [[good:armor_chain|Cotta di maglia]] +{{nation.frank.armorChainBonus}}, [[good:armor_plate|Armatura di piastre]] +{{nation.frank.armorPlateBonus}}.',
            'Nelle botteghe ogni ciclo conta {{nation.frank.workshopCurveFactor}} volte per il bonus dell’esperienza, quindi un artigiano raggiunge ogni suo livello, fino alla produzione piena, con meno cicli. L’esperienza che sblocca nuove professioni cresce come per tutti gli altri.',
            'Un bambino costa {{nation.frank.childFoodExtra}} di cibo in più di quanto dicono le regole della partita. Nel gioco standard sono {{nation.frank.childFood}}, e mai più di {{family.childFoodMax}}, quanto contiene la dispensa di una casa.',
          ],
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          h: 'Bizantini',
          when: 'nation.byzantine.drillLimit',
        },
        {
          list: [
            'Bonus di produzione: [[good:coin|Moneta]] +{{nation.byzantine.coinBonus}}, [[good:tool_iron|attrezzo di ferro]] +{{nation.byzantine.toolIronBonus}}.',
            'Un bambino costa {{nation.byzantine.childFoodExtra}} di cibo in più di quanto dicono le regole della partita. Nel gioco standard sono {{nation.byzantine.childFood}}, e mai più di {{family.childFoodMax}}.',
            'Un soldato si addestra nella [[building:barracks|caserma]] fino a {{nation.byzantine.drillLimit}} punti di esperienza di combattimento.',
            'In combattimento l’esperienza cresce solo ×{{nation.byzantine.fightXpFactor}}.',
          ],
          when: 'nation.byzantine.drillLimit',
        },
        {
          p: 'L’addestramento dà a un soldato bizantino {{nation.byzantine.coinPoints}} punti per ogni [[good:coin|Moneta]].',
          when: 'nation.byzantine.coinPoints',
        },
        {
          h: 'Saraceni',
          when: 'nation.saracen.scoutSight',
        },
        {
          list: [
            'L’[[job:scout|Esploratore]] vede a {{nation.saracen.scoutSight}} esagoni invece di {{vision.scout}}.',
            'Un soldato in marcia perde solo il {{nation.saracen.soldierWalkDrainPct}}% dell’Energia e della Resistenza che perdono gli altri.',
          ],
          when: 'nation.saracen.scoutSight',
        },
        {
          p: 'Costruiscono il [[building:work_well_00|Pozzo]] su qualsiasi terreno edificabile, non solo sull’erba.',
          when: 'nation.saracen.wellAnyGround',
        },
        {
          h: 'Egizi',
          when: 'nation.egypt.buildPacePct',
        },
        {
          list: [
            'Il [[job:builder|Costruttore]] lavora il {{nation.egypt.buildPacePct}}% più in fretta.',
            'L’[[job:collector|Estrattore]] estrae più in fretta: [[good:stone|pietra grezza]] del {{nation.egypt.stonePacePct}}%, [[good:iron|ferro]] del {{nation.egypt.ironPacePct}}% e [[good:gold|oro]] del {{nation.egypt.goldPacePct}}%. Li porta senza che il carico lo rallenti: un passo sulla terra dura {{nation.egypt.stoneCarrySaved}} s in meno.',
            'Bonus di produzione: [[good:crockery|Vasellame]] +{{nation.egypt.crockeryBonus}}.',
            'Un [[job:carrier|trasportatore]] egizio porta {{haul.egyptCarry}} pezzi dello stesso bene alla volta, e ogni egizio porta fino a {{build.egyptCarry}} pezzi a un cantiere.',
          ],
          when: 'nation.egypt.buildPacePct',
        },
        {
          p: 'Costruiscono il [[building:work_well_00|Pozzo]] su qualsiasi terreno edificabile, non solo sull’erba.',
          when: 'nation.egypt.wellAnyGround',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:wildlife', 'article:fog'],
    },
  ],
};

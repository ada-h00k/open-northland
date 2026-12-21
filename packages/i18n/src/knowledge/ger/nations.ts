import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Völker',
  items: [
    {
      id: 'nations',
      name: 'Boni der Völker',
      lead: 'Jedes Volk spielt nach den gemeinsamen Regeln und hat einige eigene Boni bei der Arbeit, die unten stehen. Die Kämpfer der Völker unterscheiden sich auch in Waffen und Härte ([[article:damage|Schadensrechner]]), und manche Waren stellt nur ein Volk her, wie ihre Beschreibungen sagen.',
      blocks: [
        {
          p: 'Ein Chargenbonus sind zusätzliche Stücke aus jeder Werkstattcharge. Er wächst nicht mit Erfahrung oder Werkzeug, und Bruchteile sammeln sich zu ganzen Stücken.',
        },
        {
          h: 'Wikinger',
          when: 'nation.viking.fightXpFactor',
        },
        {
          list: [
            'Der [[job:fisher|Fischer]] fischt {{nation.viking.fishPacePct}}% schneller und trägt seinen Fang, ohne dass die Last ihn bremst: Ein Schritt auf Land ist {{nation.viking.fishCarrySaved}} s kürzer.',
            'Der [[job:collector|Abbauer]] schlägt [[good:wood|Holz]] {{nation.viking.woodPacePct}}% schneller und trägt es, ohne dass die Last ihn bremst: Ein Schritt auf Land ist {{nation.viking.woodCarrySaved}} s kürzer.',
            'Chargenbonus: [[good:mead|Met]] +{{nation.viking.meadBonus}}.',
            'Kampferfahrung wächst ×{{nation.viking.fightXpFactor}}.',
          ],
          when: 'nation.viking.fightXpFactor',
        },
        {
          p: 'Hiebe und Schüsse im Kampf kosten Wikinger {{nation.viking.combatPct}}% Energie und Kondition pro Minute statt {{work.combatPct}}%. Der Schuss des [[job:hunter|Jägers]] kostet sie so viel wie alle anderen.',
          when: 'nation.viking.combatPct',
        },
        {
          h: 'Franken',
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          list: [
            'Der [[job:hunter|Jäger]] bekommt aus jeder Beute {{nation.frank.cadaverPct}}% mehr Stücke, abgerundet.',
            'Chargenbonus: [[good:sword_short|Kurzschwert]] +{{nation.frank.swordShortBonus}}, [[good:sword_long|Langschwert]] +{{nation.frank.swordLongBonus}}, [[good:spear_iron|Eisenspeer]] +{{nation.frank.spearIronBonus}}, [[good:armor_chain|Kettenhemd]] +{{nation.frank.armorChainBonus}}, [[good:armor_plate|Plattenrüstung]] +{{nation.frank.armorPlateBonus}}.',
            'In Werkstätten zählt jede Charge {{nation.frank.workshopCurveFactor}}-fach für den Erfahrungsbonus, also erreicht ein Handwerker jede Stufe davon bis zur vollen Leistung nach weniger Chargen. Die Erfahrung, die neue Berufe freischaltet, wächst wie bei allen anderen.',
            'Ein Kind kostet {{nation.frank.childFoodExtra}} Nahrung mehr, als die Spielregeln sagen. Im Standardspiel sind das {{nation.frank.childFood}}, und nie mehr als {{family.childFoodMax}}, so viel fasst die Vorratskammer eines Hauses.',
          ],
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          h: 'Byzantiner',
          when: 'nation.byzantine.drillLimit',
        },
        {
          list: [
            'Chargenbonus: [[good:coin|Münze]] +{{nation.byzantine.coinBonus}}, [[good:tool_iron|Eisenwerkzeug]] +{{nation.byzantine.toolIronBonus}}.',
            'Ein Kind kostet {{nation.byzantine.childFoodExtra}} Nahrung mehr, als die Spielregeln sagen. Im Standardspiel sind das {{nation.byzantine.childFood}}, und nie mehr als {{family.childFoodMax}}.',
            'Ein Soldat übt in der [[building:barracks|Kaserne]] bis zu {{nation.byzantine.drillLimit}} Punkte Kampferfahrung.',
            'Im Kampf wächst die Erfahrung nur ×{{nation.byzantine.fightXpFactor}}.',
          ],
          when: 'nation.byzantine.drillLimit',
        },
        {
          p: 'Der Drill gibt einem byzantinischen Soldaten {{nation.byzantine.coinPoints}} Punkte für jede [[good:coin|Münze]].',
          when: 'nation.byzantine.coinPoints',
        },
        {
          h: 'Sarazenen',
          when: 'nation.saracen.scoutSight',
        },
        {
          list: [
            'Der [[job:scout|Kundschafter]] sieht {{nation.saracen.scoutSight}} Hexfelder weit statt {{vision.scout}}.',
            'Ein marschierender Soldat verliert nur {{nation.saracen.soldierWalkDrainPct}}% der Energie und Kondition, die andere verlieren.',
          ],
          when: 'nation.saracen.scoutSight',
        },
        {
          p: 'Sie bauen den [[building:work_well_00|Brunnen]] auf jedem bebaubaren Boden, nicht nur auf Gras.',
          when: 'nation.saracen.wellAnyGround',
        },
        {
          h: 'Ägypter',
          when: 'nation.egypt.buildPacePct',
        },
        {
          list: [
            'Der [[job:builder|Bauarbeiter]] arbeitet {{nation.egypt.buildPacePct}}% schneller.',
            'Der [[job:collector|Abbauer]] baut schneller ab: [[good:stone|Bruchstein]] um {{nation.egypt.stonePacePct}}%, [[good:iron|Eisen]] um {{nation.egypt.ironPacePct}}% und [[good:gold|Gold]] um {{nation.egypt.goldPacePct}}%. Er trägt sie, ohne dass die Last ihn bremst: Ein Schritt auf Land ist {{nation.egypt.stoneCarrySaved}} s kürzer.',
            'Chargenbonus: [[good:crockery|Geschirr]] +{{nation.egypt.crockeryBonus}}.',
            'Ein ägyptischer [[job:carrier|Träger]] trägt {{haul.egyptCarry}} Stück einer Ware auf einmal, und jeder Ägypter trägt bis zu {{build.egyptCarry}} Stück zu einer Baustelle.',
          ],
          when: 'nation.egypt.buildPacePct',
        },
        {
          p: 'Sie bauen den [[building:work_well_00|Brunnen]] auf jedem bebaubaren Boden, nicht nur auf Gras.',
          when: 'nation.egypt.wellAnyGround',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:wildlife', 'article:fog'],
    },
  ],
};

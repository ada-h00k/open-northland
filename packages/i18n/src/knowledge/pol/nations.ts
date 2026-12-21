import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Narody',
  items: [
    {
      id: 'nations',
      name: 'Premie narodów',
      lead: 'Każdy naród gra według wspólnych zasad i ma kilka własnych premii w pracy, opisanych niżej. Wojownicy narodów różnią się też bronią i odpornością ([[article:damage|Kalkulator obrażeń]]), a niektóre wyroby robi tylko jeden naród, co podają ich opisy.',
      blocks: [
        {
          p: 'Premia do partii warsztatu to dodatkowe sztuki z każdej partii. Nie rośnie z doświadczeniem ani narzędziem, a ułamki zbierają się do pełnych sztuk.',
        },
        {
          h: 'Wikingowie',
          when: 'nation.viking.fightXpFactor',
        },
        {
          list: [
            '[[job:fisher|Rybak]] łowi o {{nation.viking.fishPacePct}}% szybciej, a złowioną rybę niesie bez spowolnienia od ładunku: krok na lądzie krótszy o {{nation.viking.fishCarrySaved}} s.',
            '[[job:collector|Zbieracz]] rąbie [[good:wood|Drewno]] o {{nation.viking.woodPacePct}}% szybciej i niesie je bez spowolnienia od ładunku: krok na lądzie krótszy o {{nation.viking.woodCarrySaved}} s.',
            'Premia do partii: [[good:mead|Miód Pitny]] +{{nation.viking.meadBonus}}.',
            'Doświadczenie w walce przybywa ×{{nation.viking.fightXpFactor}}.',
          ],
          when: 'nation.viking.fightXpFactor',
        },
        {
          p: 'Ciosy i strzały w walce zabierają Wikingom {{nation.viking.combatPct}}% Energii i Wytrzymałości na minutę zamiast {{work.combatPct}}%. Strzał [[job:hunter|Myśliwego]] kosztuje ich tyle co innych.',
          when: 'nation.viking.combatPct',
        },
        {
          h: 'Frankowie',
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          list: [
            '[[job:hunter|Myśliwy]] dostaje z każdej zdobyczy o {{nation.frank.cadaverPct}}% więcej sztuk, w zaokrągleniu w dół.',
            'Premia do partii: [[good:sword_short|Krótki Miecz]] +{{nation.frank.swordShortBonus}}, [[good:sword_long|Długi Miecz]] +{{nation.frank.swordLongBonus}}, [[good:spear_iron|Żelazna Włócznia]] +{{nation.frank.spearIronBonus}}, [[good:armor_chain|Kolczuga]] +{{nation.frank.armorChainBonus}}, [[good:armor_plate|Zbroja Płytowa]] +{{nation.frank.armorPlateBonus}}.',
            'W warsztatach każda partia liczy się do premii z doświadczenia {{nation.frank.workshopCurveFactor}} razy, więc rzemieślnik dochodzi do każdego poziomu premii, aż po pełną wydajność, po mniejszej liczbie partii. Doświadczenie potrzebne do nowych zawodów przybywa jak u innych.',
            'Dziecko kosztuje o {{nation.frank.childFoodExtra}} jedzenia więcej, niż mówią zasady meczu. W grze standardowej to {{nation.frank.childFood}}, a nigdy więcej niż {{family.childFoodMax}}, bo tyle mieści spiżarnia domu.',
          ],
          when: 'nation.frank.workshopCurveFactor',
        },
        {
          h: 'Bizantyjczycy',
          when: 'nation.byzantine.drillLimit',
        },
        {
          list: [
            'Premia do partii: [[good:coin|Moneta]] +{{nation.byzantine.coinBonus}}, [[good:tool_iron|Żelazne Narzędzie]] +{{nation.byzantine.toolIronBonus}}.',
            'Dziecko kosztuje o {{nation.byzantine.childFoodExtra}} jedzenia więcej, niż mówią zasady meczu. W grze standardowej to {{nation.byzantine.childFood}}, a nigdy więcej niż {{family.childFoodMax}}.',
            'Żołnierz ćwiczy w [[building:barracks|Koszarach]] aż do {{nation.byzantine.drillLimit}} pkt doświadczenia w walce.',
            'W walce doświadczenie przybywa tylko ×{{nation.byzantine.fightXpFactor}}.',
          ],
          when: 'nation.byzantine.drillLimit',
        },
        {
          p: 'Musztra daje bizantyjskiemu żołnierzowi {{nation.byzantine.coinPoints}} pkt za każdą [[good:coin|Monetę]].',
          when: 'nation.byzantine.coinPoints',
        },
        {
          h: 'Saraceni',
          when: 'nation.saracen.scoutSight',
        },
        {
          list: [
            '[[job:scout|Zwiadowca]] widzi na {{nation.saracen.scoutSight}} hexów zamiast {{vision.scout}}.',
            'Żołnierz w marszu traci Energię i Wytrzymałość tylko w {{nation.saracen.soldierWalkDrainPct}}% tego, co inni.',
          ],
          when: 'nation.saracen.scoutSight',
        },
        {
          p: '[[building:work_well_00|Studnię]] stawiają na każdym gruncie, na którym da się budować, nie tylko na trawie.',
          when: 'nation.saracen.wellAnyGround',
        },
        {
          h: 'Egipcjanie',
          when: 'nation.egypt.buildPacePct',
        },
        {
          list: [
            '[[job:builder|Budowniczy]] pracuje o {{nation.egypt.buildPacePct}}% szybciej.',
            '[[job:collector|Zbieracz]] wydobywa szybciej [[good:stone|Kamień]] o {{nation.egypt.stonePacePct}}%, [[good:iron|Żelazo]] o {{nation.egypt.ironPacePct}}% i [[good:gold|Złoto]] o {{nation.egypt.goldPacePct}}%. Niesie je bez spowolnienia od ładunku: krok na lądzie krótszy o {{nation.egypt.stoneCarrySaved}} s.',
            'Premia do partii: [[good:crockery|Naczynia]] +{{nation.egypt.crockeryBonus}}.',
            'Egipski [[job:carrier|Tragarz]] niesie naraz {{haul.egyptCarry}} sztuki jednego towaru, a każdy Egipcjanin nosi na plac budowy do {{build.egyptCarry}} sztuk.',
          ],
          when: 'nation.egypt.buildPacePct',
        },
        {
          p: '[[building:work_well_00|Studnię]] stawiają na każdym gruncie, na którym da się budować, nie tylko na trawie.',
          when: 'nation.egypt.wellAnyGround',
        },
      ],
      see: ['article:exp-work', 'article:exp-combat', 'article:family', 'article:wildlife', 'article:fog'],
    },
  ],
};

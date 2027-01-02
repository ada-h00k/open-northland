import type { ArticleGroup } from '../article.js';

export const SETTLERS: ArticleGroup = {
  group: 'Osadnicy',
  items: [
    {
      id: 'needs',
      name: 'Potrzeby',
      lead: 'Przy {{need.drivePct}}% paska osadnik rzuca pracę i idzie uzupełnić potrzebę.',
      blocks: [
        {
          p: 'Ustawienie lobby "Potrzeby: Wyłączone" zatrzymuje paski i znosi głód.',
        },
        {
          h: 'Paski',
        },
        {
          table: {
            head: ['Pasek', 'Spada z czasem', 'Spada przy pracy', 'Uzupełnia', 'Przy 0%'],
            rows: [
              [
                'Energia',
                '{{need.energyMinutePct}}% na minutę',
                'tak',
                '[[article:food|posiłek]]',
                '[[article:health|umiera po {{health.starveTime}}]]',
              ],
              [
                'Wytrzymałość',
                '{{need.staminaMinutePct}}% na minutę',
                'tak',
                'sen',
                'ataki o {{fatigue.spentAttackPct}}% wolniejsze, szansa na celny strzał niższa o {{fatigue.spentAimPct}} pkt proc.; krok zwalnia już od {{need.drivePct}}%',
              ],
              ['Towarzystwo', '{{need.companyMinutePct}}% na minutę', 'nie', 'rozmowa', 'bez kary'],
              [
                'Religia',
                'nie',
                'tylko broń i zbroje',
                '[[article:religion|modlitwa]]',
                'nie wytwarza broni ani zbroi',
              ],
            ],
            foot: 'Na starcie mapy każdy pasek ma losowo {{need.startMinPct}}-100%.',
          },
        },
        {
          h: 'Praca, marsz i walka',
        },
        {
          table: {
            head: ['Co robi', 'Energia na minutę', 'Wytrzymałość na minutę'],
            rows: [
              ['Stoi', '{{need.energyMinutePct}}%', '{{need.staminaMinutePct}}%'],
              ['Idzie', '{{walk.energyPct}}%', '{{need.staminaMinutePct}}%'],
              ['Pracuje, w każdym zawodzie tyle samo', '{{work.energyPct}}%', '{{work.staminaPct}}%'],
              [
                'Walczy: każdy cios i strzał, także strzał myśliwego',
                '{{combat.energyPct}}%',
                '{{combat.staminaPct}}%',
              ],
            ],
            num: [1, 2],
            foot: 'To cały spadek, razem z tym z upływu czasu. Ładunek w ręku nic nie dodaje, gdy osadnik ma [[good:shoes|Buty]]. Boso traci co minutę więcej Energii: {{barefoot.roadPct}}% na drodze, {{barefoot.landPct}}% na zwykłym terenie i {{barefoot.roughPct}}% na piasku, w górach i na śniegu, a z ładunkiem {{barefoot.roadLadenPct}}%, {{barefoot.landLadenPct}}% i {{barefoot.roughLadenPct}}%. Kobiety nie noszą butów i w marszu tracą tyle, co stojąc: {{need.energyMinutePct}}%.',
          },
        },
        {
          p: '[[tribe:1|Wikingowie]] tracą w walce tyle samo co w marszu w butach: {{nation.viking.combatPct}}% Energii i {{need.staminaMinutePct}}% Wytrzymałości na minutę. Strzał Myśliwego kosztuje ich tyle co innych.',
          when: 'nation.viking.combatPct',
        },
        {
          h: 'Progi',
        },
        {
          figure: {
            id: 'need-bar',
            caption: 'Co się dzieje na pasku',
          },
        },
        {
          table: {
            head: ['Poziom', 'Co się dzieje'],
            rows: [
              [
                '{{need.criticalPct}}%',
                'Powiadomienie o Energii, Wytrzymałości lub Religii. Przy Energii i Wytrzymałości ładunek już nie czeka: trafia na ziemię albo zostaje w odstawionym wózku.',
              ],
              [
                '{{need.drivePct}}%',
                'Kończy czynność, odnosi niesiony ładunek i rzuca pracę. Przy Energii przerywa też marsz z pustymi rękami, a niesione jedzenie zjada na miejscu. Przy Wytrzymałości krok jest wolniejszy o {{step.tiredExtra}} s, ataki o {{fatigue.tiredAttackPct}}% wolniejsze, a szansa na celny strzał niższa o {{fatigue.tiredAimPct}} pkt proc.',
              ],
              [
                '{{need.satedPct}}%',
                'Osadnik w domu dopełnia Wytrzymałość, potem Energię do tego poziomu i wychodzi.',
              ],
              [
                '{{need.overfillPct}}%',
                'Tyle najwyżej mieści pasek. Posiłek albo sen w domu może odłożyć zapas ponad 100%.',
              ],
            ],
          },
        },
        {
          h: 'Sen',
        },
        {
          table: {
            head: ['Kto', 'Czas snu', 'Wytrzymałość za sen: poza domem', 'w domu'],
            rows: [
              ['Mężczyzna', '{{sleep.manSeconds}} s', '+{{sleep.manAwayPct}}%', '+{{sleep.manHomePct}}%'],
              [
                '[[job:woman|Kobieta]]',
                '{{sleep.womanSeconds}} s',
                '+{{sleep.womanAwayPct}}%',
                '+{{sleep.womanHomePct}}%',
              ],
              [
                'Kupiec, Zwiadowca (zawsze jak w domu)',
                '{{sleep.manSeconds}} s',
                '+{{sleep.manHomePct}}%',
                '-',
              ],
              ['Żołnierz (gdziekolwiek śpi)', '{{sleep.soldierSeconds}} s', '+{{sleep.soldierPct}}%', '-'],
            ],
            num: [1, 2, 3],
          },
        },
        {
          h: 'Wyjątki',
        },
        {
          table: {
            head: ['Kto', 'Paski'],
            rows: [
              ['Niemowlę, dziecko', 'Brak. Dorosły zaczyna ze 100% na każdym pasku.'],
              ['[[article:heroes|Bohater]]', 'Brak.'],
              ['Potwory, zwierzęta', 'Brak.'],
              ['Żołnierz', 'Bez Towarzystwa.'],
              [
                'Noszący [[good:amulet_wanderer|Amulet Wędrowca]]',
                'Energia i Wytrzymałość nie spadają ani z czasem, ani przy pracy, ani w drodze, ani boso. Posiłek i sen nadal je uzupełniają, Towarzystwo i Religia działają jak zwykle.',
              ],
              ['Pasażer wozu', 'Paski nie spadają, zdrowie się nie zmienia.'],
              [
                'Pasażer statku',
                'Najpierw pije to, co ma przy sobie. Gdy statek stoi przy brzegu, schodzi na ląd zjeść, a na morzu je z ładowni. Śpi jak poza domem, rozmawia. Modli się dopiero na lądzie.',
              ],
            ],
          },
        },
        {
          h: 'Religia i Towarzystwo',
        },
        {
          p: 'Osadnik modli się, aż Religia dojdzie do 100% albo Energia lub Wytrzymałość spadnie do {{need.drivePct}}%. Kto się modli, gdzie i ile to daje: [[article:religion|Religia i świątynia]].',
        },
        {
          table: {
            head: ['Czynność', 'Czas', 'Daje'],
            rows: [
              ['Rozmowa', '{{talk.shortSeconds}}-{{talk.longSeconds}} s', 'Do +{{talk.pct}}% Towarzystwa.'],
              ['Zrobienie dziecka, każde z rodziców', '-', '+{{family.coupleCompanyPct}}% Towarzystwa.'],
              ['Łyk [[good:beer|Piwa]]', '-', 'Towarzystwo nie spada przez {{draught.beerHold}}.'],
            ],
            num: [1],
          },
        },
        {
          p: 'Samotny osadnik wybiera rozmówcę tak, żeby osada straciła jak najmniej pracy: najchętniej kogoś blisko, kto stoi bezczynnie albo sam potrzebuje rozmowy. Im niższe Towarzystwo, tym dalej pójdzie i tym chętniej oderwie od pracy kogoś, komu rozmowa nie jest potrzebna. Wcześniej, gdy Towarzystwo spadnie poniżej {{need.passingChatPct}}%, zagaduje między zadaniami sąsiada, który stoi bezczynnie albo sam chce pogadać: to jedna krótka wymiana, najwyżej parę kroków od pracy.',
        },
        {
          p: 'Żołnierz z żywnością w ekwipunku, także w Prowiancie, zjada ją na miejscu, zanim pójdzie gdziekolwiek na posiłek. Wyjątkiem jest [[good:candy|Ciastko]] w pobliżu: [[article:draughts|Napoje i amulety]].',
        },
      ],
      see: [
        'article:food',
        'article:health',
        'article:draughts',
        'article:religion',
        'article:walking',
        'article:stances',
      ],
    },
    {
      id: 'food',
      name: 'Jedzenie',
      lead: 'Żywność to Chleb, Mięso i Ryby. Posiłek zjedzony w domu daje {{home.factor}} razy więcej Energii.',
      blocks: [
        {
          h: 'Co daje posiłek',
        },
        {
          table: {
            head: ['Posiłek', 'Energia poza domem', 'Energia w domu', 'Towarzystwo'],
            rows: [
              ['[[good:bread|Żywność]]', '+{{meal.plainPct}}%', '+{{meal.plainHomePct}}%', '-'],
              [
                '[[good:candy|Ciastko]]',
                '+{{meal.candyPct}}%',
                '+{{meal.candyHomePct}}%',
                '+{{meal.candyCompanyPct}}%',
              ],
              ['Dojrzały krzew', '+{{meal.plainPct}}%', '-', '-'],
            ],
            num: [1, 2, 3],
            foot: 'Posiłek trwa {{meal.seconds}} s i zjada 1 sztukę. Żołnierz nie je w domu, a Ciastko daje mu tyle co Żywność: +{{meal.plainPct}}%.',
          },
        },
        {
          p: 'Osadnik z [[good:spice|Przyprawami]] w ekwipunku zużywa przy każdym posiłku, w domu i poza nim, także przy krzewie, jedną szczyptę i dostaje dodatkowo +{{spice.energyPct}}% Energii i +{{spice.staminaPct}}% Wytrzymałości. Szczyptę zachowuje na następny posiłek, gdy w pasku Energii nie ma już miejsca na całą premię: pasek mieści najwyżej {{need.overfillPct}}%.',
        },
        {
          p: 'Osadnik je też z zapasu warsztatu. Gdy w jednym miejscu, w magazynie, w domu czy w warsztacie, leżą i Ciastka, i Żywność, bierze najpierw Ciastko: Żywność ma więcej zastosowań. O tym, dokąd idzie jeść, decyduje odległość.',
        },
        {
          h: 'Gdzie je osadnik',
        },
        {
          steps: [
            'Własna spiżarnia, gdy drzwi domu są najwyżej {{reach.walk}} hexów dalej.',
            'Najbliższy magazyn, warsztat lub stos na ziemi w zasięgu {{reach.goods}} hexów, albo dojrzały krzew bliżej niż {{reach.bushAtHand}} hexów.',
            'Najbliższy dojrzały krzew w zasięgu {{reach.goods}} hexów.',
            'Najbliższe jedzenie, dokądkolwiek osadnik może dojść, także własny dom, jeśli jest dalej.',
          ],
        },
        {
          p: 'Spiżarnie innych rodzin i zapasy innych graczy są zamknięte, krzew jest niczyj. [[article:roads|Drogowskazy]] rozszerzają te zasięgi. Zapasu poniżej [[article:hauling|minimum magazynu]] nikt nie zje ani nie zaniesie do domu.',
        },
        {
          p: 'Żołnierz może też nosić żywność w ekwipunku i zjeść ją na miejscu: [[article:draughts|Napoje i amulety]].',
        },
        {
          h: 'Dostawa do spiżarni',
        },
        {
          steps: [
            '[[job:woman|Kobieta]] z gotowym domem bierze najpierw [[good:meat|Mięso]] z najbliższej [[building:work_animal_farm|Fermy bydła]], a dopiero potem najbliższe jedzenie poza domami.',
            'Niesie {{haul.carry}} sztukę do domu.',
            'Z [[good:crockery|Naczyniami]] w domu każda dostawa daje {{haul.crockeryDelivery}} sztuki w spiżarni.',
          ],
        },
        {
          p: 'Kobieta donosi jedzenie, dopóki spiżarnia nie jest pełna. Limity: [[article:family|Rodzina i dom]].',
        },
      ],
      see: ['article:needs', 'article:family', 'article:gathering', 'good:bread', 'good:candy'],
    },
    {
      id: 'health',
      name: 'Zdrowie i leczenie',
      lead: 'Człowiek ma {{health.human}} zdrowia, a pełne zdrowie wraca samo w {{health.regenMinutes}} minut.',
      blocks: [
        {
          h: 'Co zmienia zdrowie',
        },
        {
          table: {
            head: ['Źródło', 'Zmiana', 'Warunek', 'Czas na {{health.human}} zdrowia'],
            rows: [
              [
                'Regeneracja',
                '+{{health.regenPerSecond}}/s',
                'Energia powyżej 0%, także w walce',
                '{{health.regenTime}}',
              ],
              [
                '[[article:religion|Błogosławieństwo Kapłana]]',
                '+{{blessing.health}}/s',
                'Kapłan klęczy w pobliżu',
                '{{blessing.healTime}}',
              ],
              ['Głód', '-{{health.starvePerSecond}}/s', 'Energia 0%', '{{health.starveTime}}'],
            ],
            num: [1, 3],
            foot: 'Regeneracja kończy się na {{health.human}}, a błogosławieństwo leczy ponad normę, do {{blessing.ceiling}}.',
          },
        },
        {
          p: 'Przy {{health.nearDeath}} zdrowia gra pokazuje powiadomienie, że osadnik umiera, chyba że właśnie leczy go mikstura.',
        },
        {
          h: 'Mikstury Lecznicze',
        },
        {
          list: [
            '[[good:potion_heal_big|Mikstura Lecznicza]] ma {{draught.healUses}} łyki; tylko ją warzy druid. [[good:potion_heal_small|Mała Mikstura Lecznicza]] ma {{draught.healSmallUses}} łyki, działa tak samo i nie jest już wytwarzana: można ją znaleźć na mapie albo zdobyć w handlu lub jako daninę.',
            'Gdy rana zostawi osadnika poniżej {{draught.healBelow}} zdrowia, pije łyk, który oddaje {{draught.healSip}} zdrowia w ciągu {{draught.healSeconds}} s. Następny pije dopiero wtedy, gdy poprzedni przestanie działać, a on nadal jest poniżej.',
            'Zabójczy cios zabija mimo mikstury, a niedopita butelka zostaje przy poległym. Mikstura daje więc najwięcej w zbroi dobrej na broń wroga, a najmniej pod mocnymi ciosami i przeciw kilku wrogom naraz.',
            'Osadnik pije też, gdy głód zbije zdrowie poniżej {{draught.healBelow}}.',
          ],
        },
        {
          h: 'Balsam Leczniczy',
        },
        {
          list: [
            '[[good:balm_heal|Balsam Leczniczy]] nosi się w torbie; liczba użyć: {{balm.uses}}. Jedno użycie działa {{balm.seconds}} s i oddaje {{balm.perSecond}} zdrowia na sekundę, ponad zwykłą regenerację.',
            'Osadnik zaczyna użycie, gdy rana zostawi go poniżej {{balm.below}} zdrowia, a następne, gdy pierwsze się skończy i nadal jest poniżej. Zdrowie, które balsam dałby ponad pełne, przepada. Przed zabójczym ciosem balsam nie ratuje.',
            'Balsam i mikstura działają niezależnie od siebie i mogą leczyć naraz. Gdy coś z nich działa, pod stopami osadnika leży słabe, ciepłe światło, pasek zdrowia świeci na turkusowo, a po najechaniu pokazuje, ile razem oddają.',
            'Wytwarzają go tylko Egipcjanie: ich [[job:druid|Druid]] uciera jeden w [[building:work_druid_01|Chatce alchemika 2]] lub [[building:work_druid_02|3]] z {{balm.water}} [[good:water|Wody]] i {{balm.herb}} [[good:herb|Ziół]]. Każda nacja może magazynować i nosić Balsam, który zdobyła. Przełącznik Balsam Leczniczy u Asystenta wysyła po niego wybrane grupy.',
          ],
        },
      ],
      see: [
        'article:draughts',
        'article:needs',
        'article:religion',
        'good:potion_heal_big',
        'good:balm_heal',
      ],
    },
    {
      id: 'states',
      name: 'Stany osadnika',
      lead: 'Ikony obok ekwipunku w panelu osadnika pokazują, co na niego teraz działa. Najedź na ikonę, a zobaczysz, kiedy to minie.',
      blocks: [
        { h: 'Szkodliwe' },
        {
          table: {
            head: ['Stan', 'Co robi', 'Skąd się bierze'],
            rows: [
              [
                '[[state:frozen|Zamrożony]]',
                'Nie rusza się, nie walczy i nie pracuje.',
                'Kolejne mroźne ciosy: [[good:amulet_frost|Amulet Mrozu]] albo wróg z mapy',
              ],
              [
                '[[state:shocked|Porażony]]',
                'Nie rusza się i nie walczy.',
                'Piorun z [[good:amulet_thunder|Amuletu Gromu]], na {{thunder.holdSeconds}} s',
              ],
              [
                '[[state:stunned|Ogłuszony]]',
                'Nie rusza się i nie walczy.',
                '[[good:throwing_axe|Toporek]] na {{throwingAxe.stun}} s, cios krytyczny z [[good:amulet_crithit|Amuletem Precyzji]] na {{amulet.stunSeconds}} s',
              ],
              [
                '[[state:poisoned|Zatruty]]',
                'W ciągu {{poison.seconds}} s traci jeszcze {{poison.pct}}% obrażeń ciosu, a mikstury i balsam leczą go o {{poison.healingLostPct}}% słabiej.',
                '[[good:poison|Trucizna]] Egipcjan',
              ],
              [
                '[[state:ablaze|Lekko lub mocno płonie]]',
                'Lekki ogień zabiera mu {{fire.small}} zdrowia w {{fire.smallSeconds}} s, duży {{fire.big}} w {{fire.bigSeconds}} s, a bez zbroi, w tunice i w skórze {{fire.unmailedSmall}} albo {{fire.unmailedBig}}. Im więcej zdrowia zabrał cios, tym częściej wybucha duży.',
                '[[good:amulet_fire|Amulet Ognia]]',
              ],
              [
                '[[state:burning|W ogniu]]',
                'Co sekundę traci do {{groundFire.perSecond}} zdrowia, dopóki nie wyjdzie z ognia.',
                'Kamień [[building:catapult_byzantine|Bizantyjskiej Katapulty]]: ziemia pali się {{groundFire.seconds}} s',
              ],
              [
                '[[state:starving|Wygłodzony]]',
                'Co sekundę traci {{health.starvePerSecond}} zdrowia, dopóki czegoś nie zje.',
                'Energia 0%: [[article:health|Zdrowie i leczenie]]',
              ],
              [
                '[[state:spent|Wyczerpany]]',
                'Ataki o {{fatigue.spentAttackPct}}% wolniejsze, celność niższa o {{fatigue.spentAimPct}} pkt proc., krok wolniejszy.',
                'Wytrzymałość 0%: [[article:needs|Potrzeby]]',
              ],
              [
                '[[state:weakened|Osłabiony]]',
                'Ataki o {{brew.spentAttackPct}}%, a marsz o {{brew.spentWalkPct}}% wolniejszy.',
                '[[good:potion_berserker|Wywar Berserkera]]: {{brew.spentSeconds}} s po szale',
              ],
              [
                '[[state:tired|Zmęczony]]',
                'Ataki o {{fatigue.tiredAttackPct}}% wolniejsze, celność niższa o {{fatigue.tiredAimPct}} pkt proc., krok wolniejszy.',
                'Wytrzymałość najwyżej {{need.drivePct}}%: [[article:needs|Potrzeby]]',
              ],
              [
                '[[state:chilled|Wychłodzony]]',
                'Chodzi, walczy i pracuje wolniej.',
                'Mroźne ciosy, jak przy zamrożeniu',
              ],
              [
                '[[state:sandBlown|W burzy piaskowej]]',
                'Chodzi do {{storm.walk}}% i atakuje do {{storm.attack}}% wolniej, strzały lecą obok celu.',
                '[[article:pyramid|Piramida Seta]]',
              ],
              [
                '[[state:faithless|Brak Religii]]',
                'Nie wytwarza broni ani zbroi.',
                'Religia 0%: [[article:religion|Religia i świątynia]]',
              ],
            ],
          },
        },
        { h: 'Pomocne' },
        {
          table: {
            head: ['Stan', 'Co robi', 'Skąd się bierze'],
            rows: [
              [
                '[[state:hidden|Ukryty]]',
                'Wrogowie go nie widzą i nie atakują.',
                '[[good:desert_cloak|Płaszcz Pustyni]], po {{cloak.seconds}} s bez ruchu',
              ],
              [
                '[[state:ambush|Cios z ukrycia]]',
                'Jego następny cios wręcz albo rzut zadaje ×{{cloak.ambushFactor}} obrażeń. Z bronią białą do tego czasu chodzi o {{cloak.rushPct}}% szybciej.',
                '[[good:desert_cloak|Płaszcz Pustyni]], do {{cloak.ambushSeconds}} s po wyjściu z ukrycia',
              ],
              [
                '[[state:blessed|Pobłogosławiony]]',
                'Co sekundę zyskuje {{blessing.health}}-{{blessing.healthFull}} zdrowia, najwyżej do {{blessing.ceiling}}.',
                'Kapłan klęczy w pobliżu: [[article:religion|Religia i świątynia]]',
              ],
              [
                '[[state:cared|Pod Boską Opieką]]',
                'Raz przeżyje śmiertelny cios.',
                '[[article:rites|Błogosławieństwa Bizantyjczyków]]',
              ],
              [
                '[[state:raging|W szale]]',
                'Ataki o {{brew.attackPct}}%, a marsz o {{brew.walkPct}}% szybszy. Ciosy ranią go o {{brew.takenPct}}% słabiej.',
                '[[good:potion_berserker|Wywar Berserkera]] na {{brew.rageSeconds}} s',
              ],
              [
                '[[state:agile|Rozmyty]]',
                '{{agility.dodgePct}}% strzał i bełtów wbija się w ziemię obok niego.',
                '[[good:potion_agility|Mikstura Rozmycia]] na {{agility.seconds}} s',
              ],
              [
                '[[state:hastened|Przyspieszony]]',
                'Chodzi do {{agility.walkPct}}% szybciej.',
                '[[good:potion_agility|Mikstura Rozmycia]], pierwsze {{agility.hasteSeconds}} s',
              ],
              [
                '[[state:potionMending|Leczony miksturą]]',
                'Co sekundę odzyskuje {{draught.healPerSecond}} zdrowia ponad zwykłą regenerację.',
                '[[good:potion_heal_big|Mikstura Lecznicza]] na {{draught.healSeconds}} s',
              ],
              [
                '[[state:mending|Leczony balsamem]]',
                'Co sekundę zyskuje {{balm.perSecond}} zdrowia ponad zwykłą regenerację.',
                '[[good:balm_heal|Balsam Leczniczy]] na {{balm.seconds}} s',
              ],
              [
                '[[state:relief|Pokrzepiony]]',
                'Energia i Wytrzymałość spadają o {{draught.meadReliefPct}}% wolniej.',
                '[[good:mead|Miód Pitny]]',
              ],
              [
                '[[state:merry|Rozweselony]]',
                'Towarzystwo nie spada.',
                '[[good:beer|Piwo]] na {{draught.beerHold}}',
              ],
              [
                '[[state:practised|Kurs mistrzowski]]',
                'Uczy się obecnego zawodu ×{{practice.factor}}.',
                '[[building:school|Szkoła]] Bizantyjczyków, na stałe',
              ],
            ],
          },
        },
        { h: 'Ustawione przez mapę' },
        {
          table: {
            head: ['Stan', 'Co robi'],
            rows: [
              ['[[state:frostBlows|Mroźne ciosy]]', 'Jego ciosy i strzały wychładzają, a kolejne zamrażają.'],
              ['[[state:needsNothing|Bez potrzeb]]', 'Jego paski potrzeb stoją w miejscu.'],
              ['[[state:unharmable|Odporny na obrażenia]]', 'Nie traci zdrowia.'],
              ['[[state:slow|Spowolniony]]', 'Chodzi wolniej.'],
              ['[[state:fast|Przyspieszony]]', 'Chodzi szybciej.'],
              ['[[state:noExperience|Bez doświadczenia]]', 'Nie zdobywa go w pracy ani w walce.'],
              ['[[state:shoesLast|Niezniszczalne buty]]', 'Jego buty się nie zużywają.'],
              ['[[state:ageless|Nie dorasta]]', 'Pozostaje dzieckiem.'],
            ],
          },
        },
      ],
      see: ['article:needs', 'article:health', 'article:draughts', 'article:aim'],
    },
    {
      id: 'family',
      name: 'Rodzina i dom',
      lead: 'Do narodzin dziecka potrzebne jest jedzenie w spiżarni. Im więcej masz ludzi, tym więcej go trzeba.',
      blocks: [
        {
          table: {
            head: ['Twoi ludzie', 'Jedzenie na dziecko', 'Z Naczyniami w domu'],
            rows: [
              ['do {{childFood.tier1.to}}', '{{childFood.tier1.food}}', '{{childFood.tier1.withCrockery}}'],
              [
                '{{childFood.tier2.from}}-{{childFood.tier2.to}}',
                '{{childFood.tier2.food}}',
                '{{childFood.tier2.withCrockery}}',
              ],
              [
                '{{childFood.tier3.from}}-{{childFood.tier3.to}}',
                '{{childFood.tier3.food}}',
                '{{childFood.tier3.withCrockery}}',
              ],
              [
                '{{childFood.tier4.from}}-{{childFood.tier4.to}}',
                '{{childFood.tier4.food}}',
                '{{childFood.tier4.withCrockery}}',
              ],
              ['od {{childFood.tier5.from}}', '{{childFood.tier5.food}}', '{{childFood.tier5.withCrockery}}'],
            ],
            num: [1, 2],
            foot: 'Liczą się wszyscy, także dzieci i żołnierze. Z [[good:crockery|Naczyniami]] w domu każde dziecko zużywa też jedno ich użycie.',
          },
        },
        {
          p: 'Potem rodzice spędzają razem w domu {{family.coupleTime}}. Ojciec wtedy nie pracuje. Po narodzinach każde z nich dostaje +{{family.coupleCompanyPct}}% [[article:needs|Towarzystwa]], a samo wejście do domu nic do niego nie dodaje. W jednym domu może się starać o dziecko kilka par naraz.',
        },
        {
          h: 'Przydział domu',
        },
        {
          list: [
            'Dom dostaje się tylko rozkazem "Przydziel dom". Nikt nie wprowadza się sam, a ślub przenosi tylko współmałżonka.',
            'Dom mieści tyle rodzin, ile podaje kolumna Rodziny w tabeli poziomów, a z [[good:furniture|Meblami]] więcej. Do pełnego domu rozkaz nie działa.',
            'Ponowny przydział przenosi całą rodzinę: osadnika, małżonka i rosnące dziecko.',
          ],
        },
        {
          h: 'Ślub',
        },
        {
          list: [
            'Ślub wymaga rozkazu "Zawrzyj małżeństwo".',
            'Rozkaz łączy osadnika z najbliższą dorosłą osobą przeciwnej płci, z tego samego plemienia i od tego samego gracza. Kobieta bierze mężczyznę z zawodem przed Cywilem.',
            'Kandydat musi być w zasięgu [[article:roads|drogowskazów]] osadnika. Bez kandydata rozkaz przepada, a gra pokazuje "Brak pary".',
            'Ślubu nie biorą żołnierze, bohaterowie, Zwiadowcy ani osadnik wysłany do [[building:barracks|Koszar]] lub [[building:school|Szkoły]].',
            'Para mieszka w domu żony, a gdy żona go nie ma, w domu męża.',
          ],
        },
        {
          h: 'Dorastanie',
        },
        {
          table: {
            head: ['Etap', 'Wiek', 'Od narodzin'],
            rows: [
              ['Niemowlę', 'do {{age.childYears}} roku', '0-{{age.childTime}}'],
              [
                'Dziecko',
                '{{age.childYears}}-{{age.adultYears}} roku',
                '{{age.childTime}}-{{age.adultTime}}',
              ],
              ['Dorosły', 'od {{age.adultYears}} roku', 'od {{age.adultTime}}'],
            ],
            foot: 'Rok życia trwa {{age.yearSeconds}} s, a panel osadnika pokazuje wiek w pełnych latach. Dziecko chodzi wokół domu. Po dorośnięciu chłopiec zostaje [[job:civilian|Cywilem]], a dziewczynka [[job:woman|Kobietą]]. Nikt nie umiera ze starości.',
          },
        },
        {
          h: 'Poziomy domu',
        },
        {
          figure: {
            id: 'home-levels',
            caption: 'Poziomy domu',
          },
        },
        {
          data: 'homes',
        },
        {
          p: 'Spiżarnia to osobny limit na Żywność i na Ciastko: Dom 1 mieści {{home.larder}} + {{home.candyLarder}} sztuk. Osadnik może mieszkać w domu innego plemienia tego samego gracza.',
        },
        {
          h: 'Wyposażenie domu',
        },
        {
          table: {
            head: ['Towar', 'Od', 'Daje', '1 sztuka starcza na', 'Kobieta donosi poniżej'],
            rows: [
              [
                '[[good:crockery|Naczynia]]',
                'Dom 1',
                'Dostawa jedzenia daje {{haul.crockeryDelivery}} sztuki, a dziecko zużywa o {{childFood.crockerySaving}} jedzenie mniej',
                '{{home.crockeryUses}} dostaw lub dzieci',
                '{{home.crockeryFetchBelow}}',
              ],
              [
                '[[good:furniture|Meble]]',
                'Dom 1',
                'Miejsce dla kolejnych rodzin',
                '{{home.furnitureChildren}} dzieci, {{home.furnitureSleeps}} snów albo {{home.furnitureMeals}} posiłków',
                'gdy brakuje sztuki zapasu',
              ],
              [
                '[[good:holy_oil|Oliwa]]',
                'Dom 3',
                '[[article:religion|Święty ogień]]: Religia pełna po wejściu do domu',
                '{{oil.burnTime}}',
                '{{home.oilFetchBelow}}',
              ],
            ],
            num: [4],
            foot: 'Dom trzyma do {{home.wareUnits}} sztuk Naczyń i tyle samo Oliwy. Mebli trzyma na zapas tyle sztuk, ile dodatkowych rodzin mieści. Oliwa pali się bez przerwy, także gdy nikt nie wchodzi do domu.',
          },
        },
        {
          list: [
            'Jedna sztuka Mebli to miejsce dla jednej dodatkowej rodziny, najwyżej tylu, ile podaje kolumna Z Meblami w tabeli poziomów. Dodatkowe są te rodziny, które wprowadziły się ostatnie. Miejsca są, dopóki gracz Mebli nie zabronił.',
            'Każda dodatkowa rodzina zużywa własną sztukę: poczęciem dziecka, snem w domu i posiłkiem ze spiżarni. Pozostałe rodziny Mebli nie zużywają. Gdy sztuka się zużyje, rodzina bierze następną z zapasu domu.',
          ],
        },
        {
          p: 'W panelu domu gracz wyłącza dla całej osady używanie Naczyń i Mebli oraz dostawy Oliwy. Oliwa już złożona pali się dalej.',
        },
        {
          h: 'Kto traci dom',
        },
        {
          table: {
            head: ['Kto', 'Co się dzieje'],
            rows: [
              ['Wdowiec', 'Traci dom, gdy dziecko dorosło lub zmarło.'],
              ['Wdowa', 'Zostaje w domu.'],
              ['Dorosłe dziecko', 'Traci dom w chwili dorosłości.'],
              [
                'Rodzina ponad podstawową liczbę',
                'Wyprowadza się, gdy jej Meble się zużyją, a dom nie ma zapasu, albo gdy gracz Mebli zabroni. Gra pokazuje wtedy "Wyprowadzka". Przy włączonym "Zakładaj rodziny" [[article:assistant|Asystent]] przenosi ją do domu z wolnym miejscem.',
              ],
              [
                'Kupiec, Zwiadowca, żołnierz',
                'Dom zostaje przy rodzinie, ale on sam w nim nie je ani nie śpi.',
              ],
            ],
          },
        },
      ],
      see: [
        'article:food',
        'article:religion',
        'article:assistant',
        'building:home_level_00',
        'good:crockery',
        'good:furniture',
      ],
    },
    {
      id: 'assistant',
      name: 'Asystent',
      lead: 'Licznikami zamawiasz, ile dzieci ma się jeszcze urodzić i ilu rekrutów wyszkolić. Licznik spada, gdy zamówienie się spełni. Przełącznikami rozdajesz wyposażenie z magazynu.',
      blocks: [
        {
          h: 'Liczniki',
        },
        {
          table: {
            head: ['Licznik', 'Daje', 'Kto', 'Maleje', 'Można ustawić ∞'],
            rows: [
              ['Córki', 'dziewczynkę', 'mężatka z domem', 'przy narodzinach', 'nie'],
              ['Synowie', 'chłopca', 'mężatka z domem', 'przy narodzinach', 'tak'],
              ['Żołnierze bez broni', 'rekruta', '[[job:civilian|Cywil]]', 'po szkoleniu', 'tak'],
              [
                'Miecznicy, Włócznicy, Łucznicy',
                'uzbrojenie, potem rekruta',
                'żołnierz bez broni, potem Cywil',
                'gdy weźmie broń',
                'tak',
              ],
            ],
            foot: 'Licznik ustawia się od 0 do {{assistant.counterMax}}. Rozkaz wydany jednej osobie ma pierwszeństwo przed Asystentem. Kolejność broni i zbroi: [[article:equip|Wyposażanie żołnierzy]].',
          },
        },
        {
          h: 'Przełączniki',
        },
        {
          table: {
            head: ['Przełącznik', 'Na starcie', 'Kto dostaje'],
            rows: [
              ['[[good:shoes|Buty]]', 'wyłączony', 'dorosły mężczyzna'],
              [
                'Żelazne Narzędzia, Drewniane Narzędzia',
                'wyłączone',
                'każdy pracujący oprócz żołnierza, [[job:scout|Zwiadowcy]] i Cywila',
              ],
              [
                'Żelazne Narzędzia: Wymieniaj drewniane',
                'włączony',
                'pracujący z Drewnianym Narzędziem, gdy Żelazne Narzędzia są włączone',
              ],
              [
                '[[good:javelin|Oszczep]]',
                'wyłączony',
                'Żołnierze z mieczem lub włócznią, Łucznicy i Kusznicy po włączeniu ich broni',
              ],
              [
                '[[good:throwing_axe|Toporek]]',
                'wyłączony',
                'Żołnierze z mieczem lub włócznią, Łucznicy i Kusznicy po włączeniu ich broni',
              ],
              ['[[good:food_simple|Żywność]]', 'wyłączony', 'Żołnierze'],
              ['[[good:mead|Miód Pitny]]', 'wyłączony', 'Cywile, Pracownicy, Żołnierze'],
              ['[[good:spice|Przyprawy]]', 'wyłączony', 'Cywile, Pracownicy, Żołnierze'],
              ['Mikstury Lecznicze', 'wyłączony', 'Cywile, Pracownicy, Żołnierze'],
              ['[[good:balm_heal|Balsam Leczniczy]]', 'wyłączony', 'Cywile, Pracownicy, Żołnierze'],
              [
                '[[good:parchment|Pergamin]]',
                'wyłączony',
                'Cywile, Pracownicy (bez Zwiadowców), Żołnierze; Pracownikom i Żołnierzom można ustawić limit doświadczenia',
              ],
              ['[[good:potion_berserker|Wywar Berserkera]]', 'wyłączony', 'Żołnierze walczący wręcz'],
              ['[[good:potion_agility|Mikstura Rozmycia]]', 'wyłączony', 'Żołnierze walczący wręcz'],
              ['[[good:greek_fire|Ogień Grecki]]', 'wyłączony', 'Łucznicy i Kusznicy'],
              ['[[good:poison|Trucizna]]', 'wyłączony', 'Żołnierze'],
              ['[[good:desert_cloak|Płaszcz Pustyni]]', 'wyłączony', 'Żołnierze'],
              ['[[good:beer|Piwo]]', 'wyłączony', 'Cywile, Pracownicy (Żołnierze nigdy)'],
              [
                'Amulet: Wędrowca, Siły, Obrony, Precyzji, Wiatru',
                'wyłączone',
                'Cywile, Pracownicy, Żołnierze',
              ],
              [
                'Absolwenci szkół automatycznie przydzielani do warsztatów',
                'wyłączony',
                'absolwent [[building:school|Szkoły]]',
              ],
              [
                'Kurs mistrzowski w szkole (Bizantyjczycy)',
                'wyłączony',
                'pracownik z małym doświadczeniem: [[article:trades|Zawody i szkoła]]',
              ],
              ['Zbieracze automatycznie przenoszą flagę', 'wyłączony', '[[job:collector|Zbieracz]] z flagą'],
              ['Zakładaj rodziny', 'wyłączony', 'bezdomna kobieta, kobieta z domem, wyprowadzona rodzina'],
            ],
            foot: 'Przy Miodzie Pitnym, miksturach, Balsamie Leczniczym, Pergaminie i amuletach przyciski "Cywile" (bez zawodu), "Pracownicy" i "Żołnierze" wybierają odbiorców; gdy wszystkie są wyłączone, wyłączony jest cały przełącznik. Wyłączenie nie odbiera tego, co już wydano. Gdy towar wyłączonego przełącznika leży w magazynie i komuś go brakuje, przypomni o nim powiadomienie, a o fladze wtedy, gdy Zbieraczowi skończy się przy niej surowiec. Wiersz towaru, którego twój naród nie wytwarza, jak Wywar Berserkera poza Wikingami, widać tylko wtedy, gdy masz go w magazynie. Przycisk "Zapamiętaj" u góry okna zachowuje te ustawienia na następne gry: z liczników tylko ∞, a towar, którego w oknie nie widać, zostaje tak, jak był zapamiętany.',
          },
        },
        {
          h: 'Narodziny',
        },
        {
          list: [
            'Najpierw rodzą się córki, potem synowie. Dlatego licznik córek nie ma ∞, inaczej synowie nigdy by się nie urodzili.',
            'Przy liczniku 3 na dziecko czekają naraz najwyżej 3 pary.',
          ],
        },
        {
          h: 'Rodziny',
        },
        {
          list: [
            'Przy włączonym "Zakładaj rodziny" bezdomna dorosła [[job:woman|Kobieta]] wprowadza się do najbliższego domu z wolnym miejscem, do którego dojdzie.',
            'Kobieta z domem dostaje rozkaz "Zawrzyj małżeństwo", gdy jest wolny mężczyzna. Bezdomnej Kobiety Asystent nie wydaje za mąż.',
            'Rodzina, która musiała się wyprowadzić z braku [[good:furniture|Mebli]], też wprowadza się na wolne miejsce, także umeblowane: [[article:family|Rodzina i dom]].',
          ],
        },
        {
          h: 'Pobór do Koszar',
        },
        {
          list: [
            'Do Koszar idzie tylko dorosły, nieżonaty Cywil bez pracy i bez zajęcia. Asystent nikogo nie zabiera z pracy.',
            'Licznik Miecznicy, Włócznicy lub Łucznicy najpierw uzbraja żołnierza bez broni, jeśli broń jest w jego zasięgu. Potem żołnierz zbiera się przy najbliższych Koszarach.',
            'Nowego rekruta taki licznik wysyła tylko wtedy, gdy magazyn w zasięgu Koszar ma dla niego broń tego rodzaju. Rekrut, dla którego broni zabrakło, przechodzi do innego licznika, którego broń może przynieść.',
          ],
        },
        {
          table: {
            head: ['Co zatrzymuje pobór', 'Co zrobić'],
            rows: [
              ['Brak gotowych [[building:barracks|Koszar]]', 'Dokończ Koszary.'],
              ['Brak wolnego Cywila', 'Poślij kogoś do Koszar ręcznie.'],
              [
                'Żołnierz bez broni czeka na broń tego rodzaju',
                'Dostarcz broń. Do tego czasu zajmuje miejsce nowego rekruta.',
              ],
              ['Brak broni tego rodzaju w magazynie w zasięgu Koszar', 'Zrób broń albo przenieś ją bliżej.'],
            ],
            foot: 'Rekrut w drodze do Koszar już liczy się do licznika.',
          },
        },
        {
          h: 'Rozdawanie',
        },
        {
          list: [
            'Asystent nie wyposaża kobiet, dzieci ani [[article:heroes|bohaterów]]. Załodze wieży rozdaje tylko [[good:mead|Miód Pitny]], [[good:spice|Przyprawy]] i [[good:greek_fire|Ogień Grecki]].',
            'Zapasu poniżej [[article:hauling|minimum magazynu]] Asystent nie rozdaje.',
            'Przy włączonej Żywności żołnierz nosi jedną sztukę, a przy włączonej pod nią "Drugiej sztuce" dwie. Kto ma mniej, bierze [[good:food_simple|żywność]] z magazynu, zanim pójdzie po Miód Pitny albo Przyprawy, a potem uzupełnia to, co zjadł. Żołnierz z Amuletem Wędrowca nie dostaje ani żywności, ani Miodu Pitnego, ani Przypraw, a z Odżywczą Miksturą nie dostaje żywności.',
            'Wypełnia puste miejsca, a Żelazne Narzędzia mają pierwszeństwo przed drewnianymi. Z przełącznikiem "Wymieniaj drewniane" posyła też pracującego z Drewnianym Narzędziem po Żelazne: [[article:tools|Narzędzia]]. Innych rzeczy na lepsze nie wymienia.',
            'Osadnik ma {{amulet.slots}} miejsca na napoje i amulety: [[article:draughts|Napoje i amulety]].',
            '[[good:potion_berserker|Wywar Berserkera]], [[good:potion_agility|Miksturę Rozmycia]], [[good:greek_fire|Ogień Grecki]], [[good:poison|Truciznę]], [[good:javelin|Oszczepy]], [[good:throwing_axe|Toporki]] i [[good:desert_cloak|Płaszcz Pustyni]] Asystent rozdaje tylko żołnierzom, w kolejności ich broni ustawionej pod przełącznikiem: gdy sztuk brakuje, pierwsi dostają ci z wcześniejszą bronią, a z przekreśloną bronią nie dostaje nikt.',
            'Broń, której twoja nacja nie wytwarza, na przykład zdobyczna [[good:crossbow|Kusza]], pojawia się w kolejkach broni dopiero, gdy ją masz, i staje na końcu.',
          ],
        },
        {
          h: 'Absolwenci',
        },
        {
          list: [
            'Absolwent idzie na wolne miejsce w swoim zawodzie, także do warsztatu w budowie. Gotowy warsztat ma pierwszeństwo przed placem budowy, warsztat bez nikogo z jego zawodu przed obsadzonym, potem ten, który robi wyrób, którego się uczył, a wśród równych najbliższy.',
            'Gdy wolnego miejsca nie ma, czeka przy Szkole. [[job:collector|Zbieracza]], [[job:hunter|Myśliwego]], [[job:fisher|Rybaka]] i żołnierzy Asystent nie przydziela.',
          ],
        },
        {
          p: 'Jak Zbieracze sami przenoszą flagę: [[article:work-flag|Flaga robocza]].',
        },
        {
          p: 'Okno "Poddani" pokazuje, ilu osadnikom brakuje domu, pracy, narzędzi, butów, pergaminu, pary, dzieci lub broni. Lista "Wybierz przedmiot" pokazuje osadników, którym brakuje wybranej, przydatnej im rzeczy ("Bez"), albo tych, którzy mają ją przy sobie ("Ma"), na przykład miód pitny, miksturę lub amulet.',
        },
      ],
      see: [
        'article:family',
        'article:equip',
        'article:draughts',
        'article:tools',
        'article:work-flag',
        'building:barracks',
      ],
    },
    {
      id: 'draughts',
      name: 'Napoje i amulety',
      lead: 'Mikstury osadnik pije w miejscu i nie przerywa tego, co robi. Na miód pitny zatrzymuje się w drodze, jak do jedzenia. Miód Pitny niczego nie odnawia: spowalnia spadek Energii i Wytrzymałości, więc osadnik nadal musi jeść i spać. Amulet się nie zużywa.',
      blocks: [
        {
          h: 'Napoje',
        },
        {
          table: {
            head: ['Napój', 'Łyki', 'Za łyk', 'Pije, gdy'],
            rows: [
              [
                '[[good:mead|Miód Pitny]]',
                '{{draught.meadUses}}',
                'Energia i Wytrzymałość spadają o {{draught.meadReliefPct}}% wolniej przez {{draught.meadReliefTime}}',
                'Energia lub Wytrzymałość spadnie do {{draught.meadDrinkPct}}%, a poprzedni łyk już nie działa',
              ],
              [
                '[[good:beer|Piwo]]',
                '{{draught.beerUses}}',
                'Towarzystwo nie spada przez {{draught.beerHold}}',
                'Towarzystwo spadnie do {{need.companyDrinkPct}}%',
              ],
              [
                '[[good:potion_food_small|Mała]] / [[good:potion_food_big|Duża Odżywcza Mikstura]]',
                '{{draught.foodPotionUses}} / {{draught.foodPotionBigUses}}',
                '+{{draught.foodPotionPct}}% Energii',
                'Energia spadnie do {{need.drivePct}}%',
              ],
              [
                '[[good:potion_stamina_small|Mała]] / [[good:potion_stamina_big|Duża Mikstura Wytrzymałości]]',
                '{{draught.staminaPotionUses}} / {{draught.staminaPotionBigUses}}',
                '+{{draught.staminaPotionPct}}% Wytrzymałości',
                'Wytrzymałość spadnie do {{need.drivePct}}%',
              ],
            ],
            num: [1],
            foot: 'Odżywczych Mikstur i mikstur wytrzymałości nikt już nie warzy: można je znaleźć na mapie albo zdobyć w handlu lub jako daninę. Mikstury Lecznicze: [[article:health|Zdrowie i leczenie]].',
          },
        },
        {
          p: '[[good:beer|Piwo]] warzą tylko Frankowie, w [[building:work_brewery|Browarze]] lub [[building:work_brewery_01|Browarze 2]], z 1 [[good:wheat|Pszenicy]] i 1 [[good:water|Wody]]. Nosi się je jak miód pitny. Łyk niczego nie uzupełnia: gdy czas minie, Towarzystwo znów spada i osadnik bierze następny łyk. Żołnierze piwa nie piją i po nie nie chodzą, bo ich Towarzystwo nie spada. Inne nacje widzą przełącznik Piwa u asystenta dopiero wtedy, gdy mają choć jeden kufel w zapasach.',
        },
        {
          p: 'Saraceni i Egipcjanie nie warzą Miodu Pitnego. Ich [[job:dryer|Suszarz]] robi w [[building:work_drying_house|Suszarni]] [[good:spice|Przyprawy]] z {{spice.honey}} [[good:honey|Miodu]] i {{spice.herb}} [[good:herb|Ziół]]. Nosi się je jak miód pitny. Sztuka ma {{spice.uses}} szczypt: każdy posiłek, w domu i poza nim, także przy krzewie, zużywa jedną, o ile pasek Energii ma na nią miejsce, i daje dodatkowo +{{spice.energyPct}}% Energii i +{{spice.staminaPct}}% Wytrzymałości. Każda nacja może nosić Przyprawy, które zdobyła.',
        },
        {
          h: 'Jedzenie żołnierza',
        },
        {
          list: [
            'Żołnierz może nosić żywność w ekwipunku. Bierze ją z magazynu tak jak Miód Pitny: wydaj rozkaz w jego panelu albo włącz Żywność w oknie [[article:assistant|Asystent]]. Gdy Energia spadnie do {{need.drivePct}}%, zatrzymuje się i zjada sztukę na miejscu: +{{draught.foodPct}}% Energii, tyle co [[article:food|posiłek poza domem]].',
            'Żywność, Miód Pitny i [[good:spice|Przyprawy]] w ekwipunku żołnierza to jego [[good:provisions|Prowiant]]: razem zajmują jedno miejsce, a nawet jedna z tych rzeczy jest już widoczna jako Prowiant. Mieści on {{draught.provisionsMeals}} sztuki żywności, jeden Miód Pitny i jedne Przyprawy. Żołnierz nosi najwyżej jeden Prowiant; co się w nim nie zmieści, zajmuje zwykłe miejsca.',
            'Każda rzecz w Prowiancie działa i zużywa się osobno, tak samo jak noszona luzem. To, co się skończyło, żołnierz dobiera nawet przy pełnym ekwipunku. Prowiant znika dopiero, gdy nic w nim nie zostało. Najedź na niego w panelu żołnierza, aby zobaczyć, ile czego zostało. Gdy przytrzymasz Alt, karta nie znika i możesz najechać na każdą rzecz.',
            'Głodny żołnierz oszczędza żywność z ekwipunku, gdy nie dalej niż {{draught.cakeWalk}} hexów od niego leży [[good:candy|Ciastko]]: idzie je zjeść, a żywność zostaje na wyprawę. Załoga wieży i żołnierz, który ma wroga w pobliżu, jedzą z ekwipunku.',
            'Żywność i Prowiant noszą tylko żołnierze. Gdy żołnierz odkłada Prowiant z kilku rzeczy albo ginie, każda z nich leży na ziemi osobno. Jedyną rzecz, którą odkłada, odnosi do magazynu. Gdy zmienia zawód, zostawia żywność na ziemi, a Miód Pitny i Przyprawy zatrzymuje, o ile ma na nie miejsce. Napoczęte pozostają napoczęte, a prawie puste przepadają.',
          ],
        },
        {
          h: 'Amulety',
        },
        {
          table: {
            head: ['Amulet', 'Działanie', 'Kiedy'],
            rows: [
              [
                '[[good:amulet_food|Odżywczy Amulet]]',
                '+{{amulet.needPct}}% Energii',
                'za każdym razem, gdy Energia spadnie do {{need.drivePct}}%',
              ],
              [
                '[[good:amulet_stamina|Amulet Wytrzymałości]]',
                '+{{amulet.needPct}}% Wytrzymałości',
                'za każdym razem, gdy Wytrzymałość spadnie do {{need.drivePct}}%',
              ],
              [
                '[[good:amulet_wanderer|Amulet Wędrowca]]',
                'Energia i Wytrzymałość nie spadają, także przy pracy, w drodze i boso',
                'cały czas',
              ],
              [
                '[[good:amulet_strength|Amulet Siły]]',
                'zadawane obrażenia ×{{amulet.strengthFactor}}',
                'każdy cios',
              ],
              [
                '[[good:amulet_crithit|Amulet Precyzji]]',
                '{{amulet.critChancePct}}% szans na obrażenia ×{{amulet.critFactor}}',
                'każdy cios',
              ],
              [
                '[[good:amulet_fire|Amulet Ognia]]',
                'dodatkowe obrażenia, a trafiony może się zapalić na {{fire.smallSeconds}} albo {{fire.bigSeconds}} s',
                'każdy cios',
              ],
              [
                '[[good:amulet_frost|Amulet Mrozu]]',
                'spowalnia trafionego, a kolejne ciosy go zamrażają',
                'każdy cios',
              ],
              [
                '[[good:amulet_thunder|Amulet Gromu]]',
                'dodatkowe obrażenia i szansa na piorun, który trzyma trafionego przez {{thunder.holdSeconds}} s',
                'każdy cios',
              ],
              [
                '[[good:amulet_defense|Amulet Obrony]]',
                'otrzymywane obrażenia ×{{amulet.defenseFactor}}',
                'każdy otrzymany cios',
              ],
              [
                '[[good:amulet_speed|Amulet Wiatru]]',
                'krok szybszy o {{step.amuletSaved}} s, kary kroku tylko w {{step.amuletPenaltyPct}}%',
                'każdy krok',
              ],
            ],
            foot: 'Amuletów Ognia, Mrozu i Gromu mennica nie wybija, a Odżywczego Amuletu i Amuletu Wytrzymałości już nie wybija: można je znaleźć na mapie albo zdobyć w handlu lub jako daninę.',
          },
        },
        {
          h: 'Płaszcz Pustyni',
        },
        {
          list: [
            '[[good:desert_cloak|Płaszcz Pustyni]] zajmuje miejsce w torbie jak amulet. Kto stoi w nim przez {{cloak.seconds}} s bez marszu, pracy i walki, znika: wrogowie go nie widzą i nie atakują, dzikie zwierzęta też nie.',
            'Widzi go ten, kto stanie na sąsiednim hexie, a razem z nim cała jego strona. Gdy odejdzie, płaszcz znów ukrywa.',
            'Uważny gracz i tak może go wypatrzyć: powietrze w miejscu, gdzie stoi, ledwo widocznie faluje. Żołnierze tego nie zauważają, a minimapa tego nie pokazuje.',
            'Krok, praca, zadany cios i każdy otrzymany cios zdradzają go od razu, a {{cloak.seconds}} s liczy się od nowa. Jedzenie i sen nie przeszkadzają.',
            'Swoi i sojusznicy widzą go zawsze, tylko bledszego.',
            'Pierwszy cios, strzał albo rzut z ukrycia zadaje ×{{cloak.ambushFactor}} obrażeń. Łuk trzeba napiąć jeszcze w ukryciu. Mieczem, włócznią, [[good:javelin|Oszczepem]] i [[good:throwing_axe|Toporkiem]] można uderzyć jeszcze do {{cloak.ambushSeconds}} s po wyjściu. Przez ten czas wojownik z bronią białą chodzi też o {{cloak.rushPct}}% szybciej. Następny taki cios będzie dopiero po ponownym ukryciu. Krytyk z [[good:amulet_crithit|Amuletu Precyzji]] już go nie zwiększa. Sam płaszcz nikogo nie ogłusza, ale amulet i toporek nadal mogą.',
            'Ukryty, który się broni albo atakuje, nie biegnie na wroga z daleka. Z mieczem lub włócznią czeka, aż ktoś podejdzie na {{cloak.springs}} hexów, a z łukiem, aż wejdzie w zasięg. Cios zadany komuś z jego ludzi w pobliżu podrywa go od razu.',
            'Szyje go tylko saraceński [[job:sewer|Krawiec]] z {{cloak.wool}} [[good:wool|Wełny]] w [[building:work_tailor_02|Zakładzie krawieckim 3]]. Wymaga tyle doświadczenia, co budowa tego zakładu: {{cloak.works}} prac w zawodzie.',
            'Można go też kupić na [[article:bazaar|Bazarze]]. Płaszcz, który zdobyła, może nosić każda nacja.',
            '[[article:assistant|Asystent]] wysyła po niego tylko żołnierzy, najpierw łuczników. Kolejność broni ustawisz pod przełącznikiem.',
          ],
        },
        {
          h: 'Trucizna',
        },
        {
          p: '[[good:poison|Trucizna]] to fiolka noszona w torbie, która starcza na {{poison.uses}} zatrutych ciosów. Każdy cios i każda strzała, które zraniły człowieka albo zwierzę, zostawia w nim truciznę: {{poison.pct}}% obrażeń tego ciosu trafiony traci jeszcze raz w ciągu {{poison.seconds}} s. Kolejne ciosy dokładają truciznę i rozkładają całą od nowa na {{poison.seconds}} s. To mniej niż daje [[good:amulet_strength|Amulet Siły]] i przychodzi z opóźnieniem, a trucizna, której zabity nie zdążył przyjąć, przepada. Dopóki trucizna działa, [[good:potion_heal_big|Mikstura Lecznicza]] i [[good:balm_heal|Balsam Leczniczy]] leczą trafionego o {{poison.healingLostPct}}% słabiej. Od trucizny można umrzeć. Strzała bierze truciznę przy wystrzale, więc pudło ją marnuje. Budynków, palisad i pojazdów trucizna się nie ima. Wytwarzają ją tylko Egipcjanie: ich [[job:druid|Druid]] warzy jedną w [[building:work_druid_01|Chatce alchemika (poziom 2)]] lub [[building:work_druid_02|3]] z {{poison.water}} [[good:water|Wody]], {{poison.mushroom}} [[good:mushroom|Grzybów]], {{poison.herb}} [[good:herb|Ziół]] i {{poison.crockery}} [[good:crockery|Naczyń]]. Każda nacja może magazynować i nosić Truciznę, którą zdobyła. Przełącznik Trucizna u Asystenta wysyła po nią żołnierzy w kolejności ich broni; nacja, która jej nie wytwarza, widzi go, gdy ma choć jedną w magazynach.',
        },
        {
          h: 'Kilka naraz',
        },
        {
          list: [
            'Drugi taki sam amulet nic nie daje.',
            'Różne amulety działają razem: Siła i Precyzja dają ×{{amulet.comboFactor}} przy udanym losowaniu.',
            'Cios krytyczny może ogłuszyć trafionego na {{amulet.stunSeconds}} s i przerywa wtedy to, co właśnie robił, także zamach. Szansa to {{amulet.stunBasePct}}% plus procent życia, który cios zabrał. Pojazdów to nie dotyczy.',
            'Z Odżywczym Amuletem osadnik nie chodzi jeść, a z Amuletem Wytrzymałości nie chodzi spać.',
            'Z Amuletem Wędrowca osadnik nie pije Miodu Pitnego, a Asystent nie posyła go po miód ani po Przyprawy.',
          ],
        },
        {
          h: 'Wywar Berserkera',
        },
        {
          p: '[[good:potion_berserker|Wywar Berserkera]] zajmuje miejsce w torbie jak mikstury i amulety. Łyki: {{brew.uses}}. Warzą go tylko Wikingowie, w [[building:work_druid_01|Chatce alchemika 2]].',
        },
        {
          list: [
            'Pije go tylko ten, kto walczy wręcz. Łucznik nie pije go nigdy. Bohater może go nosić.',
            'Łyk wypija sam, w miejscu, w chwili gdy jego cios zada obrażenia albo gdy sam je otrzyma.',
            'Łyk daje szał na {{brew.rageSeconds}} s: ciosy szybsze o {{brew.attackPct}}%, marsz szybszy o {{brew.walkPct}}%, obrażenia od każdego ciosu mniejsze o {{brew.takenPct}}%.',
            'Po szale jest osłabiony przez {{brew.spentSeconds}} s: ciosy wolniejsze o {{brew.spentAttackPct}}%, marsz wolniejszy o {{brew.spentWalkPct}}% niż zwykle. Osłabiony nie pije.',
            'Jeśli cios, zadany albo otrzymany, padnie w ostatnich {{brew.renewSeconds}} s szału i został łyk, wypija go: szał trwa o pełne {{brew.rageSeconds}} s dłużej, bez osłabienia pomiędzy.',
            'W szale postać świeci na czerwono, osłabiona jest przygaszona.',
          ],
        },
        {
          h: 'Mikstura Rozmycia',
        },
        {
          p: '[[good:potion_agility|Mikstura Rozmycia]] zajmuje miejsce w torbie jak mikstury i amulety. Łyki: {{agility.uses}}. Warzą ją druidzi każdej nacji w [[building:work_druid_01|Chatce alchemika 2]], a egipscy także w [[building:work_druid_02|3]], z tego samego co Miksturę Leczniczą.',
        },
        {
          list: [
            'Łyk wypija sam, w miejscu, każdy kto ją nosi, w chwili gdy strzała ma go zranić. Już tej strzały może uniknąć, nawet takiej, która by go zabiła. Łucznicy i kusznicy nie piją jej nigdy. Bohater może ją nosić.',
            'Przez {{agility.seconds}} s po łyku każda strzała, która miałaby go trafić, z dowolnej strony, ma {{agility.dodgePct}}% szansy wbić się w ziemię u jego stóp, zamiast go zranić. Tarcza krótkiego miecza działa osobno i próbuje pierwsza.',
            'Przez pierwsze {{agility.hasteSeconds}} s po łyku chodzi nawet o {{agility.walkPct}}% szybciej.',
            'Unika tylko strzał i bełtów. Ciosy w walce wręcz, rzucane oszczepy i toporki oraz kamienie katapult trafiają jak zwykle.',
            'Gdy działanie minie, następna strzała, która ma go zranić, zużywa kolejny łyk.',
          ],
        },
        {
          tribes: ['byzantine'],
          h: 'Ogień Grecki',
        },
        {
          tribes: ['byzantine'],
          p: '[[good:greek_fire|Ogień Grecki]] zajmuje miejsce w torbie jak mikstury i amulety. Robią go tylko Bizantyjczycy, w [[building:work_druid_01|Chatce alchemika 2]], z [[good:mushroom|grzyba]], [[good:crockery|naczyń]] i [[good:wood|drewna]]. Łucznik, który go niesie, strzela płonącymi strzałami, a każda strzała zużywa jeden z {{greekFire.uses}} strzałów, chyba że cel zginął, zanim wyleciała. Płonąca strzała zadaje ludziom o {{greekFire.bodyPct}}% więcej obrażeń, a budynkom i pojazdom o {{greekFire.structurePct}}% więcej. [[building:catapult_byzantine|Bizantyjska Katapulta]], którą Bizantyjczycy budują zamiast zwykłej, kosztuje dodatkowo {{catapultByzantine.greekFire}} szt. Ognia Greckiego, strzela płonącymi kamieniami i jeździ szybciej.',
        },
        {
          h: 'Kto nosi',
        },
        {
          table: {
            head: ['Kto', 'Co nosi'],
            rows: [
              ['Dorosły mężczyzna', '{{amulet.slots}} miejsca na napoje i amulety, w każdym zawodzie.'],
              ['Żołnierz', 'W tych miejscach także żywność i [[good:provisions|Prowiant]].'],
              ['Kobieta, dziecko', 'Nic.'],
            ],
            foot: 'Co nosi bohater: [[article:heroes|Bohaterowie]].',
          },
        },
      ],
      see: ['article:needs', 'article:health', 'article:heroes', 'article:damage', 'article:walking'],
    },
  ],
};

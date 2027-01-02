import type { ArticleGroup } from '../article.js';

export const SETTLERS: ArticleGroup = {
  group: 'Osadnicy',
  items: [
    {
      id: 'needs',
      name: 'Potrzeby',
      lead: 'Gdy pasek spadnie do {{need.drivePct}}%, osadnik rzuca pracę i idzie go uzupełnić.',
      blocks: [
        {
          p: 'Przy ustawieniu "Potrzeby: Wyłączone" w lobby paski stoją w miejscu i nikt nie głoduje.',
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
            foot: 'Te liczby zawierają już zwykły spadek z czasem.',
          },
        },
        {
          list: [
            'W [[good:shoes|Butach]] osadnik nie męczy się bardziej od niesienia ładunku.',
            'Boso traci co minutę więcej Energii: {{barefoot.roadPct}}% na drodze, {{barefoot.landPct}}% na zwykłym terenie i {{barefoot.roughPct}}% na piasku, w górach i na śniegu. Z ładunkiem jest to {{barefoot.roadLadenPct}}%, {{barefoot.landLadenPct}}% i {{barefoot.roughLadenPct}}%.',
            'Kobiety nie noszą butów, ale w marszu tracą tyle samo Energii, co stojąc: {{need.energyMinutePct}}% na minutę.',
          ],
        },
        {
          p: '[[tribe:1|Wikingowie]] tracą w walce mniej niż inni: {{nation.viking.combatPct}}% Energii i {{nation.viking.combatStaminaPct}}% Wytrzymałości na minutę. Strzał Myśliwego kosztuje ich tyle co innych.',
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
          list: [
            'Osadnik szuka rozmowy u kogoś blisko, kto stoi bezczynnie albo też chce pogadać. Im niższe ma Towarzystwo, tym dalej pójdzie i tym łatwiej oderwie kogoś od pracy.',
            'Gdy Towarzystwo spadnie poniżej {{need.passingChatPct}}%, między zadaniami zagaduje też takiego sąsiada na krótko, najwyżej parę kroków od pracy.',
          ],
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
          p: 'Kto ma w torbie [[good:spice|Przyprawy]], dodaje szczyptę do każdego posiłku, w domu, poza nim i przy krzewie, i dostaje jeszcze +{{spice.energyPct}}% Energii i +{{spice.staminaPct}}% Wytrzymałości. Gdy pasek Energii jest za pełny na całą tę premię, szczypta zostaje na następny posiłek. Pasek mieści najwyżej {{need.overfillPct}}%.',
        },
        {
          p: 'Osadnik idzie jeść tam, gdzie ma najbliżej, także do warsztatu, w którym leży jedzenie. Gdy w jednym miejscu są Ciastka i Żywność, bierze Ciastko.',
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
            '[[good:potion_heal_big|Mikstura Lecznicza]] ma {{draught.healUses}} łyki, a warzy ją druid. [[good:potion_heal_small|Mała Mikstura Lecznicza]] ma {{draught.healSmallUses}} łyki i działa tak samo, ale nikt jej już nie warzy: można ją znaleźć na mapie albo zdobyć w handlu lub jako daninę.',
            'Gdy rana zostawi osadnika poniżej {{draught.healBelow}} zdrowia, pije łyk, który oddaje {{draught.healSip}} zdrowia w ciągu {{draught.healSeconds}} s. Następny pije dopiero, gdy poprzedni przestanie działać, a zdrowia nadal ma za mało.',
            'Mikstura nie ratuje przed ciosem, który zabija od razu. Najwięcej daje więc w zbroi dobrej na broń wroga, a najmniej przy mocnych ciosach i przeciw kilku wrogom naraz. Niedopita butelka zostaje przy poległym.',
            'Osadnik pije też, gdy głód zbije zdrowie poniżej {{draught.healBelow}}.',
          ],
        },
        {
          h: 'Balsam Leczniczy',
        },
        {
          list: [
            '[[good:balm_heal|Balsam Leczniczy]] nosi się w torbie i ma {{balm.uses}} użycia. Jedno działa {{balm.seconds}} s i oddaje {{balm.perSecond}} zdrowia na sekundę, ponad zwykłą regenerację.',
            'Osadnik używa go, gdy rana zostawi mu mniej niż {{balm.below}} zdrowia. Drugi raz użyje dopiero, gdy pierwsze użycie się skończy, a zdrowia nadal ma za mało. Balsam nie leczy ponad pełne zdrowie i nie ratuje przed zabójczym ciosem.',
            'Balsam i mikstura mogą leczyć naraz. Pod stopami leczonego leży wtedy słabe, ciepłe światło, a jego pasek zdrowia świeci na turkusowo. Najedź na pasek, żeby zobaczyć, ile zdrowia razem oddają.',
            'Robi go tylko egipski [[job:druid|Druid]] z [[good:water|Wody]] i [[good:herb|Ziół]], w [[building:work_druid_01|Chatce alchemika 2]] lub [[building:work_druid_02|3]]. Zdobyty Balsam może nosić każda nacja.',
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
                'Lekki ogień zabiera mu {{fire.small}} zdrowia w {{fire.smallSeconds}} s, duży {{fire.big}} w {{fire.bigSeconds}} s. Więcej: [[article:draughts|Podpalenie]].',
                '[[good:amulet_fire|Amulet Ognia]], [[good:greek_fire|Ogień Grecki]], [[building:catapult_byzantine|Bizantyjska Katapulta]]',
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
          p: 'Potem rodzice spędzają razem w domu {{family.coupleTime}}. Ojciec wtedy nie pracuje. Po narodzinach każde z nich dostaje +{{family.coupleCompanyPct}}% [[article:needs|Towarzystwa]]. W jednym domu o dziecko może się starać kilka par naraz.',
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
            'Rozkaz łączy osadnika z najbliższą dorosłą osobą przeciwnej płci z tej samej nacji i od tego samego gracza. Kobieta bierze mężczyznę z zawodem przed Cywilem.',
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
          p: 'Spiżarnia ma osobne miejsce na Żywność i na Ciastka: Dom 1 mieści {{home.larder}} + {{home.candyLarder}} sztuk. Osadnik może mieszkać w domu innej nacji tego samego gracza.',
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
            'Każda sztuka Mebli daje miejsce jednej dodatkowej rodzinie. Ile takich rodzin się zmieści, podaje kolumna Z Meblami w tabeli poziomów. Za dodatkowe liczą się te, które wprowadziły się ostatnie.',
            'Dodatkowa rodzina zużywa swoje Meble, gdy poczyna dziecko, śpi w domu i je ze spiżarni. Gdy je zużyje, bierze następną sztukę z zapasu domu. Pozostałe rodziny Mebli nie zużywają.',
          ],
        },
        {
          p: 'W panelu domu możesz wyłączyć w całej osadzie używanie Naczyń i Mebli oraz dostawy Oliwy. Oliwa, która już jest w domu, pali się dalej.',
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
            head: ['Przełącznik', 'Kto dostaje'],
            rows: [
              ['[[good:shoes|Buty]]', 'dorosły mężczyzna'],
              [
                'Żelazne Narzędzia, Drewniane Narzędzia',

                'każdy, kto ma zawód, oprócz żołnierza, Kapłana i [[job:scout|Zwiadowcy]]',
              ],
              [
                'Żelazne Narzędzia: Wymieniaj drewniane',

                'pracujący z Drewnianym Narzędziem, gdy Żelazne Narzędzia są włączone',
              ],
              [
                '[[good:javelin|Oszczep]]',

                'Żołnierze z mieczem lub włócznią, Łucznicy i Kusznicy po włączeniu ich broni',
              ],
              [
                '[[good:throwing_axe|Toporek]]',

                'Żołnierze z mieczem lub włócznią, Łucznicy i Kusznicy po włączeniu ich broni',
              ],
              ['[[good:food_simple|Żywność]]', 'Żołnierze'],
              ['[[good:mead|Miód Pitny]]', 'Cywile, Pracownicy, Żołnierze'],
              ['[[good:spice|Przyprawy]]', 'Cywile, Pracownicy, Żołnierze'],
              ['Mikstury Lecznicze', 'Cywile, Pracownicy, Żołnierze'],
              ['[[good:balm_heal|Balsam Leczniczy]]', 'Cywile, Pracownicy, Żołnierze'],
              [
                '[[good:parchment|Pergamin]]',

                'Cywile, Pracownicy (bez Zwiadowców), Żołnierze; Pracownikom i Żołnierzom można ustawić limit doświadczenia',
              ],
              ['[[good:potion_berserker|Wywar Berserkera]]', 'Żołnierze walczący wręcz'],
              ['[[good:potion_agility|Mikstura Rozmycia]]', 'Żołnierze walczący wręcz'],
              ['[[good:greek_fire|Ogień Grecki]]', 'Łucznicy i Kusznicy'],
              ['[[good:poison|Trucizna]]', 'Żołnierze'],
              ['[[good:desert_cloak|Płaszcz Pustyni]]', 'Żołnierze'],
              ['[[good:beer|Piwo]]', 'Cywile, Pracownicy (Żołnierze nigdy)'],
              [
                'Amulet: Wędrowca, Siły, Obrony, Precyzji, Wiatru',

                'Cywile, Pracownicy, Żołnierze',
              ],
              [
                'Absolwenci szkół automatycznie przydzielani do warsztatów',

                'absolwent [[building:school|Szkoły]]',
              ],
              [
                'Kurs mistrzowski w szkole (Bizantyjczycy)',

                'pracownik z małym doświadczeniem: [[article:trades|Zawody i szkoła]]',
              ],
              ['Zbieracze automatycznie przenoszą flagę', '[[job:collector|Zbieracz]] z flagą'],
              ['Zakładaj rodziny', 'bezdomna kobieta, kobieta z domem, wyprowadzona rodzina'],
            ],
          },
        },
        {
          list: [
            'Na początku gry włączone jest tylko "Wymieniaj drewniane".',
            'Gdy w tabeli są Cywile, Pracownicy i Żołnierze, przyciskami o tych nazwach wybierasz, kto dostaje towar. Cywile to mężczyźni bez zawodu. Gdy wyłączysz wszystkie trzy, wyłączysz cały przełącznik.',
            'Po wyłączeniu przełącznika osadnicy zatrzymują to, co już dostali.',
            'Gdy przełącznik jest wyłączony, a towar leży w magazynie i komuś go brakuje, przypomni ci o tym powiadomienie. O fladze przypomni, gdy Zbieraczowi skończy się przy niej surowiec.',
            'Towaru, którego twoja nacja nie wytwarza, nie ma na liście, dopóki nie trafi do twojego magazynu.',
            'Przycisk "Zapamiętaj" u góry okna zachowuje te ustawienia na następne gry. Z liczników zostaje tylko ∞, a towar, którego nie widać w oknie, zostaje tak, jak był zapamiętany.',
          ],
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
            'Przy włączonej Żywności żołnierz nosi jedną sztukę, a gdy pod nią włączysz "Drugą sztukę", dwie. Po [[good:food_simple|żywność]] idzie, zanim pójdzie po Miód Pitny albo Przyprawy. Potem uzupełnia to, co zjadł.',
            'Kto nosi Amulet Wędrowca, nie dostaje żywności, Miodu Pitnego ani Przypraw, a kto nosi Odżywczą Miksturę, nie dostaje żywności. Kto ma już [[good:potion_heal_small|Małą Miksturę Leczniczą]], nie idzie po [[good:potion_heal_big|dużą]].',
            'Asystent uzupełnia tylko to, czego komuś brakuje, i nie wymienia rzeczy na lepsze. Wyjątkiem są narzędzia: z przełącznikiem "Wymieniaj drewniane" posyła pracującego z Drewnianym Narzędziem po Żelazne. [[article:tools|Narzędzia]] żelazne rozdaje też przed drewnianymi.',
            '[[good:potion_berserker|Wywar Berserkera]], [[good:potion_agility|Miksturę Rozmycia]], [[good:greek_fire|Ogień Grecki]], [[good:poison|Truciznę]], [[good:javelin|Oszczepy]], [[good:throwing_axe|Toporki]] i [[good:desert_cloak|Płaszcz Pustyni]] dostają tylko żołnierze. Pod przełącznikiem ustawiasz kolejność ich broni: gdy sztuk brakuje, pierwsi dostają ci z wcześniejszą bronią, a z przekreśloną nie dostaje nikt.',
            'Zdobyczna broń, której twoja nacja nie wytwarza, na przykład [[good:crossbow|Kusza]], pojawia się w kolejkach broni dopiero, gdy ją masz, i staje na końcu.',
          ],
        },
        {
          h: 'Absolwenci',
        },
        {
          list: [
            'Absolwent idzie na wolne miejsce w swoim zawodzie. Wybiera najpierw gotowy warsztat, a dopiero potem plac budowy. Z gotowych woli taki, w którym nikt z jego zawodu jeszcze nie pracuje, potem taki, który robi wyrób z jego kursu, a na końcu najbliższy.',
            'Gdy wolnego miejsca nie ma, czeka przy Szkole. [[job:collector|Zbieracza]], [[job:hunter|Myśliwego]], [[job:fisher|Rybaka]] i żołnierzy Asystent nie przydziela.',
          ],
        },
        {
          p: 'Jak Zbieracze sami przenoszą flagę: [[article:work-flag|Flaga robocza]].',
        },
        {
          p: 'Okno "Poddani" pokazuje, ilu osadnikom brakuje domu, pracy, narzędzi, butów, pergaminu, pary, dzieci lub broni. Na liście "Wybierz przedmiot" wybierasz rzecz i widzisz, komu by się przydała, a jej nie ma ("Bez"), albo kto ją nosi ("Ma").',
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
      lead: 'Miksturę osadnik pije, nie przerywając tego, co robi, a na Miód Pitny zatrzymuje się w drodze, jak na posiłek. Miód Pitny niczego nie odnawia, tylko spowalnia spadek Energii i Wytrzymałości, więc osadnik nadal musi jeść i spać. Amulety się nie zużywają.',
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
          p: '[[good:beer|Piwo]] warzą tylko Frankowie, w [[building:work_brewery|Browarze]] lub [[building:work_brewery_01|Browarze 2]], z [[good:wheat|Pszenicy]] i [[good:water|Wody]]. Nosi się je jak Miód Pitny. Łyk nie podnosi Towarzystwa, tylko na pewien czas zatrzymuje jego spadek. Żołnierze Piwa nie piją, bo ich Towarzystwo nie spada.',
        },
        {
          p: 'Saraceni i Egipcjanie zamiast Miodu Pitnego mają [[good:spice|Przyprawy]]. Ich [[job:dryer|Suszarz]] robi je w [[building:work_drying_house|Suszarni]] z [[good:honey|Miodu]] i [[good:herb|Ziół]]. Sztuka ma {{spice.uses}} szczypt, po jednej na posiłek: [[article:food|Jedzenie]]. Zdobyte Przyprawy może nosić każda nacja.',
        },
        {
          h: 'Jedzenie żołnierza',
        },
        {
          list: [
            'Żołnierz może nosić żywność w torbie. Wyślesz go po nią rozkazem w jego panelu albo przełącznikiem Żywność w oknie [[article:assistant|Asystent]].',
            'Gdy Energia spadnie do {{need.drivePct}}%, zatrzymuje się i zjada sztukę na miejscu: +{{draught.foodPct}}% Energii, tyle co [[article:food|posiłek poza domem]].',
            'Żywność, Miód Pitny i [[good:spice|Przyprawy]] żołnierza pakują się razem w [[good:provisions|Prowiant]] i zajmują jedno miejsce. Mieszczą się w nim {{draught.provisionsMeals}} sztuki żywności, jeden Miód Pitny i jedne Przyprawy. Nawet jedna z tych rzeczy jest już widoczna jako Prowiant.',
            'Żołnierz nosi najwyżej jeden Prowiant. Co się w nim nie zmieści, zajmuje zwykłe miejsca.',
            'Każda rzecz w Prowiancie zużywa się osobno. To, co się skończyło, żołnierz dobiera nawet przy pełnej torbie.',
            'Najedź na Prowiant w panelu żołnierza, żeby zobaczyć, ile czego zostało. Przytrzymaj Alt, a karta nie zniknie i możesz najechać na każdą rzecz.',
            'Głodny żołnierz, który ma [[good:candy|Ciastko]] nie dalej niż {{draught.cakeWalk}} hexów od siebie, idzie je zjeść, a żywność zachowuje na wyprawę. Załoga wieży i żołnierz z wrogiem w pobliżu jedzą z torby.',
            'Gdy żołnierz zmienia zawód, zostawia żywność na ziemi, bo noszą ją tylko żołnierze. Miód Pitny i Przyprawy zatrzymuje, jeśli ma na nie miejsce.',
            'Gdy ginie albo odkłada Prowiant z kilku rzeczy, każda z nich leży na ziemi osobno. Jeśli odkłada tylko jedną, odnosi ją do magazynu. Napoczęte rzeczy pozostają napoczęte, a prawie puste przepadają.',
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
                'dodatkowe obrażenia, a trafiony może się zapalić',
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
          h: 'Kilka amuletów naraz',
        },
        {
          list: [
            'Drugi taki sam amulet nic nie daje.',
            'Różne amulety działają razem: Siła i Precyzja dają ×{{amulet.comboFactor}} przy udanym losowaniu.',
            'Cios krytyczny może ogłuszyć trafionego na {{amulet.stunSeconds}} s i przerywa wtedy to, co robił, także zamach. Szansa to {{amulet.stunBasePct}}% plus procent zdrowia, który cios zabrał. Pojazdów nie ogłusza.',
            'Z Odżywczym Amuletem osadnik nie chodzi jeść, a z Amuletem Wytrzymałości nie chodzi spać.',
            'Z Amuletem Wędrowca osadnik nie pije Miodu Pitnego.',
          ],
        },
        {
          h: 'Płaszcz Pustyni',
        },
        {
          list: [
            '[[good:desert_cloak|Płaszcz Pustyni]] nosi się w torbie jak amulet. Kto przez {{cloak.seconds}} s nie idzie, nie pracuje i nie walczy, znika: wrogowie i dzikie zwierzęta go nie widzą i nie atakują. Jedzenie i sen w tym nie przeszkadzają.',
            'Krok, praca i każdy cios, zadany albo otrzymany, zdradzają go od razu. Potem {{cloak.seconds}} s liczy się od nowa.',
            'Widzi go ten, kto stanie na sąsiednim hexie, a razem z nim cała jego strona. Gdy odejdzie, płaszcz znów ukrywa. Swoi i sojusznicy widzą ukrytego zawsze, tylko bledszego.',
            'Gracz może go wypatrzyć, bo powietrze w tym miejscu ledwo widocznie faluje. Żołnierze tego nie zauważają, a minimapa tego nie pokazuje.',
            'Pierwszy cios, strzał albo rzut z ukrycia zadaje ×{{cloak.ambushFactor}} obrażeń. Następny taki będzie dopiero po ponownym ukryciu.',
            'Łuk trzeba napiąć jeszcze w ukryciu. Mieczem, włócznią, [[good:javelin|Oszczepem]] i [[good:throwing_axe|Toporkiem]] można uderzyć do {{cloak.ambushSeconds}} s po wyjściu, a wojownik z bronią białą chodzi przez ten czas o {{cloak.rushPct}}% szybciej.',
            'Cios krytyczny z [[good:amulet_crithit|Amuletu Precyzji]] nie zwiększa już obrażeń z ukrycia, ale nadal może ogłuszyć, tak jak Toporek.',
            'Ukryty żołnierz w postawie Obrona albo Atak nie biegnie na wroga z daleka. Z mieczem lub włócznią czeka, aż ktoś podejdzie na {{cloak.springs}} hexów, a z łukiem, aż wejdzie w zasięg. Rusza od razu, gdy ktoś uderzy kogoś z jego ludzi w pobliżu.',
            'Szyje go tylko saraceński [[job:sewer|Krawiec]] z {{cloak.wool}} szt. [[good:wool|Wełny]] w [[building:work_tailor_02|Zakładzie krawieckim 3]]. Musi mieć za sobą {{cloak.works}} prac w zawodzie, tyle samo, ile wymaga budowa tego zakładu.',
            'Saraceni kupią go też na [[article:bazaar|Bazarze]]. Zdobyty płaszcz może nosić każda nacja.',
            '[[article:assistant|Asystent]] daje go tylko żołnierzom, najpierw łucznikom. Kolejność broni zmienisz pod przełącznikiem.',
          ],
        },
        {
          h: 'Trucizna',
        },
        {
          p: '[[good:poison|Trucizna]] zajmuje miejsce w torbie jak mikstury i amulety i starcza na {{poison.uses}} zatrutych ciosów. Warzy ją tylko egipski [[job:druid|Druid]] w [[building:work_druid_01|Chatce alchemika 2]] lub [[building:work_druid_02|3]], z [[good:water|Wody]], [[good:mushroom|Grzybów]], [[good:herb|Ziół]] i [[good:crockery|Naczyń]]. Zdobytą Truciznę może nosić każda nacja.',
        },
        {
          list: [
            'Cios albo strzała, która zrani człowieka lub zwierzę, także je zatruwa. Zatruty w ciągu {{poison.seconds}} s traci jeszcze raz {{poison.pct}}% obrażeń tego ciosu i może od tego umrzeć.',
            'Każdy następny cios dokłada truciznę, a cała działa wtedy od nowa przez {{poison.seconds}} s.',
            'Dopóki trucizna działa, [[good:potion_heal_big|Mikstura Lecznicza]] i [[good:balm_heal|Balsam Leczniczy]] leczą zatrutego o {{poison.healingLostPct}}% słabiej.',
            'Trucizna dodaje mniej obrażeń niż [[good:amulet_strength|Amulet Siły]] i działa z opóźnieniem. Gdy wróg zginie od razu, jej reszta przepada.',
            'Strzała zużywa truciznę już przy wystrzale, więc pudło ją marnuje.',
            'Na budynki, palisady i pojazdy trucizna nie działa.',
          ],
        },
        {
          h: 'Wywar Berserkera',
        },
        {
          p: '[[good:potion_berserker|Wywar Berserkera]] zajmuje miejsce w torbie jak mikstury i amulety i ma {{brew.uses}} łyki. Warzą go tylko Wikingowie, w [[building:work_druid_01|Chatce alchemika 2]].',
        },
        {
          list: [
            'Pije go tylko ten, kto walczy wręcz, nigdy łucznik. Bohater też może go nosić.',
            'Wypija łyk sam, nie przerywając walki, gdy tylko zada albo otrzyma obrażenia.',
            'Łyk daje szał na {{brew.rageSeconds}} s: pijący bije o {{brew.attackPct}}% szybciej, chodzi o {{brew.walkPct}}% szybciej i traci o {{brew.takenPct}}% mniej zdrowia od każdego ciosu.',
            'Po szale jest osłabiony przez {{brew.spentSeconds}} s: bije o {{brew.spentAttackPct}}% i chodzi o {{brew.spentWalkPct}}% wolniej niż zwykle. W tym czasie nie pije. Gdy weźmie łuk albo kuszę, szał kończy się od razu.',
            'Jeśli zada albo otrzyma cios w ostatnich {{brew.renewSeconds}} s szału, a ma jeszcze łyk, wypija go. Szał trwa wtedy o pełne {{brew.rageSeconds}} s dłużej, bez osłabienia pomiędzy.',
            'W szale postać świeci na czerwono, osłabiona jest przygaszona.',
          ],
        },
        {
          h: 'Mikstura Rozmycia',
        },
        {
          p: '[[good:potion_agility|Mikstura Rozmycia]] zajmuje miejsce w torbie jak inne mikstury i amulety i ma {{agility.uses}} łyki. Warzą ją druidzi każdej nacji w [[building:work_druid_01|Chatce alchemika 2]], a egipscy także w [[building:work_druid_02|3]], z tych samych składników co Miksturę Leczniczą.',
        },
        {
          list: [
            'Kto ją nosi, sam wypija łyk, gdy strzała ma go zranić. Może uniknąć już tej strzały, nawet śmiertelnej. Łucznicy i kusznicy nigdy jej nie piją. Bohater może ją nosić.',
            'Przez {{agility.seconds}} s po łyku każda strzała, która miałaby go trafić, ma {{agility.dodgePct}}% szansy wbić się w ziemię u jego stóp, z której strony by nie leciała. Tarcza krótkiego miecza działa osobno i próbuje pierwsza.',
            'Przez pierwsze {{agility.hasteSeconds}} s po łyku chodzi nawet o {{agility.walkPct}}% szybciej.',
            'Unika tylko strzał i bełtów. Ciosy wręcz, rzucone Oszczepy i Toporki oraz kamienie katapult trafiają jak zwykle.',
            'Gdy mikstura przestanie działać, następna strzała, która ma go zranić, zużywa kolejny łyk.',
          ],
        },
        {
          h: 'Ogień Grecki',
        },
        {
          p: '[[good:greek_fire|Ogień Grecki]] zajmuje miejsce w torbie jak mikstury i amulety i starcza na {{greekFire.uses}} strzałów. Robią go tylko Bizantyjczycy, w [[building:work_druid_01|Chatce alchemika 2]], z [[good:mushroom|Grzybów]], [[good:crockery|Naczyń]] i [[good:wood|Drewna]]. Zdobyty może nosić każda nacja.',
        },
        {
          list: [
            'Łucznik albo kusznik, który go niesie, strzela płonącymi strzałami. Zadają ludziom o {{greekFire.bodyPct}}% więcej obrażeń, a budynkom, palisadom i pojazdom o {{greekFire.structurePct}}% więcej.',
            'Mogą też podpalić to, w co trafią.',
            'Gdy cel zginie, zanim strzała wyleci, strzał się nie liczy.',
            'Bizantyjczycy zamiast zwykłej katapulty budują [[building:catapult_byzantine|Bizantyjską Katapultę]]. Kosztuje dodatkowo {{catapultByzantine.greekFire}} szt. Ognia Greckiego, strzela płonącymi kamieniami i jeździ szybciej.',
          ],
        },
        {
          h: 'Podpalenie',
        },
        {
          table: {
            head: [
              'Szansa na podpalenie',
              '[[good:amulet_fire|Amulet Ognia]]',
              '[[good:greek_fire|Ogień Grecki]]',
              '[[building:catapult_byzantine|Bizantyjska Katapulta]]',
            ],
            rows: [
              [
                'Bez zbroi, w tunice, w skórze, zwierzęta',
                '{{fire.amuletBare}}%',
                '{{fire.jarBare}}%',
                '{{fire.stoneBare}}%',
              ],
              [
                'W kolczudze i w płycie',
                '{{fire.amuletMetal}}%',
                '{{fire.jarMetal}}%',
                '{{fire.stoneMetal}}%',
              ],
              [
                'Budynek i pojazd',
                '{{fire.amuletStructure}}%',
                '{{fire.jarStructure}}%',
                '{{fire.stoneStructure}}%',
              ],
            ],
          },
        },
        {
          table: {
            head: ['Zabiera zdrowia', 'Lekki ogień', 'Duży ogień'],
            rows: [
              [
                'Człowiek i zwierzę',
                '{{fire.small}} w {{fire.smallSeconds}} s',
                '{{fire.big}} w {{fire.bigSeconds}} s',
              ],
              [
                'Pojazd',
                '{{fire.vehicleSmall}} w {{fire.vehicleSmallSeconds}} s',
                '{{fire.vehicleBig}} w {{fire.vehicleBigSeconds}} s',
              ],
              [
                'Budynek',
                '{{fire.houseSmall}} w {{fire.houseSmallSeconds}} s',
                '{{fire.houseBig}} w {{fire.houseBigSeconds}} s',
              ],
            ],
          },
        },
        {
          list: [
            'Mocny cios podpala częściej. Gdy zabiera {{fire.doublesPct}}% zdrowia, szansa jest dwa razy większa.',
            'Ludzi i zwierzęta duży ogień obejmuje tym częściej, im więcej zdrowia zabrał cios, a budynki i pojazdy, im bardziej są zniszczone.',
            'Naraz pali się jeden ogień. Palisady i bramy nie płoną.',
          ],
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
      see: [
        'article:needs',
        'article:health',
        'article:states',
        'article:heroes',
        'article:damage',
        'article:walking',
      ],
    },
  ],
};

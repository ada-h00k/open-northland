import type { ArticleGroup } from '../article.js';

export const ECONOMY: ArticleGroup = {
  group: 'Gospodarka',
  items: [
    {
      id: 'construction',
      name: 'Budowa, rozbudowa, naprawa',
      lead: 'Jeden Budowniczy stawia Dom 1 w {{build.noviceSeconds}} s, a z Żelaznym Narzędziem w {{build.noviceIronSeconds}} s. Do tego dochodzi noszenie materiału.',
      blocks: [
        {
          h: 'Gdzie można budować',
        },
        {
          table: {
            head: ['Co', 'Zasada'],
            rows: [
              [
                'Teren',
                'Budujesz na lądzie, piasku, plaży i kamienistej pustyni. Na górach, śniegu, wodzie i bagnie się nie da.',
              ],
              [
                '[[building:work_well_00|Studnia]], [[building:work_hive_00|Ul]]',
                'Przynajmniej skraj budynku musi stać na trawie.',
              ],
              [
                'Miejsce',
                'Budynek od razu zajmuje miejsce potrzebne na najwyższy poziom, plus wąski pas wokół. Pasy dwóch budynków nie mogą na siebie zachodzić.',
              ],
              ['Drzewo, skała, złoże, palisada', 'Muszą stać poza miejscem na najwyższy poziom budynku.'],
              [
                'Wrogi żołnierz, wóz lub statek',
                'Nie zbudujesz w promieniu {{contest.radius}} hexów od niego, po skosie około {{contest.diagonal}}. Liczą się tylko te, które widzisz, ale nie załoga wieży. Papier ze skrzyni postawi budynek nawet tam, także przy katapulcie, ale nie na samych wrogach.',
              ],
              [
                'Wroga katapulta',
                'Nie zbudujesz w promieniu {{contest.siegeRadius}} hexów od niej, tak daleko szuka celu, z załogą czy pusta. Liczą się tylko katapulty, które widzisz.',
              ],
              [
                'Budynek gracza, z którym masz pokój',
                'Nie zbudujesz w promieniu {{peace.keepOut}} hexów od jego budynku lub placu, chyba że twój budynek stoi tam bliżej niż jego.',
              ],
              ['Teren pod mgłą', 'Nie zbudujesz tam. Miejsce musi być w tej chwili widoczne.'],
              [
                'Zasięg drogowskazów',
                'Nie ma znaczenia. Plac możesz postawić poza siecią, ale Budowniczy dojdzie dopiero, gdy sieć tam sięgnie.',
              ],
            ],
          },
        },
        {
          p: '[[tribe:4|Saraceni]] stawiają Studnię na każdym gruncie, na którym da się budować.',
          when: 'nation.saracen.wellAnyGround',
        },
        {
          p: '[[tribe:7|Egipcjanie]] stawiają Studnię na każdym gruncie, na którym da się budować.',
          when: 'nation.egypt.wellAnyGround',
        },
        {
          h: 'Ile trwa budowa',
        },
        {
          table: {
            head: ['[[building:home_level_00|Dom 1]], 1 Budowniczy', 'Uderzeń', 'Czas'],
            rows: [
              ['Bez doświadczenia i narzędzia', '{{build.noviceSwings}}', '{{build.noviceSeconds}} s'],
              [
                'Bez doświadczenia, [[good:tool_iron|Żelazne Narzędzie]]',
                '{{build.noviceIronSwings}}',
                '{{build.noviceIronSeconds}} s',
              ],
              [
                'Mistrz, [[good:tool_iron|Żelazne Narzędzie]]',
                '{{build.masterIronSwings}}',
                '{{build.masterIronSeconds}} s',
              ],
            ],
            num: [1, 2],
            foot: 'Dom 1 kosztuje {{build.homeUnits}} sztuki materiału. Liczony jest sam czas uderzeń, 1 uderzenie trwa {{build.swingSeconds}} s.',
          },
        },
        {
          p: 'U [[tribe:7|Egipcjan]] Budowniczy pracuje o {{nation.egypt.buildPacePct}}% szybciej.',
          when: 'nation.egypt.buildPacePct',
        },
        {
          h: 'Uderzeń na 1 sztukę materiału',
        },
        {
          table: {
            head: ['Doświadczenie', 'Bez narzędzia', 'Drewniane', 'Żelazne'],
            rows: [
              ['0%', '{{build.perUnit.0.bare}}', '{{build.perUnit.0.wooden}}', '{{build.perUnit.0.iron}}'],
              [
                '25%',
                '{{build.perUnit.25.bare}}',
                '{{build.perUnit.25.wooden}}',
                '{{build.perUnit.25.iron}}',
              ],
              [
                '50%',
                '{{build.perUnit.50.bare}}',
                '{{build.perUnit.50.wooden}}',
                '{{build.perUnit.50.iron}}',
              ],
              [
                '75%',
                '{{build.perUnit.75.bare}}',
                '{{build.perUnit.75.wooden}}',
                '{{build.perUnit.75.iron}}',
              ],
              [
                '100%',
                '{{build.perUnit.100.bare}}',
                '{{build.perUnit.100.wooden}}',
                '{{build.perUnit.100.iron}}',
              ],
            ],
            num: [1, 2, 3],
            foot: 'Doświadczenie [[job:builder|Budowniczego]] rośnie tylko z uderzeń, które posunęły budowę: [[article:exp-work|Doświadczenie w pracy]].',
          },
        },
        {
          p: 'Materiał na plac noszą Budowniczowie i pracownicy przypisani do placu, po {{haul.carry}} sztuce. Doświadczony [[job:carrier|Tragarz]] potrafi przynieść {{haul.pair}} naraz.',
        },
        {
          p: 'U [[tribe:7|Egipcjan]] Budowniczy nosi naraz {{nation.egypt.builderPair}} sztuki jednego materiału, bez względu na doświadczenie. Drugą bierze z tego samego miejsca albo ze stosu leżącego najwyżej {{haul.pairReach}} hexów dalej, i tylko gdy budowa jej potrzebuje.',
          when: 'nation.egypt.builderPair',
        },
        {
          h: 'Co Budowniczy robi najpierw',
        },
        {
          p: 'Budowniczy najpierw naprawia, potem stawia budynki, a palisady i drogi zostawia na koniec. Jeśli przypiszesz go do placu, zostaje przy nim, nawet gdy gdzie indziej czeka praca. Plac, któremu dasz Priorytet w jego panelu, idzie przed każdym placem bez priorytetu i odciąga z takiego placu nawet ostatniego Budowniczego.',
        },
        {
          h: 'Rozbudowa',
        },
        {
          list: [
            'Kosztuje materiały kolejnych poziomów. Możesz przeskoczyć kilka poziomów naraz, jeśli wszystkie są odblokowane.',
            'Towar potrzebny do rozbudowy, który budynek ma już w zapasie, od razu idzie na budowę.',
            'Pracownicy i mieszkańcy wychodzą na czas rozbudowy, a potem wracają na swoje miejsca.',
            'Po ukończeniu budynek ma pełne zdrowie nowego poziomu.',
            'Gdy anulujesz rozbudowę, budynek odzyskuje swoje zapasy, ale dostarczony materiał przepada.',
            'Budynek zwykle trzyma wolne miejsce na swoje dalsze poziomy. Gdy przy stawianiu włączysz „Nie rezerwuj miejsca na rozbudowę”, zajmie tylko miejsce swojego poziomu i może stać na miejscu pod rozbudowę innych.',
            'Gdy coś stoi na miejscu potrzebnym na wyższy poziom, budynku nie rozbudujesz, póki się nie zwolni.',
          ],
        },
        {
          h: 'Naprawa',
        },
        {
          list: [
            'Budowniczy przywraca budynkowi {{repair.minPerSwing}}-{{repair.maxPerSwing}} zdrowia na uderzenie. Jeden budynek naprawia naraz najwyżej {{repair.crew}} Budowniczych.',
            'Naprawa nie kosztuje materiału.',
            'Przy palisadzie i bramie doświadczenie i narzędzie nic nie zmieniają: [[article:walls|Palisady i bramy]].',
            'Budowniczy naprawia też twój uszkodzony statek, gdy stoi przy brzegu: [[article:vehicles|Pojazdy i statki]].',
          ],
        },
        {
          p: 'Budowniczy sam nie naprawia przez {{repair.calmSeconds}} s od ostatniego trafienia albo zgaśnięcia pożaru ani wtedy, gdy w promieniu {{alert.standTo}} hexów trwa walka. Na twój rozkaz pójdzie od razu.',
        },
        {
          h: 'Co przepada, a co wraca',
        },
        {
          table: {
            head: ['Sytuacja', 'Co zostaje'],
            rows: [
              ['Wyburzenie placu', 'Dostarczony materiał zostaje na ziemi'],
              ['Wyburzenie lub zniszczenie budynku', 'Zawartość i połowa kosztu, zaokrąglona w górę'],
            ],
            foot: 'Towar ląduje na ziemi do {{reach.spill}} hexów od budynku. Co się nie zmieści, przepada.',
          },
        },
      ],
      see: ['article:tools', 'article:walls', 'article:roads', 'article:exp-work', 'job:builder'],
    },
    {
      id: 'workshops',
      name: 'Warsztaty i wybór produktu',
      lead: 'Licznik przy produkcie mówi, ile cykli zrobi pracownik: 0 to stop, ∞ to bez końca. Jeden cykl to jedno wykonanie przepisu.',
      blocks: [
        {
          h: 'Wartości licznika',
        },
        {
          table: {
            head: ['Licznik', 'Warsztat', 'Zbieracz'],
            rows: [
              ['0', 'Nie robi tego produktu', 'Nie zbiera tego towaru'],
              [
                '1-{{workshop.counterMax}}',
                'Tyle cykli, licznik spada o 1 na starcie każdego',
                'Tyle sztuk, licznik spada o 1 za każdą zdobytą',
              ],
              ['∞', 'Bez końca, licznik nie spada', 'Bez końca, licznik nie spada'],
            ],
            foot: 'Doświadczenie i narzędzie dają więcej sztuk z cyklu: [[article:tools|Narzędzia]].',
          },
        },
        {
          h: 'Przyciski',
        },
        {
          table: {
            head: ['Przycisk', 'Kliknięcie', 'Shift', 'Ctrl'],
            rows: [
              [
                'Ikona towaru, "Tylko ten produkt"',
                'Ten towar ∞, reszta 0',
                '-',
                'Przełącza ten towar między 0 a ∞, reszta bez zmian',
              ],
              ['Mniej', '-1. Z 0 skok na ∞, z ∞ na {{workshop.counterMax}}', '-10', 'Na 0'],
              ['Więcej', '+1. Ze {{workshop.counterMax}} skok na ∞, z ∞ na 0', '+10', 'Na ∞'],
            ],
          },
        },
        {
          h: 'Co dzieje się z licznikami',
        },
        {
          list: [
            'Każdy pracownik ma własne liczniki, więc 2 ludzi w jednym warsztacie może robić 2 różne produkty.',
            'Liczniki znikają, gdy pracownik zmieni zawód, zostanie zwolniony albo pójdzie do warsztatu innego rodzaju, a także po zburzeniu budynku.',
            'Liczniki zostają po rozbudowie i po przejściu prosto do warsztatu tego samego rodzaju, na dowolnym poziomie. Produkty, których pracownik wcześniej nie miał, startują od 0.',
          ],
        },
        {
          h: 'Kilka produktów naraz',
        },
        {
          p: 'Pracownik robi na zmianę wszystkie produkty z licznikiem powyżej 0, po 1 cyklu każdy, w kolejności z panelu.',
        },
        {
          table: {
            head: ['Kiedy', 'Co robi pracownik'],
            rows: [
              ['Zapas produktu jest pełny', 'Bierze się za następny produkt'],
              ['Brakuje składnika', 'Bierze się za następny produkt'],
              [
                'Jest tylko część składników',
                'Czeka na resztę. Gdy nie ma jej skąd wziąć, bierze się za następny produkt.',
              ],
              [
                'Ma za mało doświadczenia na produkt',
                'Panel pokazuje "zablokowane" zamiast licznika, a pracownik ten produkt pomija',
              ],
              [
                'Wszystkie produkty z licznikiem są zablokowane',
                'Robi to, co już umie, nawet produkty z licznikiem 0',
              ],
            ],
          },
        },
        {
          h: 'Pojazdy',
        },
        {
          p: 'Pojazd nie powstaje w warsztacie. Rzemieślnik stawia obok plac, sam nosi na niego materiał i buduje. Gdy obok warsztatu brakuje miejsca na plac, bierze się za następny produkt.',
        },
        {
          h: 'Zbieracze',
        },
        {
          table: {
            head: ['Sytuacja', 'Skutek'],
            rows: [
              ['"Tylko to dobro"', 'Ten towar ∞, reszta 0'],
              [
                'Prawy klik na zasobie',
                'Rozkaz "Zbieraj": ten towar ∞, reszta 0, a flaga robocza przenosi się na zasób. Bez flagi zmienia się tylko towar.',
              ],
              [
                'Ctrl i prawy klik',
                'Flaga przenosi się w to miejsce, a na zasobie zmienia się też towar jak wyżej',
              ],
              ['Wszystkie liczniki na 0', 'Zbieracz ma stan "Towary na 0" i nic nie zbiera'],
              [
                'Towar już leży na ziemi',
                'Licznik dotyczy tylko wydobycia. Ścięte pnie i stosy Zbieracz nosi dalej, nawet przy 0.',
              ],
            ],
          },
        },
      ],
      see: [
        'article:work-flag',
        'article:tools',
        'article:gathering',
        'article:exp-work',
        'article:vehicles',
      ],
    },
    {
      id: 'gathering',
      name: 'Zbieranie i uprawa',
      lead: 'Drzewo daje {{gather.treeYield}} sztuki Drewna po {{gather.strokes}} uderzeniach. Skała potrzebuje tylu uderzeń na każdą sztukę, więc Drewno zbiera się około {{gather.treeYield}} razy szybciej niż Kamień.',
      blocks: [
        {
          h: 'Co daje zasób',
        },
        {
          table: {
            head: [
              'Zasób',
              'Kto',
              'Daje',
              'Uderzenia bez doświadczenia',
              'Czas na drzewo, sztukę lub pole',
              'Narzędzie pomaga',
            ],
            rows: [
              [
                'Drzewo',
                '[[job:collector|Zbieracz]]',
                '{{gather.treeYield}} [[good:wood|Drewna]]',
                '{{gather.strokes}} na drzewo',
                '{{gather.treeSeconds}} s',
                'tak',
              ],
              [
                'Skała',
                '[[job:collector|Zbieracz]]',
                '4-5 [[good:stone|Kamienia]]',
                '{{gather.strokes}} na sztukę',
                '{{gather.stoneSeconds}} s',
                'tak',
              ],
              [
                'Złoże',
                '[[job:collector|Zbieracz]]',
                '5 [[good:mud|Gliny]], [[good:iron|Żelaza]] lub [[good:gold|Złota]]',
                '{{gather.strokes}} na sztukę',
                '{{gather.oreSeconds}} s',
                'tak',
              ],
              [
                'Grzyb',
                '[[job:collector|Zbieracz]]',
                '1 [[good:mushroom|Grzyb]]',
                '1 schylenie',
                '{{gather.mushroomSeconds}} s',
                'nie',
              ],
              [
                'Pole zboża',
                '[[job:farmer|Farmer]]',
                '1 [[good:wheat|Pszenica]]',
                '{{gather.wheatStrokes}} na pole',
                '{{gather.wheatSeconds}} s',
                'tak',
              ],
              [
                'Pole ziół',
                '[[job:herb_mush_guy|Zielarz]]',
                '1 [[good:herb|Zioło]]',
                '{{gather.herbStrokes}} na pole',
                '{{gather.herbSeconds}} s',
                'tak',
              ],
              [
                'Ławica',
                '[[job:fisher|Rybak]]',
                '1 [[good:fish|Ryba]]',
                '{{gather.casts}} rzutów',
                '{{gather.fishSeconds}} s',
                'tak',
              ],
            ],
            foot: 'Czas samej pracy bez doświadczenia i narzędzia, bez dojścia.',
          },
        },
        {
          p: '[[tribe:1|Wikingowie]] rąbią drzewa o {{nation.viking.woodPacePct}}% i łowią ryby o {{nation.viking.fishPacePct}}% szybciej.',
          when: 'nation.viking.woodPacePct',
        },
        {
          p: '[[tribe:7|Egipcjanie]] wydobywają kamień o {{nation.egypt.stonePacePct}}%, żelazo o {{nation.egypt.ironPacePct}}% i złoto o {{nation.egypt.goldPacePct}}% szybciej.',
          when: 'nation.egypt.stonePacePct',
        },
        {
          p: 'Ścięte drzewo zostaje jako pień z {{gather.treeYield}} sztukami, a Zbieracz odnosi je po 1. Każda sztuka ze skały lub złoża spada na ziemię obok. Zaawansowane ustawienia "Surowce podstawowe" i "Złoża", wybierane przed startem gry, mnożą zapas drzew, grzybów, skał i złóż, które mapa stawia na starcie.',
        },
        {
          h: 'Żelazo i Złoto',
        },
        {
          p: '[[good:iron|Żelazo]] i [[good:gold|Złoto]] odkrywa Zbieracz, który sam wydobędzie łącznie {{gather.oreNeed}} sztuk [[good:mud|Gliny]] i [[good:stone|Kamienia]], w dowolnym podziale. Ten sam wymóg otwiera oba towary. Pierwszy, któremu się to uda, odkrywa je dla całej osady, a potem można się ich też nauczyć w [[building:school|Szkole]]. Do tego czasu panel pokazuje "zablokowane".',
        },
        {
          h: 'Pole',
        },
        {
          figure: {
            id: 'field-stages',
            caption: 'Od siewu do ścięcia',
          },
        },
        {
          list: [
            'Każde podlanie podnosi o 1 etap to pole i 6 sąsiednich. Jedno pole potrzebuje najwyżej {{field.waterings}} podlań.',
            'Bez wody pole też rośnie, tylko powoli: 1 etap co {{field.stageSeconds}} s.',
            'Po ścięciu zostaje 1 sztuka plonu. Zostają 2, gdy doświadczenie pracownika albo narzędzie Farmera da podwójny zbiór: [[article:exp-work|Doświadczenie w pracy]]. W tym miejscu można znowu siać.',
          ],
        },
        {
          p: 'Sianie i podlewanie nic nie kosztują, nawet Wody.',
        },
        {
          table: {
            head: ['Budynek', 'Pola', 'Promień'],
            rows: [
              ['[[building:work_farm_00|Farma]]', '{{field.max}}', '{{field.radius}} hexów'],
              ['[[building:work_herb_hut|Chatka zielarza]]', '{{field.max}}', '{{field.radius}} hexów'],
            ],
            num: [1],
            foot: 'Po skosie promień to około {{field.diagonal}} hexów. Limit pól dotyczy poletka, nie pracownika, więc więcej ludzi daje szybsze zbiory, ale nie więcej pól. Pracownik z flagą roboczą zakłada własne poletko wokół niej. Załogę i zapas podaje karta budynku.',
          },
        },
        {
          list: [
            'Pola nie zasiejesz na piasku ani na drodze.',
            'Dzikie pola z mapy i pola po wyburzonym lub zniszczonym budynku liczą się do limitu poletka, jeśli leżą w jego zasięgu i da się do nich dojść.',
            'Gdy przez {{field.reclaimSeconds}} s nie da się dojść do pola od drzwi jego budynku, pole znika i zwalnia miejsce w limicie.',
          ],
        },
        {
          h: 'Co odrasta',
        },
        {
          table: {
            head: ['Źródło', 'Tempo', 'Limit'],
            rows: [
              [
                '[[building:work_well_00|Studnia]]',
                '[[good:water|Woda]] bez pracownika, tyle, ile kto weźmie',
                'brak',
              ],
              [
                '[[building:work_hive_00|Ul]]',
                '[[good:honey|Miód]] bez pracownika, tyle, ile kto weźmie',
                'brak',
              ],
              [
                'Krzew z owocami',
                'Jeden etap co {{bush.stageSeconds}} s, kwitnienie, potem owoce: do {{bush.regrowSeconds}} s',
                '1 posiłek',
              ],
              ['Ławica', '+1 ryba co {{fish.regrowSeconds}} s', '{{fish.swarmMax}} ryb'],
              [
                'Drzewo',
                'Ścięte drzewo w {{regrow.inTen}} na 10 przypadków po {{regrow.minMinutes}}-{{regrow.maxMinutes}} min zasiewa obok sadzonkę. Sadzonka rośnie o stopień co {{tree.growMinutes}} min',
                '1 sadzonka na ścięte drzewo, ścinać można dopiero dorosłe',
              ],
              [
                'Grzyb',
                'Zebrany grzyb w {{regrow.inTen}} na 10 przypadków odrasta obok po {{regrow.mushroomMinMinutes}}-{{regrow.mushroomMaxMinutes}} min',
                '1 grzyb na zebrany',
              ],
              ['Skała, złoże', 'Nie odrastają', '-'],
            ],
            foot: 'Drzewa i grzyby odrastają tylko w lesie: na wolnym miejscu z co najmniej {{regrow.forestTrees}} drzewami wokół i bez drogi w promieniu {{regrow.roadHexes}} hexów.',
          },
        },
      ],
      see: [
        'article:tools',
        'article:hauling',
        'article:workshops',
        'article:work-flag',
        'article:exp-work',
        'job:collector',
        'job:farmer',
        'job:fisher',
      ],
    },
    {
      id: 'tools',
      name: 'Narzędzia',
      lead: 'Narzędzie zmniejsza liczbę uderzeń, daje więcej sztuk w warsztacie i starcza na {{tool.uses}} użyć.',
      blocks: [
        {
          h: 'Skąd osadnik ma narzędzie',
        },
        {
          list: [
            'Narzędzia rozdaje [[article:assistant|Asystent]], gdy je w nim włączysz, albo ty swoim rozkazem. Osadnik sam idzie wtedy do magazynu po Żelazne, a gdy ich nie ma, po Drewniane.',
            'Asystent wymienia Drewniane na Żelazne, gdy włączysz "Żelazne Narzędzia" i "Wymieniaj drewniane", a w magazynie leżą wolne Żelazne.',
            'Wymienione Drewniane wraca do magazynu ze swoim zużyciem, chyba że jest prawie całkiem zużyte.',
          ],
        },
        {
          h: 'Kto korzysta',
        },
        {
          table: {
            head: ['Kto', 'Co zyskuje'],
            rows: [
              ['Rzemieślnik w warsztacie', 'Więcej sztuk z cyklu'],
              ['[[job:collector|Zbieracz]]', 'Mniej uderzeń, oprócz grzybów'],
              ['[[job:farmer|Farmer]]', 'Mniej uderzeń przy żniwach i większy zbiór pszenicy'],
              ['[[job:herb_mush_guy|Zielarz]]', 'Mniej uderzeń przy ścinaniu'],
              ['[[job:fisher|Rybak]]', 'Mniej rzutów'],
              [
                '[[job:builder|Budowniczy]]',
                'Mniej uderzeń na sztukę materiału: [[article:construction|Budowa]]',
              ],
              [
                '[[job:hunter|Myśliwy]]',
                'Więcej sztuk z cyklu w [[building:work_hunter_hut|Chacie myśliwego]], poza nią nic',
              ],
              ['[[job:carrier|Tragarz]]', 'Nic'],
              ['Żołnierze, bohaterowie', 'Nie noszą narzędzi'],
            ],
          },
        },
        {
          h: 'Uderzenia przy zbieraniu',
        },
        {
          table: {
            head: ['Osadnik bez doświadczenia', 'Bez narzędzia', 'Drewniane', 'Żelazne'],
            rows: [
              [
                'Uderzeń na drzewo albo na sztukę kamienia, gliny lub rudy',
                '{{tool.strokes.bare}}',
                '{{tool.strokes.wooden}}',
                '{{tool.strokes.iron}}',
              ],
              ['Rzutów na 1 rybę', '{{tool.casts.bare}}', '{{tool.casts.wooden}}', '{{tool.casts.iron}}'],
            ],
            num: [1, 2, 3],
            foot: 'Uderzenia przy drzewie, skale, złożu i polu ziół. Pełne doświadczenie zmniejsza je o połowę, z Żelaznym Narzędziem do {{tool.masterStrokes.iron}} uderzenia na sztukę i {{tool.masterCasts.iron}} rzutu na rybę: [[article:exp-work|Doświadczenie w pracy]]. Reszta uderzenia przechodzi na następną sztukę.',
          },
        },
        {
          p: 'Pole [[good:wheat|Pszenicy]] wymaga tylko {{gather.wheatStrokes}} uderzeń, więc narzędzie mało tu skraca. Daje za to większy zbiór: drugą sztukę z {{tool.fieldPct.wooden}}% pól z Drewnianym Narzędziem i z {{tool.fieldPct.iron}}% z Żelaznym, ponad to, co daje doświadczenie.',
        },
        {
          h: 'Sztuki z cyklu w warsztacie',
        },
        {
          p: 'Narzędzie dodaje do każdego cyklu stałą premię: Drewniane +{{tool.bonus.wooden}}, Żelazne +{{tool.bonus.iron}} sztuki. Sumuje się z premią z doświadczenia, którą podaje [[article:exp-work|Doświadczenie w pracy]]. Przy przepisie na 2 sztuki premia jest podwójna. Składniki i czas pracy się nie zmieniają.',
        },
        {
          p: 'Ułamki sztuk się sumują. Gdy uzbiera się pełna sztuka, trafia do zapasu, nawet ponad jego pojemność.',
        },
        {
          h: 'Zużycie',
        },
        {
          p: 'Każde uderzenie, rzut wędką, podlanie i ukończony cykl w warsztacie zużywa jedno użycie, także te nieudane. Sianie i zbieranie grzybów nic nie zużywają. Po {{tool.uses}} użyciach narzędzie znika i osadnik pracuje gołymi rękami, aż dostanie nowe. Żelazne Narzędzie starcza osadnikowi bez doświadczenia na {{tool.ironTrees}} drzew.',
        },
      ],
      see: [
        'good:tool_wooden',
        'good:tool_iron',
        'article:exp-work',
        'article:construction',
        'article:gathering',
      ],
    },
    {
      id: 'hauling',
      name: 'Tragarze i magazyny',
      lead: 'Tragarz bez wozu niesie {{haul.carry}} sztukę naraz. Na jednym miejscu na ziemi zmieści się do {{haul.groundStack}} sztuk jednego towaru.',
      blocks: [
        {
          p: 'Ile mieści magazyn i ilu ludzi w nim pracuje, podają karty [[building:stock_00|Magazynu 1]], [[building:stock_01|2]], [[building:stock_02|3]] i [[building:headquarters|Kwatery głównej]]. Zaawansowane ustawienie "Pojemność magazynów", wybierane przed startem gry, może te ilości pomnożyć. Warsztatów to nie dotyczy.',
        },
        {
          h: 'Priorytet',
        },
        {
          p: 'Priorytet ustawiasz w magazynie, Kwaterze głównej, Koszarach lub wieży. Tragarze tego budynku zwożą wtedy dany towar z innych magazynów, warsztatów, bizantyjskich domów i stosów, dopóki jest na niego miejsce. Nowo zbudowane Koszary mają od razu priorytet na [[good:coin|Monety]]. Gdy zdejmiesz go choć w jednych, następne do końca meczu startują bez niego.',
        },
        {
          h: 'Minimum',
        },
        {
          p: 'Minimum, do {{haul.minimumMax}} sztuk towaru, liczy razem wszystkie magazyny i Kwaterę główną. Dopóki suma jest niższa, Tragarze zwożą ten towar z warsztatów, Studni, Uli, bizantyjskich domów i stosów, a nikt nie weźmie go z magazynu.',
        },
        {
          p: 'Dotyczy to też jedzenia: jeśli całe jedzenie mieści się w minimum, nikt nie zje go z magazynu. Magazyn z priorytetem dostanie z innego magazynu tylko to, co jest ponad minimum.',
        },
        {
          h: 'Udostępnianie sojusznikom',
        },
        {
          list: [
            'W panelu magazynu możesz udostępnić go graczowi, z którym jesteście wobec siebie przyjaźni: [[article:diplomacy|Dyplomacja]].',
            'Jego ludzie biorą z niego i odkładają do niego towary jak we własnym magazynie, a jego Kupiec może dodać go do trasy.',
            'Towary pozostają twoje. Twoje minimum i pojemność magazynu nadal obowiązują.',
            'Udostępnienie kończy się, gdy któryś z was przestaje być przyjazny albo magazyn jest rozbudowywany. Samo nie wraca.',
            'Gracz komputerowy bierze z niego towary, ale swoich nie odkłada.',
            'Nie udostępnisz Kwatery głównej ani magazynu z ofertami handlowymi.',
          ],
        },
        {
          h: 'Wóz',
        },
        {
          p: 'Z wozem Tragarz zabiera na kurs tyle, ile wóz mieści: [[vehicle:handcart|Wózek Ręczny]], [[vehicle:oxcart|Zaprzęg]], [[vehicle:caravan|Karawana]]. Ile wóz zwalnia z ładunkiem: [[article:vehicles|Pojazdy i statki]].',
        },
        {
          list: [
            'Wóz weźmie tylko Tragarz, który ma miejsce pracy, i [[job:trader|Kupiec]], który nie pracuje na Bazarze.',
            'Wóz musi być twój, wolny i stać na tym samym lądzie.',
            'Tragarz magazynu, któremu zostało miejsce na wozie, zbiera dalej, także inne towary: stosy w swoim obszarze zbierania, od najbliższego, potem stosy i warsztaty w promieniu {{haul.cartTopUp}} hexów. Bierze tylko to, na co jego magazyn ma miejsce.',
            'Tragarz warsztatu z wozem w jednym kursie wywozi gotowe towary i przywozi brakujące surowce, kilka rodzajów naraz. Gdy w jednym miejscu jest ich za mało, jedzie po resztę do następnego. Gdy warsztat stoi i czeka na ładunek, najpierw go dowozi.',
          ],
        },
        {
          h: 'Stosy na ziemi',
        },
        {
          list: [
            'Stos na ziemi jest niczyj, może go wziąć każdy. Skąd zbiera je Tragarz: [[article:work-flag|Flaga robocza]].',
            'Twoi ludzie omijają stos, do którego dostrzeli łucznik na wrogiej wieży: {{shortBow.towerMax}} hexów od jej najbliższej ściany z Krótkim Łukiem i {{longBow.towerMax}} z Długim. Wieża bez łucznika nikogo nie odstrasza.',
            'Ktoś pójdzie tam tylko wtedy, gdy każesz mu założyć leżący tam przedmiot albo postawisz w pobliżu flagę roboczą Tragarza.',
          ],
        },
        {
          h: 'Doświadczony Tragarz',
        },
        {
          list: [
            'Doświadczony [[job:carrier|Tragarz]] niesie naraz {{haul.pair}} sztuki jednego towaru: przy 50% doświadczenia w co drugim kursie, przy 100% w każdym.',
            'Drugą sztukę bierze z tego samego miejsca albo ze stosu najwyżej {{haul.pairReach}} hexów dalej, i tylko gdy cel ma na nią miejsce. Gdy jej nie znajdzie, weźmie dwie sztuki w następnym kursie.',
            'Tak samo nosi przy załadunku i rozładunku wozu lub statku. Dwie sztuki nie spowalniają go bardziej niż jedna.',
          ],
        },
      ],
      see: [
        'article:work-flag',
        'article:roads',
        'article:vehicles',
        'article:construction',
        'job:carrier',
        'building:stock_00',
      ],
    },
    {
      id: 'work-flag',
      name: 'Flaga robocza',
      lead: 'Flaga robocza (na przyciskach: chorągiewka) wyznacza, gdzie pracownik pracuje. Nic nie przechowuje, więc Zbieracz bez miejsca pracy zostawia towar na ziemi.',
      blocks: [
        {
          figure: {
            id: 'flag-flow',
            caption: 'Droga towaru spod flagi',
          },
        },
        {
          h: 'Bez miejsca pracy i z miejscem pracy',
        },
        {
          table: {
            head: ['Cecha', 'Bez miejsca pracy', 'Z miejscem pracy'],
            rows: [
              [
                'Kto',
                '[[job:collector|Zbieracz]], [[job:fisher|Rybak]], [[job:hunter|Myśliwy]]',
                'Ci sami, plus [[job:carrier|Tragarz]] magazynu, Kwatery głównej lub warsztatu oraz [[job:farmer|Farmer]] i [[job:herb_mush_guy|Zielarz]]',
              ],
              [
                'Skąd się bierze flaga',
                'Staje sama pod nogami, gdy osadnik obejmuje zawód',
                'Tylko z rozkazu "Wbij chorągiewkę"',
              ],
              ['Gdzie pracuje', 'Wokół flagi', 'Wokół flagi, a bez niej jak w tabeli niżej'],
              ['Jakie towary', 'Wszystko, co zbiera jego zawód', 'Tylko te, które budynek przechowuje'],
              ['Dokąd idzie ładunek', 'Na stos przy fladze', 'Do jego budynku'],
              ['Zabranie flagi', 'Nie da się, można ją tylko przenieść', '"Zabierz chorągiewkę"'],
            ],
          },
        },
        {
          h: 'Po zabraniu flagi',
        },
        {
          table: {
            head: ['Kto', 'Bez flagi'],
            rows: [
              ['Zbieracz', 'Cały zasięg drogowskazów'],
              ['Tragarz magazynu', 'Stosy do {{flag.radius}} hexów od budynku'],
              ['Myśliwy', 'Wokół miejsca pracy'],
              ['Farmer, Zielarz', 'Wokół miejsca pracy'],
              ['Rybak', 'Łowi od miejsca, w którym stoi'],
            ],
          },
        },
        {
          h: 'Obszar roboczy',
        },
        {
          table: {
            head: ['Kto', 'Skąd liczony', 'Poziomo, pionowo', 'Po skosie'],
            rows: [
              ['[[job:collector|Zbieracz]]', 'Flaga robocza', '{{flag.radius}}', 'około {{flag.diagonal}}'],
              ['Tragarz', 'Flaga robocza lub budynek', '{{flag.radius}}', 'około {{flag.diagonal}}'],
              ['[[job:hunter|Myśliwy]]', 'Flaga robocza', '{{flag.hunter}}', '{{flag.hunter}}'],
              ['[[job:fisher|Rybak]]', 'Flaga robocza', '{{flag.fisher}}', 'około {{flag.fisherDiagonal}}'],
              [
                '[[job:farmer|Farmer]], [[job:herb_mush_guy|Zielarz]]',
                'Flaga robocza lub budynek',
                '{{field.radius}}',
                'około {{field.diagonal}}',
              ],
            ],
            num: [2, 3],
            foot: 'W hexach. Kto potrzebuje drogowskazów, pracuje tylko w ich zasięgu.',
          },
        },
        {
          p: 'Tragarzowi Farmy, Chatki zielarza, Studni, Ula, wieży i Koszar nie wbijesz flagi roboczej.',
        },
        {
          h: 'Stos przy fladze',
        },
        {
          list: [
            'Stos spod flagi zabierze tylko Tragarz, który ma miejsce pracy.',
            'Gdy flaga Zbieracza stoi dalej niż {{flag.radius}} hexów od magazynu, wbij Tragarzowi magazynu flagę obok niej.',
            'Gdy przeniesiesz flagę, stosy zostają tam, gdzie były.',
          ],
        },
        {
          h: 'Stawianie flagi',
        },
        {
          p: '"Wbij chorągiewkę" stawia flagę we wskazanym miejscu albo ją tam przenosi, tak samo jak Ctrl z prawym kliknięciem. Jeśli miejsce jest zajęte, flaga stanie na wolnym na tym samym brzegu, do {{flag.snap}} hexów obok, a jak takiego nie ma, rozkaz przepada.',
        },
        {
          p: 'W [[article:assistant|Asystencie]] możesz pozwolić Zbieraczom samym przenosić flagę. Zbieracz stawia ją wtedy {{assistant.flagMin}}-{{assistant.flagMax}} hexów od zasobu, a gdy w okolicy wszystko się skończy, przenosi się do zasobu najbliżej swojego budynku. Myśliwi i Rybacy tego nie robią.',
        },
        {
          p: 'Flagę możesz wbić poza zasięgiem sieci, ale pracownik będzie stał, aż sieć tam dotrze: [[article:roads|Drogi i drogowskazy]].',
        },
      ],
      see: ['article:hauling', 'article:workshops', 'article:roads', 'article:assistant', 'job:collector'],
    },
    {
      id: 'roads',
      name: 'Drogi i drogowskazy',
      lead: 'Droga kosztuje 1 Kamień i skraca krok w butach na lądzie z {{step.landBrief}} s do {{step.road}} s.',
      blocks: [
        {
          h: 'Drogowskaz',
        },
        {
          p: 'Drogowskazy stawia [[job:scout|Zwiadowca]] i nie kosztują materiału.',
        },
        {
          figure: {
            id: 'reach',
            caption: 'Zasięg sieci',
          },
        },
        {
          p: 'Bez drogowskazów osadnik dojdzie do celu oddalonego najwyżej o {{reach.walk}} hexów, [[job:carrier|Tragarz]] o {{reach.carrier}}. Dalej prowadzą drogowskazy: jeśli któryś stoi w tym zasięgu, osadnik korzysta z całej połączonej z nim sieci, a cel musi leżeć w tym samym zasięgu od któregoś jej drogowskazu.',
        },
        {
          p: 'Liczy się droga, a nie odległość w linii prostej: dojście do celu albo drogowskazu może mieć najwyżej {{reach.walkRoute}} hexów, u tragarza {{reach.carrierRoute}}. Cel za rzeką, którą trzeba daleko obejść, jest poza zasięgiem, dopóki drogowskazy nie poprowadzą do przejścia.',
        },
        {
          list: [
            'Dwa drogowskazy łączą się, gdy stoją bliżej niż {{reach.link}} hexów, a dojście między nimi ma najwyżej {{reach.linkRoute}} hexów.',
            'Twój nowy drogowskaz musi stać co najmniej {{reach.spacing}} hexów od innego.',
            'Towaru osadnik szuka bliżej niż {{reach.goods}} hexów od siebie albo od drogowskazów w tym zasięgu.',
            'Budynek postawiony na drogowskazie przesuwa go najwyżej o {{reach.displace}} hexów, a jeśli się nie da, drogowskaz znika.',
            'Nowy drogowskaz odsuwa flagę roboczą i usuwa ze swojego miejsca grzyby, glinę, zboże, zioła, krzewy, pnie i otwarte skrzynie.',
          ],
        },
        {
          table: {
            head: ['Teren', 'Zasięg szukania towaru, hexy'],
            rows: [
              ['Droga, ląd', 'mniej niż {{reach.goods}}'],
              ['Piasek', 'około {{reach.goodsSand}}'],
              ['Góry', 'około {{reach.goodsMountain}}'],
              ['Śnieg', 'około {{reach.goodsSnow}}'],
            ],
            num: [1],
            foot: 'Im gorszy teren, tym bliżej osadnik szuka towaru.',
          },
        },
        {
          p: 'Zwiadowcy, żołnierze, bohaterowie, [[job:hunter|Myśliwi]], [[job:priest|Kapłani]] i [[job:druid|Druidzi]] chodzą bez względu na drogowskazy.',
        },
        {
          p: 'Pracownik, którego miejsce pracy lub flaga wypadnie poza zasięg, ma stan "Zgubił się" i czeka, aż sieć tam dotrze. Towar, który niesie, jeszcze odnosi.',
        },
        {
          h: 'Panel drogowskazu',
        },
        {
          table: {
            head: ['W panelu', 'Znaczenie'],
            rows: [
              [
                '"Towary w sieci"',
                'Wszystkie towary w zasięgu połączonej sieci: w budynkach, na stosach, wozach i w rękach.',
              ],
              [
                '"Wyburz"',
                'Drogowskaz znika od razu, bez pytania. Jeśli łączył dwie części sieci, sieć się rozpada.',
              ],
            ],
            foot: 'Nakładka "Drogowskazy" na mapie pokazuje sieci.',
          },
        },
        {
          h: 'Zakazana strefa',
        },
        {
          p: 'Przycisk obok nakładki "Drogowskazy" przy minimapie włącza pędzel: lewym przyciskiem zamykasz teren, prawym go otwierasz. Osadnicy nie wchodzą do strefy i obchodzą ją dookoła. Praca w środku staje, a kto tam był, wychodzi.',
        },
        {
          p: 'Żołnierze i bohaterowie chodzą i walczą w strefie jak wszędzie, tylko [[article:assistant|Asystent]] nie wysyła ich tam po ekwipunek. Na twój rozkaz wejdzie do niej każdy. Strefę widzisz tylko ty.',
        },
        {
          h: 'Droga',
        },
        {
          table: {
            head: ['Teren pod drogą', 'Krok drogą krótszy o'],
            rows: [
              ['Ląd', '{{step.roadSavedOnLandPct}}%'],
              ['Piasek', '{{step.roadSavedOnSandPct}}%'],
              ['Góry', '{{step.roadSavedOnMountainPct}}%'],
              ['Śnieg', '{{step.roadSavedOnSnowPct}}%'],
            ],
            num: [1],
            foot: 'Osadnik w butach, bez ładunku. Krok na każdym terenie: [[article:walking|Szybkość chodu]]. Buty na drodze zużywają się {{shoes.roadWear}} razy wolniej niż na lądzie.',
          },
        },
        {
          list: [
            'Odcinek kosztuje 1 [[good:stone|Kamień]] i 1 uderzenie [[job:builder|Budowniczego]].',
            'Jeden Kamień brukuje też do 6 sąsiednich odcinków, o ile żaden Budowniczy ich jeszcze nie wziął i nie leży na nich Kamień.',
            'Osadnicy sami idą drogą, jeśli tak dojdą szybciej.',
            'Niektóre mapy zaczynają się z gotowymi drogami. Działają tak jak drogi, które budujesz.',
          ],
        },
      ],
      see: [
        'article:walking',
        'article:hauling',
        'article:work-flag',
        'article:construction',
        'job:scout',
        'good:stone',
      ],
    },
    {
      id: 'walking',
      name: 'Szybkość chodu',
      lead: 'Krok na lądzie trwa {{step.landBrief}} s w butach i {{step.landBare}} s boso.',
      blocks: [
        {
          p: 'Hex to najmniejsza kratka ruchu: osadnik przechodzi 1 hex w 1 kroku.',
        },
        {
          h: 'Krok według terenu',
        },
        {
          table: {
            head: [
              'Teren',
              'Krok w butach',
              'Krok boso',
              'W butach z Amuletem Wiatru',
              'Kroków z pary butów',
            ],
            rows: [
              [
                'Droga, bruk',
                '{{step.road}} s',
                '{{step.roadBare}} s',
                '{{step.roadWind}} s',
                '{{shoes.road}}',
              ],
              ['Ląd', '{{step.land}} s', '{{step.landBare}} s', '{{step.landWind}} s', '{{shoes.land}}'],
              [
                'Piasek, plaża, kamienista pustynia',
                '{{step.sand}} s',
                '{{step.sandBare}} s',
                '{{step.sandWind}} s',
                '{{shoes.sand}}',
              ],
              [
                'Góry',
                '{{step.mountain}} s',
                '{{step.mountainBare}} s',
                '{{step.mountainWind}} s',
                '{{shoes.mountain}}',
              ],
              ['Śnieg', '{{step.snow}} s', '{{step.snowBare}} s', '{{step.snowWind}} s', '{{shoes.snow}}'],
            ],
            num: [1, 2, 3, 4],
            foot: 'Z ładunkiem w rękach buty zużywają się {{shoes.carryWear}} razy szybciej. Ile Energii kosztuje chodzenie boso: [[article:needs|Potrzeby]]. Co daje droga: [[article:roads|Drogi i drogowskazy]].',
          },
        },
        {
          h: 'Co zmienia krok',
        },
        {
          table: {
            head: ['Stan', 'Zmiana'],
            rows: [
              ['Ładunek w rękach', '+{{step.carryExtra}} s'],
              ['Wytrzymałość najwyżej {{need.drivePct}}%', '+{{step.tiredExtra}} s'],
              ['Dziecko', '+{{step.childExtra}} s'],
              ['Niemowlę', 'krok × 2'],
              [
                'Broń i pancerz ważą razem {{step.weightLowFrom}}-{{step.weightLowTo}}',
                '+{{step.weightLowExtra}} s',
              ],
              [
                'Broń i pancerz ważą razem {{step.weightHighFrom}}-{{step.weightHighTo}}',
                '+{{step.weightHighExtra}} s',
              ],
              [
                '[[good:amulet_speed|Amulet Wiatru]]',
                '-{{step.amuletSaved}} s, a spowolnienia liczą się tylko w {{step.amuletPenaltyPct}}%',
              ],
              ['Żołnierz Franków', '+{{nation.frankStepExtra}} s'],
              ['Żołnierz Saracenów', '-{{nation.saracenStepSaved}} s'],
            ],
            foot: 'Krok nigdy nie trwa krócej niż {{step.shortest}} s. Spowolnieniem jest wszystko ponad krok w butach po drodze: trudniejszy teren, bose stopy i dodatki z tej tabeli. Bohaterów ciężar nie spowalnia. Ile zwalnia wóz: [[article:vehicles|Pojazdy i statki]].',
          },
        },
        {
          p: 'U [[tribe:1|Wikingów]] Rybak z rybą i Zbieracz z drewnem idą bez dodatku za ładunek.',
          when: 'nation.viking.woodCarrySaved',
        },
        {
          p: 'U [[tribe:7|Egipcjan]] Zbieracz z kamieniem, żelazem lub złotem idzie bez dodatku za ładunek.',
          when: 'nation.egypt.stoneCarrySaved',
        },
        {
          p: 'Żołnierze wysłani jednym rozkazem z jednego miejsca idą razem, tempem najwolniejszego z nich. Zmęczony nie spowalnia reszty. W pobliżu walki i po rozkazie ataku na człowieka każdy idzie swoim tempem.',
        },
        {
          h: 'Ciężar broni i pancerza',
        },
        {
          table: {
            head: ['Broń', 'Ciężar'],
            rows: [
              ['[[good:bow_short|Krótki Łuk]]', '{{weight.shortBow}}'],
              [
                '[[good:sword_short|Krótki Miecz]], [[good:spear_wooden|Drewniana Włócznia]], [[good:bow_long|Długi Łuk]]',
                '{{weight.woodenSpear}}',
              ],
              [
                '[[good:spear_iron|Żelazna Włócznia]], [[good:sword_long|Długi Miecz]], [[good:crossbow|Kusza]]',
                '{{weight.ironSpear}}',
              ],
            ],
            num: [1],
            foot: 'We wszystkich nacjach tak samo. Dodaj ciężar broni do ciężaru pancerza z tabeli Pancerze: [[article:damage|Kalkulator obrażeń]].',
          },
        },
        {
          h: 'Przykłady',
        },
        {
          table: {
            head: ['Kto', 'Teren', 'Krok'],
            rows: [
              ['Tragarz, w butach, z towarem', 'Droga', '{{step.carrierOnRoad}} s'],
              ['Żołnierz, Długi Miecz, Zbroja Płytowa, w butach', 'Ląd', '{{step.plateSoldierOnLand}} s'],
            ],
            num: [2],
            foot: 'Żołnierz Wikingów, Bizantyjczyków albo Egipcjan.',
          },
        },
      ],
      see: [
        'good:shoes',
        'good:amulet_speed',
        'article:roads',
        'article:needs',
        'article:vehicles',
        'article:damage',
      ],
    },
    {
      id: 'trade',
      name: 'Handel',
      lead: 'Kupiec kursuje między {{trade.stops}} budynkami, a bez wozu bierze {{haul.carry}} sztukę naraz, z doświadczeniem {{haul.pair}}.',
      blocks: [
        {
          h: 'Czym wozi',
        },
        {
          table: {
            head: ['Czym wozi', 'Załadunek lub rozładunek sztuki'],
            rows: [
              ['Ręce', '{{trade.handsSeconds}} s'],
              ['[[good:handcart|Wózek Ręczny]]', '{{trade.handcartSeconds}} s'],
              ['[[good:oxcart|Zaprzęg]], [[good:caravan|Karawana]]', '{{trade.oxcartSeconds}} s'],
            ],
            num: [1],
            foot: 'Pojemność wozu podaje jego karta, a spowolnienie [[article:vehicles|Pojazdy i statki]].',
          },
        },
        {
          p: 'Kupiec z wozem podnosi przy nim każdą sztukę przez czas z tabeli i nosi ją między wozem a drzwiami budynku. Oddaje ją i odbiera w środku tak samo długo jak bez wozu. Doświadczony Kupiec nosi tam {{haul.pair}} sztuki naraz, przy 50% doświadczenia co drugi raz. W handlu z cudzym budynkiem zawsze nosi po jednej.',
        },
        {
          p: 'Gdy wóz jedzie pełny w jedną stronę i pusty z powrotem, oba wozy przewożą tyle samo na trasie około {{trade.cartParLand}} hexów po lądzie albo {{trade.cartParRoad}} hexów drogą. Na krótszej trasie lepszy jest Wózek Ręczny, na dłuższej Zaprzęg.',
        },
        {
          h: 'Trasa',
        },
        {
          list: [
            'Trasa łączy {{trade.stops}} gotowe budynki z zapasami. Najwyżej 1 z nich może należeć do kogoś innego.',
            'Gdy budynek jest w rozbudowie, [[job:trader|Kupiec]] czeka, aż się skończy.',
            'Z Domu Kupiec nie zabiera jedzenia.',
          ],
        },
        {
          h: 'Przez morze',
        },
        {
          list: [
            'Gdy budynki trasy leżą na różnych brzegach, trasa pokazuje "przez morze". Kliknij "Przypnij statek" i wskaż własny [[good:ship_small|Statek]] lub [[good:ship_big|Statek Handlowy]] przy brzegu Kupca, bez załogi i bez pojazdu na pokładzie. Kupiec popłynie nim swoją trasą.',
            '[[job:carrier|Tragarz]] wsadzony na ten statek pomaga Kupcowi ładować i rozładowywać przy brzegu, jeśli oba budynki trasy są twoje.',
          ],
        },
        {
          h: 'Własne budynki',
        },
        {
          p: 'A i B to dwa budynki trasy.',
        },
        {
          table: {
            head: ['Ustawienie', 'Skutek'],
            rows: [
              ['Towar oznaczony w budynku B', 'Bierze go z A i zawozi do B'],
              ['Towar oznaczony w obu budynkach', 'Wyrównuje zapasy między nimi'],
              ['W żadnym budynku nic nie oznaczono', 'Kupiec nic nie wozi'],
              ['do N', 'Przestaje dowozić, gdy w budynku docelowym będzie N sztuk, licząc z ładunkiem'],
              ['zostaw N', 'W budynku źródłowym zostaje N sztuk'],
              [
                'osada',
                'Bierze towar z całej osady: najpierw z tego magazynu, potem z innych magazynów i warsztatów w jego sieci drogowskazów. Gdy ten magazyn jest pełny, zawozi towar do innego magazynu osady',
              ],
            ],
            foot: 'Opcję osada włączysz tylko w magazynie lub Kwaterze głównej. Na obu budynkach trasy naraz tylko wtedy, gdy ich osady nie mają wspólnego budynku, np. na dwóch wyspach. Kupiec nie zabierze towaru poniżej minimum w magazynach.',
          },
        },
        {
          h: 'Handel z komputerem',
        },
        {
          list: [
            'Mapa może dać gotowemu budynkowi gracza komputerowego ofertę.',
            'Żeby dodać budynek do trasy, obie strony muszą być wobec siebie przyjazne. Później wystarczy, że przyjazne jest plemię Kupca: [[article:diplomacy|Dyplomacja]].',
            'Oferta to N sztuk jednego towaru za M sztuk innego, a liczby ustala mapa. Trasa obsługuje jedną ofertę naraz.',
            'Komputer płaci z oferty, nie z zapasów budynku, więc Kupiec nie czeka na towar.',
            '"zostaw N" zostawia w twoim budynku N sztuk towaru na sprzedaż. "do N" kończy handel, gdy twój budynek ma już N sztuk zapłaty.',
          ],
        },
        {
          h: 'Oferty handlowe graczy',
        },
        {
          list: [
            'W każdym swoim ukończonym magazynie możesz wystawić do {{trade.offerMaxOpen}} ofert. W jednej ofercie dajesz najwyżej {{trade.offerMaxAmount}} sztuk jednego towaru za najwyżej {{trade.offerMaxAmount}} sztuk innego.',
            'Magazyn musi przyjmować oba towary i nie może być udostępniony sojusznikom.',
            'Ustalasz, ile wymian przyjmie oferta, do {{trade.offerMaxCount}} albo bez limitu. Po ostatniej wymianie oferta znika.',
            'Przyjaciele dostają wiadomość o nowej ofercie. Widzą ją w oknie Dyplomacja i mogą dodać do trasy handlowej.',
            'Kupiec musi udźwignąć naraz całą ilość każdego z towarów, a magazyn musi mieć towar, który oddaje. Gdy czegoś brakuje, Kupiec czeka.',
            'Wymiana liczy się do "Wymienionych towarów" w oknie Dyplomacja. Doświadczenie daje Kupcowi droga, nie sama wymiana.',
            'Ofertę możesz wycofać w każdej chwili. Towar, który jest już w drodze powrotnej, wraca do magazynu.',
            'Oferta kończy się, gdy magazyn zostanie zniszczony albo zmieni właściciela. Na czas rozbudowy jest wstrzymana.',
          ],
        },
        {
          p: 'Saraceni handlują też na miejscu, bez tras i wozów: [[article:bazaar|Bazar]].',
        },
      ],
      see: [
        'article:diplomacy',
        'article:vehicles',
        'article:hauling',
        'article:roads',
        'job:trader',
        'article:bazaar',
        'good:handcart',
      ],
    },
  ],
};

import type { ArticleGroup } from '../article.js';

export const EXPERIENCE: ArticleGroup = {
  group: 'Doświadczenie',
  items: [
    {
      id: 'exp-work',
      name: 'Doświadczenie w pracy',
      lead: 'Doświadczenie rośnie dla całego zawodu: miecze kowala liczą się też do kolczug. Wyjątkiem jest zbieranie, gdzie każdy surowiec liczy się osobno: 100% przy drewnie nie przyspiesza kamienia.',
      blocks: [
        {
          h: 'Co daje doświadczenie',
        },
        {
          figure: {
            id: 'exp-curve',
            caption: 'Pierwsze sztuki uczą najwięcej, potem coraz mniej, aż do 100%',
          },
        },
        {
          data: 'experience',
        },
        {
          p: 'Tabela podaje, ile trzeba zwykłych prac, na przykład zżętych pól. Pierwsza uczy {{exp.firstWorkTimes}} razy więcej niż ostatnia. Ile zwykłych prac warta jest inna robota, pokazuje tabela niżej. Premia nie przepada: czego nie starczyło na całą sztukę, to liczy się do następnej.',
        },
        {
          h: 'Co daje pełne doświadczenie',
        },
        {
          table: {
            head: ['Zawód', 'Przy 100%'],
            rows: [
              ['[[job:collector|Zbieracz]], [[job:builder|Budowniczy]]', 'Pracuje dwa razy szybciej'],
              ['[[good:mushroom|Grzyby]]', 'Drugi grzyb z każdego zbioru'],
              [
                '[[job:fisher|Rybak]]',
                'Łowi dwa razy szybciej, a raz na {{exp.secondFishIn}} połowy wyciąga drugą rybę',
              ],
              ['[[job:farmer|Farmer]], [[job:herb_mush_guy|Zielarz]]', 'Podwójny zbiór z każdego pola'],
              ['Warsztaty, ubój', '+{{exp.masteryBonusUnits}} sztuki z każdego cyklu'],
              ['[[job:hunter|Myśliwy]]', 'O {{wild.skillCadaver}}% więcej z upolowanego zwierzęcia'],
              ['[[job:carrier|Tragarz]]', '{{haul.pair}} sztuki naraz w każdym kursie'],
              [
                '[[job:trader|Kupiec]]',
                '{{haul.pair}} sztuki naraz między wozem a twoim budynkiem, a na Bazarze zawsze {{haul.pair}} transakcje naraz',
              ],
              ['[[job:scout|Zwiadowca]]', 'Widzi na {{vision.scoutFull}} hexy zamiast {{vision.scout}}'],
              [
                '[[job:priest|Kapłan]]',
                'Błogosławi {{blessing.radiusFull}} hexów wokół zamiast {{blessing.radius}} i daje {{blessing.healthFull}} zdrowia na sekundę zamiast {{blessing.health}}',
              ],
            ],
            foot: 'Połowa doświadczenia daje połowę tego, np. podwójny zbiór z co drugiego pola. Doświadczenie razem z narzędziem: [[article:tools|Narzędzia]]. Budowa: [[article:construction|Budowa, rozbudowa, naprawa]].',
          },
        },
        {
          p: 'Drugi [[good:mushroom|Grzyb]] spada na ziemię, a druga ryba zostaje na brzegu. [[job:collector|Zbieracz]] i Rybak odnoszą pierwszą sztukę i wracają po drugą, chyba że ktoś ją wcześniej zabierze. Z ławicy ubywa tylko jedna ryba.',
        },
        {
          p: 'Zaznaczony własny osadnik ma gwiazdkę fachu. Pojawia się, gdy jego najlepsza umiejętność w zawodzie dojdzie do {{star.step}}%, i rośnie co {{star.step}}% aż do {{star.full}}%.',
        },
        {
          p: '[[tribe:2|Frankowie]] uczą się w warsztatach o {{nation.frank.workshopLessonPct}}% szybciej. Po tej samej pracy, która innym daje 100%, mają {{nation.frank.workshopMaxPct}}% i premię +{{nation.frank.workshopMaxBonusUnits}} sztuki z każdego cyklu. Doświadczenie do nowych zawodów zbierają jak inni.',
          when: 'nation.frank.workshopMaxPct',
        },
        {
          h: 'Ile pracy trzeba',
        },
        {
          table: {
            head: ['Praca', 'Liczy się', 'Do połowy ({{exp.quotedPct}}%)', 'Do 100%'],
            rows: [
              ['Drewno', 'minuta pracy', '{{exp.wood.minutesQuoted}}', '{{exp.wood.minutesFull}}'],
              [
                'Glina, kamień, żelazo, złoto',
                'minuta pracy',
                '{{exp.craft.minutesQuoted}}',
                '{{exp.craft.minutesFull}}',
              ],
              ['Połów', 'minuta pracy', '{{exp.fish.minutesQuoted}}', '{{exp.fish.minutesFull}}'],
              [
                'Warsztat',
                'wyrób z jednego składnika',
                '{{exp.workshop.repeatsQuoted}}',
                '{{exp.workshop.repeatsFull}}',
              ],
              [
                'Zwiad, trasa Kupca',
                'minuta marszu',
                '{{exp.walk.minutesQuoted}}',
                '{{exp.walk.minutesFull}}',
              ],
              [
                'Zioła, pszenica, polowanie',
                'zżęte pole, sztuka z truchła',
                '{{exp.field.repeatsQuoted}}',
                '{{exp.field.repeatsFull}}',
              ],
              ['Grzyby', 'grzyb', '{{exp.pick.repeatsQuoted}}', '{{exp.pick.repeatsFull}}'],
              [
                'Budowa, naprawa',
                'uderzenie młotka',
                '{{exp.build.repeatsQuoted}}',
                '{{exp.build.repeatsFull}}',
              ],
              ['Noszenie', 'dostawa', '{{exp.haul.repeatsQuoted}}', '{{exp.haul.repeatsFull}}'],
            ],
            num: [2, 3],
            foot: 'Minuta pracy to uderzenia albo rzuty i {{exp.carrySeconds}} s za każdą sztukę odniesioną do domu. W panelu osadnika, na karcie Doświadczenie, każda umiejętność ma swój wiersz z procentem. Najedź na niego, żeby zobaczyć, co daje.',
          },
        },
        {
          list: [
            'W warsztacie każdy wyrób uczy tyle, co jedna zwykła praca, a każdy składnik ponad pierwszy dokłada {{exp.furtherInputPct}}% pracy. [[good:water|Woda]] i [[good:honey|Miód]] dokładają po {{exp.selfFilledPct}}%. [[good:sword_long|Długi Miecz]] z trzech składników uczy więc dwa razy tyle, co [[good:flour|Mąka]] z jednego.',
            'Trzy zawody uczą się wolniej. Wyrób [[job:baker|Piekarza]] liczy się za {{exp.bakerPct}}%, [[job:brewer|Piwowara]] za {{exp.brewerPct}}%, a [[job:breeder|Hodowcy]] za {{exp.breederPct}}%.',
            'U Hodowcy ubite zwierzę liczy się jak wyrób z jednego składnika, a wyhodowane według tego, co na nie zużył.',
            'Pojazd uczy z każdym uderzeniem młotka.',
            'Przy zbieraniu drewna, gliny, kamienia i rud oraz przy połowie liczy się czas pracy. Doświadczony albo z lepszym narzędziem robi sztukę szybciej, więc jedna sztuka uczy go mniej, ale minuta pracy tyle samo.',
            '[[job:builder|Budowniczego]] uczy każde uderzenie młotka. Kawałek drogi albo palisady uczy tyle, co równie długa praca przy budynku.',
          ],
        },
        {
          p: 'Doświadczenie otwiera też nowe zawody: Rolnictwo otwiera [[job:miller|Młynarza]], a Zbieranie - Drewno [[job:joiner|Cieślę]]. Tu każda sztuka liczy się tak samo, bez względu na czas pracy. Wymogi są w artykule [[article:trades|Zawody i szkoła]]. Przy zmianie zawodu doświadczenie zostaje.',
        },
        {
          h: 'Pergamin',
        },
        {
          list: [
            'Kto nosi w torbie [[good:parchment|Pergamin]], zdobywa ×{{parchment.factor}} doświadczenia ze swojej pracy i z walki. Musztry za monety i nauki w [[building:school|Szkole]] Pergamin nie przyspiesza.',
            'Pergamin zużywa się od tego, ile nauczył, a nie od czasu. Starcza na {{parchment.works}} zwykłych prac, czyli od pół godziny do ponad godziny pracy. Jeśli zużyje się w walce, doda około {{parchment.fight}} pkt.',
            'Drugi Pergamin w tej samej torbie czeka, aż pierwszy się zużyje.',
            'Przy budowie pojazdów przyspiesza tylko doświadczenie. Do odkryć praca liczy się wtedy jak zwykle.',
            'Kto ma już pełne doświadczenie, temu Pergamin służy jak słabe narzędzie i działa razem z tym, które nosi. W warsztacie daje +{{parchment.pieces}} sztuki z każdego cyklu, na {{parchment.fieldPct}}% pól jeszcze jedną sztukę [[good:wheat|Pszenicy]], a uderzenia, rzuty i budowę przyspiesza o {{parchment.pacePct}}% tempa gołych rąk.',
            'Zużywa się wtedy tak samo jak przy nauce. Gdzie narzędzie nic nie daje, jak przy grzybach i noszeniu towarów, Pergamin też nic nie daje i się nie zużywa.',
            'Robi go [[job:sewer|Krawiec]] każdej nacji z {{parchment.leather}} szt. [[good:leather|Skóry]], już w [[building:work_tailor_00|Zakładzie krawieckim 1]] i bez doświadczenia, tak jak [[good:shoes|Buty]].',
            'Asystent daje go cywilom, żołnierzom i pracownikom oprócz [[job:scout|Zwiadowców]]. Pod przełącznikiem jest limit doświadczenia dla pracowników i żołnierzy: kto go osiągnął, nie dostaje Pergaminu. Na początku limit to {{assistant.experienceLimit}}%, więc dostaje go każdy, komu coś jeszcze daje.',
          ],
        },
        {
          h: 'Jak uczą się inne zawody',
        },
        {
          list: [
            '[[job:carrier|Tragarza]] uczy każda dostawa, a {{exp.carrierTrader}} dostaw otwiera [[job:trader|Kupca]].',
            'Zwiadowcę uczy marsz i postawiony drogowskaz, najwyżej jeden na minutę marszu. Kupca uczy droga na trasie, czymkolwiek na niej handluje, i każda transakcja na Bazarze.',
            '[[job:priest|Kapłana]] uczy błogosławieństwo, Oliwa przyniesiona do jego Świątyni i ofiary. Doświadczony dostaje z ofiary więcej łaski, a w [[building:work_pyramid|Piramidzie Seta]] wydobywa z tej samej Oliwy więcej [[good:wrath_of_set|Gniewu Seta]].',
            '[[job:woman|Kobieta]] i dziecko nie zdobywają doświadczenia.',
            'Sadzenie, podlewanie, [[building:school|Szkoła]] i szkolenie w [[building:barracks|Koszarach]] nie dają doświadczenia. Daje je za to musztra za monety: [[article:exp-combat|Doświadczenie w walce]]. Naukę zawodu przyspiesza Kurs mistrzowski w Szkole Bizantyjczyków: [[article:trades|Zawody i szkoła]].',
          ],
        },
      ],
      see: ['article:tools', 'article:trades', 'article:exp-combat', 'article:construction'],
    },
    {
      id: 'exp-combat',
      name: 'Doświadczenie w walce',
      lead: 'Każdy człowiek ma jedno doświadczenie w walce, od 0 do {{combat.fightCapPoints}} pkt, wspólne dla każdej broni.',
      blocks: [
        {
          h: 'Co daje doświadczenie',
        },
        {
          p: 'Przy {{combat.fightCapPoints}} pkt cios wręcz zadaje o {{combat.fightDealtPct}}% więcej obrażeń, a każdy cios i strzał, który trafi wojownika, o {{combat.fightTakenPct}}% mniej. Obie premie rosną równo z każdym punktem.',
        },
        {
          table: {
            head: ['Punkty', 'Zadawane wręcz', 'Cios {{combat.sampleBlow}} po mnożniku', 'Otrzymywane'],
            rows: [
              [0, '×1', '{{combat.sampleBlow}}', '×1'],
              [10, '×{{fight.factor.10}}', '{{fight.blow.10}}', '×{{fight.taken.10}}'],
              [25, '×{{fight.factor.25}}', '{{fight.blow.25}}', '×{{fight.taken.25}}'],
              [50, '×{{fight.factor.50}}', '{{fight.blow.50}}', '×{{fight.taken.50}}'],
              [75, '×{{fight.factor.75}}', '{{fight.blow.75}}', '×{{fight.taken.75}}'],
              [
                '{{combat.fightCapPoints}}',
                '×{{combat.fightCapFactor}}',
                '{{combat.fightCapBlow}}',
                '×{{combat.fightTakenFactor}}',
              ],
            ],
            num: [0, 1, 2, 3],
            foot: 'Powyżej {{combat.fightCapPoints}} pkt nic już nie rośnie.',
          },
        },
        {
          p: 'Premia do zadawanych obrażeń działa przy ciosie wręcz w ludzi, zwierzęta i budynki. Nie działa na [[article:walls|palisady]] i [[article:vehicles|pojazdy]] ani przy strzałach i [[article:catapult|katapulcie]]. Łucznikowi doświadczenie daje celność i mniejsze otrzymywane obrażenia, a nie mocniejsze strzały.',
        },
        {
          h: 'Z amuletami',
        },
        {
          p: '[[good:amulet_strength|Amulet Siły]] dodaje swoją premię do premii z doświadczenia: przy pełnym doświadczeniu cios wręcz zadaje ×{{combat.fightStrengthFactor}} obrażeń. [[good:amulet_defense|Amulet Obrony]] mnoży się z doświadczeniem: przy pełnym doświadczeniu wojownik dostaje ×{{combat.fightDefenseFactor}} obrażeń. Więcej o amuletach: [[article:draughts|Napoje i amulety]].',
        },
        {
          p: 'Łucznik bez doświadczenia trafia {{aim.basePct}}% strzałów, a od {{aim.noSpreadPoints}} pkt każdy strzał spada w cel. [[article:catapult|Katapulta]] liczy własne trafienia. Szczegóły: [[article:aim|Trafienie i strzelanie]].',
        },
        {
          h: 'Jak je zdobyć',
        },
        {
          list: [
            'Cios wręcz, który zada obrażenia, daje {{combat.fightMeleePerSecond}} pkt za każdą sekundę zamachu, a strzał {{combat.fightShotPerSecond}} pkt za każdą sekundę naciągania cięciwy. Wolna i szybka broń uczą więc w tym samym tempie, a łuk wolniej. Egipcjanie atakują włóczniami szybciej niż inni, a każdy ich cios liczy się jak pełny zamach, więc uczą się szybciej.',
            'Ciosy i strzały w budynki, [[article:walls|palisady]] i [[article:vehicles|pojazdy]] dają tylko {{combat.fightStructurePct}}% tych punktów.',
            'Walka ze zwierzętami uczy tylko do {{exp.animalFightPoints}} pkt, także przez rany, które zadają. Dalej liczy się tylko walka z ludźmi.',
            'Ranny też się uczy: dostaje {{combat.fightTakenPerSecond}} pkt za każdą sekundę ciosu napastnika, czy to człowiek, zwierzę, wieża czy katapulta.',
            'Żołnierz, z bronią czy bez, może ćwiczyć za jedną [[good:coin|Monetę]] w twoich [[building:barracks|Koszarach]]. Po {{coinDrill.termSeconds}} s musztry dostaje {{coinDrill.points}} pkt. Zaznacz żołnierzy i kliknij prawym przyciskiem własne Koszary.',
          ],
        },
        {
          p: 'Im więcej ktoś ma punktów, tym wolniej przybywają w walce. Przy {{combat.fightGainSamplePoints}} pkt ciosy i strzały, zadane i otrzymane, dają {{combat.fightGainSamplePct}}% swoich punktów, a tuż przed pełnym licznikiem {{combat.fightGainAtFullPct}}%. Musztra zawsze daje pełne {{coinDrill.points}} pkt.',
        },
        {
          p: 'Z [[good:parchment|Pergaminem]] w torbie walka daje ×{{parchment.factor}} punktów, aż Pergamin się zużyje. Dodaje ich w sumie około {{parchment.fight}}.',
        },
        {
          p: '[[tribe:1|Wikingowie]] zdobywają w walce ×{{nation.viking.fightXpFactor}} punktów.',
          when: 'nation.viking.fightXpFactor',
        },
        {
          p: '[[tribe:3|Bizantyjczycy]] zdobywają w walce tylko ×{{nation.byzantine.fightXpFactor}} punktów, za to ćwiczą w Koszarach aż do {{nation.byzantine.drillLimit}} pkt.',
          when: 'nation.byzantine.drillLimit',
        },
        {
          p: 'Bizantyjskiemu żołnierzowi musztra daje {{nation.byzantine.coinPoints}} pkt za monetę.',
          when: 'nation.byzantine.coinPoints',
        },
        {
          list: [
            'Pięść i każda broń liczą się tak samo, strzały [[job:hunter|Myśliwego]] też. Doświadczenie zostaje po zmianie broni i zawodu.',
            'Kto ma {{coinDrill.limit}} pkt lub więcej, nie może już ćwiczyć. Resztę zdobywa w walce.',
            'Gdy walka albo nowy rozkaz przerwie musztrę, moneta wraca, ale punktów nie ma.',
            'Na musztrę idzie tylu żołnierzy, ile Koszary mają wolnych monet, najpierw najbliżsi. Reszta zostaje na miejscu.',
            'Bohater nie zdobywa doświadczenia w walce, chyba że misja na to pozwala.',
          ],
        },
        {
          p: 'W panelu osadnika doświadczenie w walce pokazuje wiersz Walka, w procentach pełnego licznika. Najedź na niego, żeby zobaczyć, o ile więcej obrażeń osadnik zadaje wręcz, jaką ma celność z łukiem i o ile mniej obrażeń otrzymuje.',
        },
        {
          p: 'Lepszą broń odkrywa się, robiąc broń w warsztacie, a nie walcząc. Wymóg podaje karta broni, na przykład [[good:sword_long|Długi Miecz]]. Kto jaką broń nosi: [[article:equip|Wyposażanie żołnierzy]].',
        },
      ],
      see: [
        'article:damage',
        'article:aim',
        'article:equip',
        'article:heroes',
        'article:exp-work',
        'article:trades',
        'building:barracks',
      ],
    },
    {
      id: 'trades',
      name: 'Zawody i szkoła',
      lead: 'Odkryty zawód zostaje dla całej osady, nawet gdy osadnik, który go odkrył, zginie.',
      blocks: [
        {
          p: 'Przy ustawieniu "Rozwój zawodów: Wszystkie od początku" w lobby zawody cywilne i wyroby nie mają wymogów, ale zakazy mapy nadal działają. Żołnierza z Cywila robią zawsze tylko [[building:barracks|Koszary]]. Kto jest albo był żołnierzem, bierze każdy zawód żołnierski bez wymogów.',
        },
        {
          h: 'Co otwiera zawód',
        },
        {
          data: 'jobs',
        },
        {
          p: 'Gdy wymóg podaje dwie umiejętności, liczy się ich suma. [[job:builder|Budowniczy]], Zbieracz, [[job:farmer|Farmer]], [[job:hunter|Myśliwy]], [[job:fisher|Rybak]], [[job:carrier|Tragarz]] i [[job:scout|Zwiadowca]] są otwarci od początku.',
        },
        {
          p: 'Wyroby odkrywa się tak samo. Na przykład [[good:furniture|Meble]] odkryje Cieśla, który wykona {{exp.furnitureNeed}} prac.',
        },
        {
          p: 'Osadnik, który spełnił wymóg, może objąć zawód od razu. Pozostali muszą przejść kurs w [[building:school|Szkole]] albo sami spełnić ten wymóg pracą.',
        },
        {
          h: 'Szkoła i Koszary',
        },
        {
          table: {
            head: ['Cecha', 'Szkoła', 'Koszary'],
            rows: [
              ['Miejsca', '{{school.seats}}', '{{barracks.seats}}'],
              ['Uczy', 'cywilnego zawodu lub wyrobu', 'zawodu Żołnierza'],
              ['Czas', 'tabela niżej', '{{barracks.drillSeconds}} s'],
              ['Kto', 'dorosły mężczyzna', 'dorosły mężczyzna'],
              [
                'Po kursie',
                'nowy zawód, czeka przy Szkole na przydział',
                'Żołnierz bez broni, dawny zawód zostaje znany',
              ],
            ],
            foot: 'Gdy miejsca są zajęte, kolejni uczniowie czekają pod drzwiami.',
          },
        },
        {
          list: [
            'Uczeń, który wyjdzie jeść albo spać, nie traci postępu. Traci go, gdy odwołasz go z kursu.',
            'Uczeń wysłany do Szkoły w budowie donosi materiał i czeka, aż budowa się skończy.',
            'Ukończony kurs zostaje na stałe, także po zmianie zawodu.',
            'Kurs uczy też wcześniejszych zawodów i tych wyrobów tego samego zawodu, które nie wymagają więcej pracy, jeśli osada już je odkryła. Po kursie na [[good:armor_plate|Zbroję Płytową]] Kowal zrobi też [[good:sword_long|Długi Miecz]], ale nie odwrotnie. Sama Szkoła niczego nie odkrywa i nie daje doświadczenia.',
          ],
        },
        {
          h: 'Szkoła Bizantyjczyków',
        },
        {
          p: 'Kto przejdzie Kurs mistrzowski, na stałe uczy się swojego zawodu ×{{practice.factor}}. Prowadzi go tylko Szkoła Bizantyjczyków i nic nie kosztuje. Zaznacz pracownika, kliknij Szkołę prawym przyciskiem i wybierz "Kurs mistrzowski".',
        },
        {
          list: [
            'Kurs trwa około {{practice.courseSeconds}} s i w każdym zawodzie przechodzi się go raz. Miejsce pracy czeka na pracownika.',
            'Szybciej rośnie tylko doświadczenie. Do odkryć liczy się każda wykonana sztuka, tak jak bez kursu. Z [[good:parchment|Pergaminem]] w torbie nauka idzie ×{{practice.withParchment}}.',
            'Kto ma już 100% we wszystkim, co robił w swoim zawodzie, nic na kursie nie zyska. Żołnierze go nie przechodzą.',
            'Przełącznik Asystenta "Kurs mistrzowski w szkole" posyła tylko tych, którzy robią towary w budynku, na przykład w warsztacie, na Farmie albo w Chatce zielarza, i mają mniej niż {{practice.belowPct}}% doświadczenia w zawodzie. Zbieraczy, Tragarzy i innych możesz wysłać sam.',
            'Asystent najpierw posyła tych, którzy od {{practice.idleSeconds}} s nie mają zajęcia. Z pracujących jest na kursie najwyżej {{practice.atOnce}} naraz. Zostawia też {{practice.seatsKeptFree}} miejsce w Szkole dla twoich rozkazów.',
            'Przy włączonym przełączniku ten, kto właśnie nauczył się w Szkole takiego zawodu, od razu zostaje na Kursie mistrzowskim, chyba że czekają na niego twoje rozkazy.',
          ],
        },
        {
          h: 'Czas kursu',
        },
        {
          p: 'Kurs uczy zawodu razem z jednym jego wyrobem. Im więcej pracy wymaga wyrób, tym dłużej trwa. Czas obejmuje obie części, także gdy uczeń zna już zawód.',
        },
        { data: 'courses' },
        {
          h: 'Zawód a miejsce pracy',
        },
        {
          p: 'Po "Zmianie zawodu" osadnik traci miejsce pracy i nowego nie dostanie sam. Wyjątek: absolwenci, gdy włączysz ich przełącznik w [[article:assistant|Asystencie]].',
        },
        {
          table: {
            head: ['Zawód', 'Budynek', 'Bez budynku'],
            rows: [
              ['[[job:builder|Budowniczy]]', 'niepotrzebny', 'Sam idzie na plac budowy.'],
              ['[[job:scout|Zwiadowca]]', 'niepotrzebny', 'Wykonuje rozkazy.'],
              ['[[job:trader|Kupiec]]', 'niepotrzebny', 'Jeździ swoją [[article:trade|trasą]].'],
              ['[[job:civilian|Cywil]]', 'niepotrzebny', 'Nie pracuje, czeka na przydział.'],
              [
                '[[job:collector|Zbieracz]], [[job:hunter|Myśliwy]], [[job:fisher|Rybak]]',
                'do wyboru',
                'Pracuje od [[article:work-flag|flagi roboczej]], która staje mu pod nogami przy objęciu zawodu.',
              ],
              ['[[job:farmer|Farmer]], [[job:herb_mush_guy|Zielarz]]', 'wymagany', 'Nie uprawia pola.'],
              ['[[job:carrier|Tragarz]]', 'wymagany', 'Nic nie nosi.'],
              ['Pozostałe zawody cywilne', 'wymagany', 'Stoi bezczynnie.'],
            ],
          },
        },
        {
          list: [
            'Prawy klik na budynku ("Pracuj tutaj") od razu zmienia zawód i daje miejsce pracy.',
            'Kto ma już zawód, którego budynek potrzebuje, zachowuje go i zajmuje miejsce pracy, także Zbieracz, Myśliwy i Rybak.',
            'Jeśli jednak Zbieracz, Myśliwy lub Rybak spełnia wymóg rzemieślnika tego budynku, zostaje rzemieślnikiem.',
            'Kto nie spełnia wymogu rzemieślnika, zajmuje w budynku wolne miejsce Tragarza, jeśli jest.',
            'Żołnierz bierze tylko miejsce w swoim zawodzie.',
            '"Usuń miejsce pracy" i zburzenie budynku nie odbierają zawodu.',
            'Kobieta, dziecko i bohater nigdy nie dostają zawodu.',
          ],
        },
      ],
      see: [
        'article:exp-work',
        'article:exp-combat',
        'article:assistant',
        'article:work-flag',
        'building:school',
        'building:barracks',
      ],
    },
  ],
};

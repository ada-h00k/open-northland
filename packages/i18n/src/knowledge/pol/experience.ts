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
          p: 'Tabela liczy zwykłe prace, np. zżęte pola. Pierwsza praca uczy {{exp.firstWorkTimes}} razy więcej niż ostatnia. Ile zwykłych prac warta jest inna robota, pokazuje tabela niżej. Liczy się każdy procent: to, co zostaje z jednej sztuki, przechodzi na następną.',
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
                '{{haul.pair}} sztuki naraz między wozem a twoim budynkiem, a na Bazarze {{haul.pair}} transakcje w każdej rozmowie',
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
            foot: 'Minuta pracy to uderzenia albo rzuty i {{exp.carrySeconds}} s za każdą sztukę odniesioną do domu. W panelu osadnika, na karcie Doświadczenie, każda umiejętność ma swój wiersz: jej procent, a w dymku to, co daje.',
          },
        },
        {
          p: 'W warsztacie każdy wyrób uczy tyle co jedna zwykła praca, a każdy składnik ponad pierwszy dokłada {{exp.furtherInputPct}}% pracy. [[good:water|Woda]] i [[good:honey|Miód]] dokładają po {{exp.selfFilledPct}}%. [[good:sword_long|Długi Miecz]] z trzech składników uczy więc dwa razy tyle co [[good:flour|Mąka]] z jednego. [[job:baker|Piekarz]] uczy się wolniej: wyrób liczy mu się za {{exp.bakerPct}}%, a [[job:brewer|Piwowarowi]] za {{exp.brewerPct}}%. [[job:breeder|Hodowca]] też uczy się wolniej, za {{exp.breederPct}}%: ubite zwierzę liczy się jak wyrób z jednego składnika, a wyhodowane według tego, co na nie zużył. Pojazd uczy z każdym uderzeniem młotka.',
        },
        {
          p: 'Przy zbieraniu drewna, gliny, kamienia i rud oraz przy połowie uczy czas pracy. Wprawa i lepsze narzędzie skracają pracę nad sztuką, więc sztuka uczy mniej, ale minuta pracy tyle samo. [[job:builder|Budowniczego]] uczy każde uderzenie, a kawałek drogi albo palisady tyle samo, co równie długa praca przy budynku.',
        },
        {
          p: 'Nowy zawód otwiera doświadczenie w innym zawodzie, a przy zbieraniu w jednym surowcu: Rolnictwo otwiera [[job:miller|Młynarza]], a Zbieranie - Drewno [[job:joiner|Cieślę]]. Do wymogu liczy się każda sztuka tak samo, bez względu na czas jej pracy. Wymogi są w artykule [[article:trades|Zawody i szkoła]]. Doświadczenie zostaje przy zmianie zawodu.',
        },
        {
          h: 'Pergamin',
        },
        {
          list: [
            'Z [[good:parchment|Pergaminem]] w torbie każda praca zawodu jego właściciela i każda walka liczy się ×{{parchment.factor}}. Musztra za monety i [[building:school|Szkoła]] zostają bez zmian. Przy budowie pojazdów podnosi tylko wydajność, a wymogi liczą się zwykle.',
            'Zużywa się od tego, ile nauczył, a nie od czasu: dokłada tyle, ile daje {{parchment.works}} zwykłych prac, czyli starcza zwykle na pół godziny do ponad godziny pracy. W walce dodaje około {{parchment.fight}} pkt. Komu praca nie da już więcej doświadczenia, temu Pergamin służy jak narzędzie słabsze od Drewnianego i dodaje się do tego, które nosi: +{{parchment.pieces}} sztuki z każdego cyklu w warsztacie, jeszcze jedna sztuka [[good:wheat|Pszenicy]] z {{parchment.fieldPct}}% pól, a uderzenia, rzuty i budowa szybsze o {{parchment.pacePct}}% tempa gołych rąk. Zużywa się wtedy tak samo jak przy nauce. Gdzie narzędzie nic nie daje, jak przy grzybach czy noszeniu towarów, nic nie daje też Pergamin i się nie zużywa. Drugi Pergamin w tej samej torbie czeka, aż pierwszy się zużyje.',
            '[[job:sewer|Krawiec]] robi go z {{parchment.leather}} [[good:leather|Skóry]] już w [[building:work_tailor_00|Zakładzie krawieckim (poziom 1)]], bez doświadczenia, tak jak [[good:shoes|Buty]]. Robi go każda nacja. Przełącznik Pergamin w Asystencie daje go cywilom, żołnierzom i pracownikom, oprócz [[job:scout|Zwiadowców]]. Limit doświadczenia pod przełącznikiem to na początku {{assistant.experienceLimit}}%, czyli dostaje go każdy, komu coś jeszcze daje. Niższy limit pomija pracowników i żołnierzy, którzy go osiągnęli.',
          ],
        },
        {
          h: 'Jak uczą się inne zawody',
        },
        {
          list: [
            '[[job:carrier|Tragarza]] uczy każda dostawa, a {{exp.carrierTrader}} dostaw otwiera [[job:trader|Kupca]].',
            'Zwiadowcę uczy marsz i postawiony drogowskaz, najwyżej jeden na minutę marszu. Kupca uczy droga na trasie, czymkolwiek na niej handluje, a na Bazarze każda transakcja.',
            '[[job:priest|Kapłana]] uczy błogosławieństwo, Oliwa przyniesiona do jego Świątyni i ofiary. Doświadczony dostaje z ofiary więcej łaski, a w [[building:work_pyramid|Piramidzie Seta]] wydobywa z tej samej Oliwy więcej [[good:wrath_of_set|Gniewu Seta]].',
            '[[job:woman|Kobieta]] i dziecko nie zdobywają doświadczenia.',
            'Sadzenie, podlewanie, [[building:school|Szkoła]] i szkolenie w [[building:barracks|Koszarach]] nie dają doświadczenia. Musztra za monety daje doświadczenie w walce: [[article:exp-combat|Doświadczenie w walce]]. Kurs mistrzowski w Szkole Bizantyjczyków przyspiesza naukę zawodu: [[article:trades|Zawody i szkoła]].',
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
          p: '[[good:amulet_strength|Amulet Siły]] dodaje swoją premię do premii z doświadczenia: przy pełnym doświadczeniu cios wręcz ma ×{{combat.fightStrengthFactor}} obrażeń. [[good:amulet_defense|Amulet Obrony]] mnoży się z doświadczeniem: z pełnym doświadczeniem wojownik dostaje ×{{combat.fightDefenseFactor}} obrażeń. Amulety: [[article:draughts|Napoje i amulety]].',
        },
        {
          p: 'Łucznik bez doświadczenia trafia {{aim.basePct}}% strzałów, a od {{aim.noSpreadPoints}} pkt każdy strzał spada w cel. [[article:catapult|Katapulta]] liczy własne trafienia. Szczegóły: [[article:aim|Trafienie i strzelanie]].',
        },
        {
          h: 'Jak je zdobyć',
        },
        {
          list: [
            'Walka: cios wręcz, który zadał obrażenia, daje {{combat.fightMeleePerSecond}} pkt za każdą sekundę zamachu, a strzał {{combat.fightShotPerSecond}} pkt za każdą sekundę naciągania cięciwy. Wolna broń zbiera punkty w tym samym tempie co szybka, a łuk na sekundę daje mniej. Krótki Miecz Wikingów i włócznie Egipcjan tną szybciej, ale każdy ich cios płaci jak za pełny zamach, więc zbierają punkty szybciej.',
            'Ciosy i strzały w budynki, [[article:walls|palisady]] i [[article:vehicles|pojazdy]] dają {{combat.fightStructurePct}}% tego.',
            'Zwierzęta uczą tylko do {{exp.animalFightPoints}} pkt: ciosy i strzały w nie oraz rany, które zadają. Dalej liczy się tylko walka z ludźmi.',
            'Przyjęte ciosy: ranny dostaje {{combat.fightTakenPerSecond}} pkt za każdą sekundę ciosu napastnika, czy to człowiek, zwierzę, wieża czy katapulta.',
            'Musztra: żołnierz, z bronią czy bez, płaci jedną [[good:coin|Monetę]] za {{coinDrill.termSeconds}} s ćwiczeń w twoich [[building:barracks|Koszarach]] i po ich końcu dostaje {{coinDrill.points}} pkt. Zaznacz żołnierzy i kliknij prawym przyciskiem własne Koszary.',
          ],
        },
        {
          p: 'Im więcej punktów, tym wolniej przybywają w walce: przy {{combat.fightGainSamplePoints}} pkt ciosy i strzały, zadane i przyjęte, dają {{combat.fightGainSamplePct}}% swoich punktów, a tuż przed pełnym licznikiem {{combat.fightGainAtFullPct}}%. Musztra zawsze daje pełne {{coinDrill.points}} pkt.',
        },
        {
          p: 'Z [[good:parchment|Pergaminem]] w torbie walka daje ×{{parchment.factor}} punktów, aż Pergamin się zużyje: dodaje ich około {{parchment.fight}}. Musztry nie zmienia.',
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
          p: 'Pięść i każda broń liczą się tak samo, strzały [[job:hunter|Myśliwego]] też. Doświadczenie zostaje po zmianie broni i zawodu. Kto ma {{coinDrill.limit}} pkt lub więcej, już nie ćwiczy, resztę zdobywa w walce. Gdy walka albo nowy rozkaz przerwie musztrę, moneta wraca, a punktów nie ma. Idzie tylu żołnierzy, ile Koszary mają wolnych monet, najpierw najbliżsi; reszta zostaje na miejscu.',
        },
        {
          p: 'W panelu osadnika to wiersz Walka: jego udział w pełnym liczniku w procentach, a w podpowiedzi premie: z bronią do walki wręcz lub gołymi rękami więcej zadawanych obrażeń, z łukiem celność, i o ile mniej obrażeń otrzymuje. Bohaterowi walka nie podnosi doświadczenia, chyba że misja to włącza.',
        },
        {
          p: 'Lepszą broń odkrywa się wyrobem, nie walką. Wymóg podaje karta broni, np. [[good:sword_long|Długi Miecz]]. Kto jaką broń nosi: [[article:equip|Wyposażanie żołnierzy]].',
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
          p: 'Ustawienie lobby "Rozwój zawodów: Wszystkie od początku" znosi wymogi zawodów cywilnych i wyrobów. Zakazy mapy zostają. Cywila w żołnierza zmieniają tylko [[building:barracks|Koszary]], przy każdym ustawieniu; żołnierz albo osadnik, który kiedyś nim był, bierze każdy zawód żołnierski bez wymogów.',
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
          p: 'Wyroby odkrywa się tak samo, np. [[good:furniture|Meble]] wymagają Ciesielstwa: {{exp.furnitureNeed}} razy.',
        },
        {
          p: 'Osadnik, który spełnił wymóg, może objąć zawód od razu. Pozostali muszą przejść kurs w [[building:school|Szkole]] albo zdobyć ten sam wymóg pracą.',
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
            'Uczeń, który wyjdzie jeść albo spać, nie traci postępu. Odwołanie z kursu go kasuje.',
            'Uczeń wysłany do Szkoły w budowie donosi materiał i czeka, aż budowa się skończy.',
            'Ukończony kurs zostaje na stałe, także po zmianie zawodu.',
            'Kurs uczy też tego, co leży po drodze, jeśli osada już to odkryła: wcześniejszych zawodów i tych wyrobów tego samego zawodu, które nie wymagają więcej pracy. Po kursie na [[good:armor_plate|Zbroję Płytową]] Kowal zrobi też [[good:sword_long|Długi Miecz]], ale nie odwrotnie. Im więcej pracy wymaga wyrób, tym dłuższy kurs. Szkoła sama niczego nie odkrywa i nie daje doświadczenia.',
          ],
        },
        {
          h: 'Szkoła Bizantyjczyków',
        },
        {
          p: 'Kto przejdzie Kurs mistrzowski, uczy się swojego zawodu ×{{practice.factor}}, i to na stałe. Prowadzi go tylko Szkoła Bizantyjczyków. Zaznacz pracownika, kliknij Szkołę prawym przyciskiem i wybierz "Kurs mistrzowski". Kurs jest darmowy.',
        },
        {
          list: [
            'Kurs trwa około {{practice.courseSeconds}} s i w każdym zawodzie przechodzi się go raz. Miejsce pracy czeka na pracownika.',
            'Szybciej rośnie samo doświadczenie. Do odkryć liczy się każda wykonana sztuka, tak jak bez kursu. Z [[good:parchment|Pergaminem]] w torbie nauka idzie ×{{practice.withParchment}}.',
            'Kto ma już 100% w każdej umiejętności swojego zawodu, w której pracował, nic na kursie nie zyska. Nie ma go też dla żołnierzy.',
            'Przełącznik Asystenta "Kurs mistrzowski w szkole" posyła tylko tych, którzy wytwarzają towary w budynku: w warsztacie, na Farmie albo w Chatce zielarza, i mają mniej niż {{practice.belowPct}}% doświadczenia w zawodzie. Najpierw idą bezczynni od {{practice.idleSeconds}} s, a pracujących jest na kursie najwyżej {{practice.atOnce}} naraz. {{practice.seatsKeptFree}} miejsce w Szkole zostaje wolne dla twoich rozkazów. Zbieraczy, Tragarzy i innych możesz wysłać sam.',
            'Kto przy włączonym przełączniku nauczył się w Szkole jednego z tych zawodów, od razu zostaje na Kursie mistrzowskim, chyba że czekają na niego twoje rozkazy.',
          ],
        },
        {
          h: 'Czas kursu',
        },
        {
          p: 'Kurs uczy zawodu razem z jednym jego wyrobem. Czas obejmuje obie części, także gdy uczeń zna już zawód.',
        },
        {
          table: {
            head: ['Kursy', 'Czas'],
            rows: [
              ['zawód z podstawowym wyrobem', '{{course.tradeSeconds}} s'],
              [
                '[[job:collector|Zbieracz]] z [[good:iron|Żelazem]] lub [[good:gold|Złotem]]',
                '{{course.oreSeconds}} s',
              ],
              [
                '[[good:armor_leather|Skórzana Zbroja]], [[good:spear_iron|Żelazna Włócznia]], [[good:sword_long|Długi Miecz]], [[good:javelin|Oszczep]], [[good:throwing_axe|Toporek]]',
                '{{course.shortSeconds}} s',
              ],
              ['zawód z większością pozostałych wyrobów', '{{course.commonSeconds}} s'],
              [
                '[[good:potion_heal_big|Mikstura Lecznicza]], [[good:crockery|Naczynia]], [[good:armor_chain|Kolczuga]], [[good:armor_plate|Zbroja Płytowa]]',
                '{{course.healSeconds}} s',
              ],
              [
                '[[good:handcart|Wózek Ręczny]], [[good:crossbow|Kusza]], amulety',
                '{{course.handcartSeconds}} s',
              ],
              ['[[good:oxcart|Zaprzęg]], [[good:caravan|Karawana]]', '{{course.oxcartSeconds}} s'],
              [
                '[[good:ship_small|Statek]], [[good:ship_big|Statek Handlowy]], [[good:catapult|Katapulta]]',
                '{{course.shipSeconds}} s',
              ],
            ],
            num: [1],
          },
        },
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
            'Osadnik, którego zawód budynek zatrudnia, zachowuje ten zawód i zajmuje jego miejsce, także Zbieracz, Myśliwy i Rybak.',
            'Zbieracz, Myśliwy lub Rybak, który spełnia wymóg zawodu rzemieślnika budynku, zostaje jednak rzemieślnikiem.',
            'Osadnik, który nie spełnia wymogu tego zawodu, zajmuje w budynku wolne miejsce Tragarza, jeśli jest.',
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

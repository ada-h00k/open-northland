import type { ArticleGroup } from '../article.js';

export const MILITARY: ArticleGroup = {
  group: 'Wojsko',
  items: [
    {
      id: 'damage',
      name: 'Kalkulator obrażeń',
      lead: 'Człowiek ma {{health.human}} zdrowia. Tabela pokazuje, ile zabiera jeden cios.',
      blocks: [
        {
          data: 'matrix',
        },
        {
          figure: {
            id: 'direction',
            caption: 'Skąd pada cios',
          },
        },
        {
          h: 'Co zmienia obrażenia',
        },
        {
          table: {
            head: ['Mnożnik', 'Wartość'],
            rows: [
              [
                '[[article:exp-combat|Doświadczenie w walce]] atakującego (tylko wręcz)',
                'do ×{{combat.fightCapFactor}}',
              ],
              ['[[article:exp-combat|Doświadczenie w walce]] celu', 'do ×{{combat.fightTakenFactor}}'],
              ['Cios w bok z tyłu', '×{{combat.backSideFactor}}'],
              ['Cios od tyłu', '×{{combat.behindFactor}}'],
            ],
            foot: 'Cios z przodu i w bok z przodu nie zmienia obrażeń. Amulety Siły, Precyzji i Obrony: [[article:draughts|Napoje i amulety]].',
          },
        },
        {
          list: [
            'Doświadczenie atakującego nie wzmacnia strzał, kamieni ani ciosów w pojazdy i palisady. Doświadczenie celu zmniejsza każdy cios i strzał w człowieka.',
            'Kierunek ciosu liczy się przy ludziach i potworach, Amulet Obrony tylko przy ludziach. Przy strzale kierunek liczy się od miejsca, z którego strzelano.',
            'Żołnierz z [[good:sword_short|Krótkim Mieczem]] nosi tarczę, tylko saraceński jej nie ma. Cios z przodu i z boków zabiera mu {{combat.shieldTakenPct}}% zwykłych obrażeń, a {{combat.shieldPct}}% strzał z tych stron, także z budynków, tarcza zatrzymuje.',
            'Tarcza nie chroni pleców i nie zatrzymuje kamienia z Katapulty. Zatrzymana strzała nie zadaje obrażeń i nikomu nie daje doświadczenia.',
            'Katapulta nie może mieć Amuletu Siły.',
            'Palisada dostaje obrażenia z kolumny Budynek: [[article:walls|Palisady i bramy]].',
            'Dziecka nie da się zranić.',
          ],
        },
        {
          h: 'Broń nacji',
        },
        {
          p: 'Tabela liczy broń nacji, której herb wybierzesz u góry okna. Czym różnią się broń i żołnierze nacji, pokazuje [[article:nations|Porównanie nacji]]. Bohaterowie mają własne wartości.',
        },
        {
          h: 'Zwierzęta i potwory',
        },
        {
          list: [
            'Kolumna Zwierzę dotyczy dzikich zwierząt, a kolumna Potwór wężołaków i wilkołaków.',
            'Potwór nie nosi zbroi ani amuletu i nie ma doświadczenia w walce.',
            'Smok nie ma skóry, więc dostaje obrażenia z kolumny Bez pancerza. Ma {{dragon.hitpoints}} zdrowia. Nikt go nie szkoli, stoi tylko tam, gdzie postawi go mapa.',
          ],
        },
        {
          h: 'Pancerze',
        },
        {
          data: 'armour',
        },
        {
          p: 'Ciężka broń i pancerz spowalniają chód: [[article:walking|Szybkość chodu]].',
        },
      ],
      see: [
        'article:exp-combat',
        'article:aim',
        'article:walking',
        'good:spear_iron',
        'good:sword_long',
        'good:armor_chain',
        'good:armor_plate',
      ],
    },
    {
      id: 'equip',
      name: 'Wyposażanie żołnierzy',
      lead: 'Wojsko uzbrajasz licznikami w oknie Asystenta. Pojedynczemu osadnikowi zmieniasz wyposażenie w jego panelu.',
      blocks: [
        {
          p: 'Liczniki wojska i pobór do Koszar opisuje [[article:assistant|Asystent]].',
        },
        {
          h: 'Paski Broń i Zbroja',
        },
        {
          p: 'Każdy rodzaj żołnierza ma własne paski. Żołnierz bierze pierwszą od lewej rzecz, która jest w magazynie, a przekreślone pomija. Na początku najmocniejsze rzeczy stoją po lewej. Kliknięcie przekreśla rzecz, a przeciągnięcie zmienia kolejność.',
        },
        {
          list: [
            'Gdy nie ma broni, żołnierz czeka, a okno pokazuje "czeka na broń".',
            'Gdy nie ma zbroi, idzie bez niej i później założy ją tylko na twój rozkaz.',
          ],
        },
        {
          h: 'Rekrut po szkoleniu',
        },
        {
          table: {
            head: ['Koszary mają', 'Rekrut'],
            rows: [
              ['Broń i zbroję', 'Wychodzi w pełnym wyposażeniu'],
              ['Tylko broń albo tylko zbroję', 'Bierze to, co jest, a po resztę idzie do magazynu'],
              ['Nic', 'Idzie po broń, potem po zbroję'],
            ],
            foot: 'Gdy lepsza rzecz z paska leży w magazynie w zasięgu, rekrut idzie po nią zamiast brać gorszą z Koszar.',
          },
        },
        {
          h: 'Punkt zbiórki',
        },
        {
          list: [
            'W panelu [[building:barracks|Koszar]] możesz wbić flagę zbiórki albo kliknąć prawym na ziemi, gdy zaznaczone są same Koszary.',
            'Żołnierze wyszkoleni potem w tych Koszarach idą do flagi i każdy zajmuje własne miejsce w szeregach wokół niej jako swój posterunek. Rekrut, który najpierw idzie po broń, kończy tę drogę przy fladze.',
            'Bez flagi nowi żołnierze zostają przy drzwiach Koszar.',
          ],
        },
        {
          h: 'Co trzymają Koszary',
        },
        {
          table: {
            head: ['Towar', 'Ile sztuk'],
            rows: [
              [
                'Każda broń, zbroja, [[good:shoes|Buty]], [[good:mead|Miód Pitny]], [[good:spice|Przyprawy]], każda mikstura i amulet',
                '{{barracks.gearStock}}',
              ],
              ['Żywność', '{{barracks.foodStock}}'],
              ['[[good:coin|Moneta]]', '{{barracks.coinStock}}'],
            ],
            num: [1],
            foot: 'Towar, któremu nadasz priorytet, Tragarze Koszar sami przywożą z magazynów: [[article:hauling|Tragarze i magazyny]].',
          },
        },
        {
          h: 'Zmiana ręczna',
        },
        {
          table: {
            head: ['Kto', 'Może zmienić'],
            rows: [
              ['Żołnierz', 'Broń, Zbroja, Buty, Ekwipunek'],
              ['Mężczyzna z zawodem', 'Narzędzia, Buty, Ekwipunek'],
              ['Bohater', 'Tylko Torba: [[article:heroes|Bohaterowie]]'],
              ['Kobieta, dziecko', 'Nic'],
            ],
          },
        },
        {
          list: [
            'Nowa broń od razu zmienia rodzaj żołnierza. Po zdjęciu broni zostaje zwykłym [[job:soldier_unarmed|Żołnierzem]].',
            'Używany przedmiot zachowuje zużycie. Wymieniony albo zdjęty wraca do magazynu, a gdy właściciel zginie, leży na ziemi. Jeśli zostało go mniej niż {{gear.keptPct}}%, przepada.',
            'W magazynie i na ziemi używane sztuki jednego towaru łączą się: z dwóch znoszonych par Butów może powstać jedna nowa. Reszta zostaje jako znoszona para, a przepada, gdy jest jej mniej niż {{gear.keptPct}}%.',
            'U osadnika tak samo: używana sztuka, po którą pójdzie, dopełnia tę, którą już ma. Dwie Mikstury po połowie dają jedną pełną i zajmują jedno miejsce.',
            'Osadnicy biorą najpierw całe sztuki, a warsztaty, budowa i handel używają tylko całych.',
            'Broń, pancerz i amulety się nie zużywają i zawsze wracają do magazynu.',
          ],
        },
        {
          h: 'Kto może nosić lepszą broń',
        },
        {
          p: 'Każdy żołnierz może nosić każdą broń, bez względu na doświadczenie. Doświadczenia wymaga dopiero jej wykonanie: [[good:spear_iron|Żelazną Włócznię]] i [[good:sword_long|Długi Miecz]] zrobi tylko doświadczony [[job:smith|Kowal]], a [[good:bow_long|Długi Łuk]] doświadczony [[job:armorer|Płatnerz]]. [[good:crossbow|Kusza]] wymaga jeszcze więcej doświadczenia i robią ją tylko Frankowie. Ile go potrzeba, podaje karta każdej z tych broni.',
        },
      ],
      see: [
        'article:damage',
        'article:assistant',
        'article:exp-combat',
        'article:hauling',
        'building:barracks',
      ],
    },
    {
      id: 'aim',
      name: 'Trafienie i strzelanie',
      lead: 'Cios wręcz chybia tylko wtedy, gdy cel zdążył odejść dalej niż {{aim.meleeFollow}} hexy poza zasięg broni. Łucznik strzela tym celniej, im więcej razy już trafił.',
      blocks: [
        {
          h: 'Broń dystansowa',
        },
        {
          table: {
            head: ['Broń', 'Zasięg zwykły', 'Zasięg na wieży', 'Staje do strzału w odległości'],
            rows: [
              [
                '[[good:bow_short|Krótki Łuk]]',
                '{{shortBow.min}}-{{shortBow.max}}',
                '0-{{shortBow.towerMax}}',
                '{{shortBow.min}}-{{shortBow.standoff}}',
              ],
              [
                '[[good:bow_long|Długi Łuk]]',
                '{{longBow.min}}-{{longBow.max}}',
                '0-{{longBow.towerMax}}',
                '{{longBow.min}}-{{longBow.standoff}}',
              ],
              [
                '[[good:crossbow|Kusza]]',
                '{{crossbow.min}}-{{crossbow.max}}',
                '0-{{crossbow.towerMax}}',
                '{{crossbow.min}}-{{crossbow.standoff}}',
              ],
              [
                '[[job:heroine_bow_xena|Cyra]]',
                '{{heroBow.min}}-{{heroBow.max}}',
                '-',
                '{{heroBow.min}}-{{heroBow.standoff}}',
              ],
            ],
            num: [1, 2, 3],
            foot: 'Zasięg w hexach. Łucznik, który idzie do celu, staje trochę bliżej, niż sięga, żeby cel nie uciekł mu z zasięgu. Do celu bliżej niż dolna granica zasięgu nie strzela, chyba że stoi na wieży. Tempo strzałów, także Łuku myśliwego i Katapulty, pokazuje tabela w [[article:damage|Kalkulator obrażeń]].',
          },
        },
        {
          h: 'Celność',
        },
        {
          table: {
            head: ['Punkty', 'Szansa na celny strzał'],
            rows: [
              ['0', '{{aim.basePct}}%'],
              ['50', '{{aim.samplePct}}%'],
              ['{{aim.noSpreadPoints}}+', 'Zawsze w cel'],
            ],
            num: [0, 1],
            foot: 'Każdy punkt [[article:exp-combat|doświadczenia w walce]] dodaje 1%, także punkty z musztry i z walki inną bronią.',
          },
        },
        {
          list: [
            'Kusza dodaje {{crossbow.aimPct}} pkt proc.',
            'Zmęczonemu strzelcowi szansa spada o {{fatigue.tiredAimPct}} pkt proc., a temu bez Wytrzymałości o {{fatigue.spentAimPct}}: [[article:needs|Potrzeby]].',
            'Bohater zawsze trafia.',
            '[[article:catapult|Katapulta]] liczy własne trafienia, ale według tej samej tabeli.',
          ],
        },
        {
          h: 'Rozrzut niecelnej strzały',
        },
        {
          list: [
            'Niecelna strzała spada niedaleko celu: z [[good:bow_short|Krótkiego Łuku]] do {{aim.spreadShort}} hexów, z [[good:bow_long|Długiego Łuku]] do {{aim.spreadLong}}, z [[good:crossbow|Kuszy]] do {{aim.spreadCrossbow}}, z Długiego Łuku na wieży do {{aim.spreadTower}}. Rozrzut rośnie z odległością.',
            'Niecelna strzała może zranić innego wroga tam, gdzie spadnie.',
            'Gdy cel zginie, zanim łucznik wypuści strzałę, strzała i tak leci tam, gdzie padł, i może tam zranić innego wroga. Taka strzała nie zużywa [[good:greek_fire|Ognia Greckiego]] ani [[good:poison|Trucizny]].',
            'Strzała nie rani swoich, sojuszników ani neutralnych.',
            'Łucznik bierze poprawkę na ruch wroga, a budynek strzela tam, gdzie wróg jest w chwili strzału.',
            '[[article:pyramid|Burza piaskowa]] znosi z celu część strzał, nawet strzelca, który zawsze trafia.',
          ],
        },
        {
          h: 'Kusza',
        },
        {
          list: [
            '[[good:crossbow|Kuszę]] wytwarzają tylko Frankowie. Ich [[job:armorer|Płatnerz]] robi ją w [[building:work_armory_01|Warsztacie płatnerskim 2]] z {{crossbow.wood}} [[good:wood|Drewna]] i {{crossbow.iron}} [[good:iron|Żelaza]] i potrzebuje do niej więcej doświadczenia niż do Długiego Łuku. Zdobytą Kuszę może nosić i magazynować każda nacja.',
            'Bije mocno, ale rzadko: co {{crossbow.seconds}} s, a Długi Łuk co {{longBow.seconds}} s. Kusznik chodzi z naładowaną Kuszą, więc pierwszy bełt wypuszcza, gdy tylko wyceluje. Potem ładuje ją przez {{crossbow.reloadSeconds}} s: stoi wtedy bezbronny, a na rozkaz marszu ruszy dopiero, gdy skończy.',
            'Najlepiej sprawdza się przeciw stalowym zbrojom. Wrogowi w [[good:armor_chain|Kolczudze]] bełt zabiera {{crossbow.chainDamage}} zdrowia, a strzała z Długiego Łuku {{longBow.chainDamage}}, wrogowi bez zbroi {{crossbow.damage}} i {{longBow.damage}}. Bełt leci szybciej niż strzała i prawie prosto.',
            'Poza tym bełt działa jak strzała. Może chybić, płonie od [[good:greek_fire|Ognia Greckiego]] i zatruwa, gdy Kusznik nosi [[good:poison|Truciznę]]. Chronią przed nim tarcza, blok strzał Franków i [[good:potion_agility|Mikstura Rozmycia]].',
          ],
        },
        { h: 'Oszczep i Toporek' },
        {
          p: '[[good:javelin|Oszczep]] i [[good:throwing_axe|Toporek]] nosi się w torbie. Żołnierz albo bohater, który podchodzi do wroga, zatrzymuje się przed nim, rzuca i dopiero potem rusza do walki wręcz.',
        },
        {
          table: {
            head: ['Cecha', 'Oszczep', 'Toporek'],
            rows: [
              ['Kto wytwarza', '[[job:smith|Kowal]] Saracenów', '[[job:smith|Kowal]] Wikingów'],
              [
                'Koszt',
                '[[good:wood|Drewno]] ×{{javelin.wood}}, [[good:iron|Żelazo]] ×{{javelin.iron}}',
                '[[good:wood|Drewno]] ×{{throwingAxe.wood}}, [[good:iron|Żelazo]] ×{{throwingAxe.iron}}',
              ],
              [
                'Odległość rzutu, hexy',
                '{{javelin.min}}-{{javelin.max}}',
                '{{throwingAxe.min}}-{{throwingAxe.max}}',
              ],
              ['Obrażenia wroga bez zbroi', '{{javelin.damage}}', '{{throwingAxe.damage}}'],
              ['Liczba rzutów', '{{javelin.throws}}', '{{throwingAxe.throws}}'],
              ['Przerwa między rzutami', '{{javelin.cooldown}} s', '{{throwingAxe.cooldown}} s'],
              ['Dodatkowo', '-', 'Ogłusza na {{throwingAxe.stun}} s'],
            ],
            foot: 'Przez zbroję rzut zabiera mniej. Zdobyty Oszczep lub Toporek może nosić, rzucać i magazynować każda nacja.',
          },
        },
        {
          list: [
            'Rzut zawsze trafia, także w [[article:pyramid|Burzy piaskowej]], chyba że cel wcześniej zginie albo schowa się w budynku. Nie chroni przed nim tarcza, blok strzał Franków ani [[good:potion_agility|Mikstura Rozmycia]].',
            'Rzuca się w ludzi i zwierzęta, nigdy w budynki, palisady ani pojazdy. Żołnierz na wieży nie rzuca.',
            'Rzut zatruwa, gdy rzucający nosi [[good:poison|Truciznę]]. [[good:greek_fire|Ogień Grecki]] na niego nie działa i się nie zużywa. Nie daje doświadczenia w walce.',
            'Kto nosi i Oszczep, i Toporek, czeka na każdy z nich osobno.',
            'Łucznik strzela zamiast rzucać, gdy jego łuk sięga wroga. [[good:bow_short|Krótki Łuk]] strzela także z bliska, więc łucznik z nim nie rzuci nigdy.',
            'Ogłuszony człowiek albo zwierzę nie chodzi i nie walczy, a rzucający się zbliża. Kto uciekał albo szedł na rozkaz, rusza potem dalej. Zamrożonego Toporek nie ogłusza.',
            'Następne trafienie liczy ogłuszenie od nowa, ale przerwa między rzutami jest dłuższa, więc jeden rzucający nikogo nie utrzyma bez końca.',
            'Przełączniki Oszczepy i Toporki u Asystenta dają po jednej sztuce każdemu żołnierzowi z mieczem lub włócznią. Łucznicy i Kusznicy dostają je dopiero, gdy włączysz ich broń na liście pod przełącznikiem.',
          ],
        },
        {
          h: 'Posterunek na wieży',
        },
        {
          list: [
            'Łucznika na posterunku nie da się trafić. Wróg może strzelać tylko do wieży.',
            'Zasięg na wieży liczy się od najbliższej ściany wieży. Na wieży każdy łuk sięga co najmniej tak daleko, jak najdalej strzelający łuk na ziemi.',
            'Na wieży łucznik strzela {{tower.paceTimes}} razy szybciej niż na ziemi. Przy tym samym doświadczeniu zadaje kilka razy więcej obrażeń niż cywil schowany w środku. Na posterunku łucznik zdobywa doświadczenie i głodnieje tak samo szybko jak na ziemi.',
          ],
        },
      ],
      see: [
        'article:exp-combat',
        'article:defence',
        'building:tower_00',
        'building:tower_01',
        'building:tower_02',
        'building:tower',
      ],
    },
    {
      id: 'stances',
      name: 'Postawy',
      lead: 'Postawa mówi, czy żołnierz sam szuka wroga i jak daleko za nim idzie. Nowy żołnierz i bohater stoją w Obronie.',
      blocks: [
        {
          figure: {
            id: 'leash',
            caption: 'Jak daleko goni',
          },
        },
        {
          table: {
            head: ['Postawa', 'Szuka wroga', 'Promień', 'Rezygnuje, gdy', 'Gdy go uderzą'],
            rows: [
              [
                'Atak',
                'Wokół siebie',
                '{{stance.search}} albo zasięg broni, jeśli dłuższy',
                'Cel zginie albo nie da się do niego dojść',
                'Idzie na napastnika',
              ],
              [
                'Obrona',
                'Wokół miejsca postoju',
                '{{stance.search}} albo zasięg broni, jeśli dłuższy',
                'Cel odejdzie dalej niż {{stance.defendLeash}} od miejsca postoju',
                'Idzie na napastnika',
              ],
              [
                'Ignorowanie',
                'Tylko w zasięgu broni, nie podchodzi',
                'Zasięg broni',
                'Cel odejdzie dalej niż {{stance.ignoreLeash}} od miejsca postoju',
                'Zostaje na miejscu',
              ],
              [
                'Wstrzymanie',
                'Nikogo nie szuka',
                'Brak',
                'Sam nie zaczyna walki',
                'Zostaje na miejscu i nie oddaje',
              ],
            ],
            foot: 'Odległości w hexach. Miejsce postoju to miejsce, w którym żołnierz stał, gdy zmieniłeś postawę. Rozkaz ruchu albo ataku ustawia je na nowo.',
          },
        },
        {
          list: [
            'Żołnierz w Ataku wraca do miejsca postoju, gdy skończy walkę dalej niż {{stance.attackReturn}} hexów od niego.',
            'Żołnierz wypatrzy wroga także we [[article:fog|mgle]].',
            'Rozkaz ataku działa w każdej postawie.',
            'Łucznik na posterunku strzela do wszystkiego, co ma w zasięgu, w każdej postawie oprócz Wstrzymania.',
            'Wstrzymanie przydaje się w zasadzce: nikt się nie zdradzi przed twoim rozkazem.',
            'Po zwykłym rozkazie ruchu żołnierz idzie dalej, nawet gdy ktoś go bije. Po rozkazie "Atakuj po drodze" staje do walki z napastnikiem.',
          ],
        },
        {
          h: 'Kogo atakuje najpierw',
        },
        {
          p: 'Żołnierz najpierw bije tych, którzy mogą oddać: żołnierzy, bohaterów, katapulty, wieże i strzelające budynki. Cywilów, pozostałe budynki i nieuzbrojone pojazdy zostawia na później.',
        },
        {
          p: 'Palisady ani Muru obronnego żołnierz sam nie atakuje: [[article:walls|Palisady i bramy]].',
        },
        {
          h: 'Kto reaguje na cios',
        },
        {
          table: {
            head: ['Kto', 'Odległość od rannego', 'Co robi'],
            rows: [
              ['Żołnierze i bohaterowie w Ataku lub Obronie', '{{stance.soldierAlarm}}', 'Idą na napastnika'],
              ['Żołnierze i bohaterowie w Ignorowaniu', '-', 'Biją tylko to, co w zasięgu broni'],
              [
                'Cywile i Zwiadowcy',
                '{{stance.peopleAlarm}}',
                'Uciekają {{stance.fleeMin}}-{{stance.fleeMax}} hexów i wracają do pracy',
              ],
            ],
            num: [1],
            foot: 'Odległość w hexach. Alarmuje tylko cios w człowieka, nie w budynek ani zwierzę.',
          },
        },
        {
          h: 'Cywile',
        },
        {
          list: [
            'Cywil nie walczy. Postawę ustawiasz tylko żołnierzom i bohaterom.',
            'Cywil nie ucieka na sam widok wroga.',
            'Uciekając, cywil rzuca niesiony towar, a Tragarz zostawia wózek.',
          ],
        },
        {
          h: 'Przełącznik "Jedzenie i sen"',
        },
        {
          list: [
            'Przy "Zabronione" żołnierz sam nie idzie jeść, spać ani się modlić i nie je z zapasu wieży. Głód nie przerywa mu długiego rozkazu.',
            'Po jedzenie i Miód Pitny z torby sięga tylko wtedy, gdy w pobliżu nie ma wroga.',
            'Miód Pitny tylko spowalnia głód. Żołnierz bez mikstur i jedzenia w torbie w końcu zacznie głodować. Pomoże rozkaz Jedz albo powrót na "Dozwolone".',
            'Mikstury, amulety i rozkazy Jedz, Śpij, Módl się działają przy obu ustawieniach.',
            'W menu rozkazów te ustawienia nazywają się "Zezwól na przerwy" i "Bez przerw na potrzeby".',
          ],
        },
        {
          h: 'Odpoczynek blisko walki',
        },
        {
          table: {
            head: ['Co jest blisko', 'Hexów', 'Żołnierz'],
            rows: [
              ['Walka', 'do {{alert.restClearance}}', 'Nie śpi, nie modli się i nie rozmawia'],
              ['Wrogi żołnierz w Ataku lub Obronie, widoczny na mapie', 'do {{alert.standTo}}', 'Tak samo'],
            ],
            foot: 'Jeść idzie dopiero, gdy Energia spadnie do {{need.criticalPct}}%. W Ignorowaniu żołnierz odpoczywa normalnie.',
          },
        },
      ],
      see: ['article:defence', 'article:aim', 'article:fog', 'article:needs'],
    },
    {
      id: 'heroes',
      name: 'Bohaterowie',
      lead: 'Bohater przychodzi z mapy. Nie da się go wyszkolić ani zmienić mu zawodu.',
      blocks: [
        {
          table: {
            head: ['Cecha', 'Żołnierz', 'Bohater'],
            rows: [
              ['Zasięg wzroku w hexach', '{{vision.soldier}}', '{{vision.hero}}'],
              ['Celność łuku', 'Rośnie z doświadczeniem w walce', 'Zawsze celny'],
              ['Doświadczenie w walce', 'Rośnie', 'Rośnie tylko, gdy pozwala na to misja'],
              ['Jedzenie i sen', 'Potrzebuje', 'Nie potrzebuje'],
              ['Broń, pancerz, Buty', 'Można zmienić, Buty się zużywają', 'Stałe, Buty się nie zużywają'],
              ['Ciężar wyposażenia', 'Spowalnia', 'Nie spowalnia'],
              ['Dom i miejsce pracy', 'Może mieć', 'Nie ma'],
              ['Magiczna skrzynia', 'Nie otwiera', 'Otwiera'],
            ],
          },
        },
        {
          h: 'Broń bohaterów',
        },
        {
          table: {
            head: ['Bohater', 'Broń', 'Pancerz'],
            rows: [
              ['[[job:hero_spear_siegfried|Sigurd]]', 'Włócznia', '[[good:armor_plate|Zbroja Płytowa]]'],
              ['[[job:hero_sword_bjarni|Bjarni]]', 'Miecz', '[[good:armor_chain|Kolczuga]]'],
              ['[[job:hero_saber_hatschi|Hatchie]]', 'Szabla', '[[good:armor_chain|Kolczuga]]'],
              ['[[job:heroine_bow_xena|Cyra]]', 'Łuk', '[[good:armor_leather|Skórzana Zbroja]]'],
            ],
            foot: 'Zasięg, tempo ciosów i obrażenia pokazuje tabela w [[article:damage|Kalkulator obrażeń]] po włączeniu Bohaterów. Bohaterowie innej nacji walczą trochę inaczej: wybierz jej herb u góry okna.',
          },
        },
        {
          h: 'Torba',
        },
        { data: 'heroBag' },
      ],
      see: ['article:damage', 'article:chests', 'article:fog', 'article:exp-combat'],
    },
    {
      id: 'defence',
      name: 'Wieże i alarm',
      lead: 'Budynek na alarmie sam strzela do wrogów. Każda osoba schowana w środku dodaje {{shelter.shotsPerSeat}} strzału na sekundę.',
      blocks: [
        {
          h: 'Alarm',
        },
        {
          list: [
            '"Bij na alarm" działa na jeden budynek, "Cała osada" na wszystkie budynki obronne.',
            'Alarm włączasz sam, atak na osadę go nie włącza.',
            'Alarm nie wyłącza się sam. Trwa, dopóki nie klikniesz "Odwołaj alarm" albo budynek nie zostanie zniszczony.',
          ],
        },
        {
          h: 'Kto się chowa',
        },
        {
          list: [
            'Cywile, kobiety i dzieci biegną do najbliższego budynku z wolnym miejscem, do którego mogą dojść.',
            'Żołnierze, bohaterowie i [[job:scout|Zwiadowca]] zostają na zewnątrz.',
            'Kto nie znajdzie miejsca, pracuje dalej.',
            'Na alarm osadnik przerywa jedzenie i sen. W środku nie pracuje i je to, co ma przy sobie, albo z zapasu budynku.',
            'Schowanego osadnika nie da się zaatakować.',
            'Gdy budynek zostanie zniszczony, schowani wychodzą.',
          ],
        },
        {
          h: 'Budynki obronne',
        },
        {
          table: {
            head: ['Budynek', 'Miejsca', 'Strzały na sekundę'],
            rows: [
              ['[[building:headquarters|Kwatera główna]]', '{{shelter.hq}}', '{{shelter.hqShots}}'],
              [
                '[[building:tower_02|Wieża obronna 3]] (Bizantyjczycy)',
                '{{shelter.tower3}}',
                '{{shelter.tower3Shots}}',
              ],
              ['[[building:tower_01|Wieża obronna 2]]', '{{shelter.tower2}}', '{{shelter.tower2Shots}}'],
              ['[[building:tower|Wieża]] (Saraceni)', '{{shelter.tower}}', '{{shelter.towerShots}}'],
              ['[[building:tower_00|Wieża obronna 1]]', '{{shelter.tower1}}', '{{shelter.tower1Shots}}'],
              ['[[building:barracks|Koszary]]', '{{shelter.barracks}}', '{{shelter.barracksShots}}'],
            ],
            num: [1, 2],
            foot: 'Strzały na sekundę przy pełnym budynku. Posterunki łuczników, które pokazuje karta wieży, nie zajmują miejsc dla schowanych. Łucznik zatrudniony w wieży strzela sam, bez alarmu: [[article:aim|Trafienie i strzelanie]].',
          },
        },
        {
          h: 'Strzały z budynku',
        },
        {
          p: 'Ile zabiera jedna strzała, pokazuje wiersz "Strzały z budynku" w tabeli [[article:damage|Kalkulator obrażeń]].',
        },
        {
          list: [
            'Budynek strzela na {{shelter.range}} hexów od najbliższej ściany, także do wroga pod samymi murami.',
            'Budynek strzela także do wroga we mgle.',
            'Strzały nic nie kosztują.',
            'Najpierw strzela do żołnierzy i bohaterów, do cywilów na samym końcu.',
          ],
        },
        {
          h: 'Doświadczenie obronne',
        },
        {
          list: [
            'Każda strzała z budynku ma swojego strzelca wśród schowanych. Bez doświadczenia {{aim.basePct}}% jego strzał leci prosto w cel. Każdy punkt doświadczenia obronnego dodaje 1%, a przy pełnych {{defence.capPoints}} pkt jest to {{defence.capPct}}%.',
            'Wróg blisko środka budynku obrywa od każdej strzały. Dalej liczy się celność, także przy skrajnych murach dużego budynku.',
            'Strzała, która kogoś zrani, daje strzelcowi {{defence.arrowPoints}} pkt, a w budynek, [[article:walls|palisadę]] albo [[article:vehicles|pojazd]] {{combat.fightStructurePct}}% tego. Im więcej punktów, tym wolniej przybywają. Z [[good:parchment|Pergaminem]] w torbie strzelec zdobywa ×{{parchment.factor}}.',
            'Kto ma więcej [[article:exp-combat|doświadczenia w walce]], na przykład [[job:hunter|Myśliwy]] albo były żołnierz, celuje nim.',
            'Doświadczenie obronne pokazuje okno osadnika w wierszu "Obrona". Nie zamienia się w doświadczenie w walce.',
            'Zmęczenie nie psuje celności schowanych.',
          ],
        },
        {
          p: '[[tribe:1|Wikingowie]] zdobywają doświadczenie obronne {{nation.viking.fightXpFactor}} raza szybciej niż inne nacje.',
          when: 'nation.viking.fightXpFactor',
        },
        {
          h: 'Zapas wieży',
        },
        {
          table: {
            head: ['Wieża', 'Mieści Miodu Pitnego', 'Mieści Żywności', 'Mieści każdej broni'],
            rows: [
              [
                '[[building:tower_00|Wieża obronna 1]]',
                '{{tower1.mead}}',
                '{{tower1.food}}',
                '{{tower1.weapon}}',
              ],
              [
                '[[building:tower_01|Wieża obronna 2]]',
                '{{tower2.mead}}',
                '{{tower2.food}}',
                '{{tower2.weapon}}',
              ],
              [
                '[[building:tower_02|Wieża obronna 3]] (Bizantyjczycy)',
                '{{tower3.mead}}',
                '{{tower3.food}}',
                '{{tower3.weapon}}',
              ],
              ['[[building:tower|Wieża]] (Saraceni)', '{{tower.mead}}', '{{tower.food}}', '{{tower.weapon}}'],
            ],
            num: [1, 2, 3],
            foot: 'Posterunki i miejsca Tragarzy pokazuje karta wieży. Wieża mieści tyle samo [[good:spice|Przypraw]], co Miodu Pitnego.',
          },
        },
        {
          h: 'Wieże',
        },
        {
          data: 'towers',
        },
        {
          h: 'Załoga wieży',
        },
        {
          list: [
            'Posterunki są wspólne dla wszystkich łuczników: wejdzie na nie [[job:soldier_bow_short|Łucznik z krót. łukiem]], [[job:soldier_bow_long|Łucznik z dł. łukiem]] i [[job:soldier_crossbow|Kusznik]], w dowolnym składzie. Przydzielasz go tak jak do miejsca pracy.',
            'Łucznik na posterunku może zamienić łuk na inny łuk albo na Kuszę. Traci posterunek, gdy weźmie miecz lub włócznię.',
            'Załoga je z zapasu wieży i śpi na posterunku. Schodzi po jedzenie dopiero, gdy zapas się skończy.',
            'Asystent wysyła łuczników z wieży tylko po [[good:mead|Miód Pitny]], [[good:spice|Przyprawy]] i [[good:greek_fire|Ogień Grecki]], a po ogień po jednym z każdej wieży. Inne wyposażenie zlecasz im ręcznie.',
            'Przycisk "Wyprowadź załogę" wyprowadza łuczników z wieży i zaznacza ich, żebyś od razu mógł wydać im rozkaz. Rozkaz ruchu też zdejmuje łucznika z posterunku.',
          ],
        },
      ],
      see: [
        'article:aim',
        'article:stances',
        'building:tower_00',
        'building:tower_01',
        'building:tower_02',
        'building:tower',
        'building:headquarters',
        'building:barracks',
        'article:equip',
      ],
    },
    {
      id: 'walls',
      name: 'Palisady i bramy',
      lead: 'Palisada dostaje pełne obrażenia z kolumny Budynek. Rani ją każdy cios i strzał, który rani budynek.',
      blocks: [
        {
          table: {
            head: ['Element', 'Zdrowie', 'Naprawa za uderzenie', 'Koszt'],
            rows: [
              ['Odcinek palisady', '{{wall.segmentHp}}', '{{wall.segmentRepair}}', '1 [[good:wood|Drewno]]'],
              ['Brama', '{{wall.gateHp}}', '{{wall.gateRepair}}', 'Darmowa, powstaje z odcinków'],
            ],
            num: [1, 2],
            foot: 'Naprawa nic nie kosztuje. Jeden odcinek naprawia naraz tylko jeden Budowniczy.',
          },
        },
        {
          h: 'Budowa bramy',
        },
        {
          list: [
            'Brama zajmuje {{wall.gateSegments}} twoich gotowych odcinków w prostej linii. Każdy musi mieć co najmniej {{wall.gateMinHealthPct}}% zdrowia i stać na równym terenie, a w przejściu nikt nie może stać.',
            'Brama staje od razu, zamknięta i z pełnym zdrowiem, nawet jeśli odcinki były uszkodzone.',
          ],
        },
        {
          h: 'Tryby bramy',
        },
        {
          table: {
            head: ['Tryb', 'Działanie'],
            rows: [
              ['Otwórz', 'Przechodzi każdy, także wróg'],
              ['Zamknij', 'Nikt nie przechodzi, także swoi'],
              [
                'Automatyczny',
                'Otwarta. Zamyka się, gdy wróg podejdzie na {{wall.gateEnemyNear}} hexów, i otwiera, gdy odejdzie',
              ],
            ],
            foot: 'Bramę zamyka każdy człowiek i pojazd gracza, z którym jesteś w stanie wojny, także cywil. Zwierzęta nie.',
          },
        },
        {
          list: ['Brama zamyka się dopiero, gdy nikt nie stoi w przejściu.'],
        },
        {
          h: 'Jak szybko pada palisada',
        },
        {
          table: {
            head: [
              'Broń',
              'Zdrowia za cios',
              'Z Amuletem Siły',
              'Ciosów na odcinek',
              'Ciosów na bramę',
              'Czas na odcinek',
            ],
            rows: [
              [
                '[[building:catapult|Katapulta]]',
                '{{wall.catapult.blow}}',
                '-',
                '{{wall.catapult.segmentHits}}',
                '{{wall.catapult.gateHits}}',
                '{{wall.catapult.segmentSeconds}}',
              ],
              [
                'Bohater wręcz',
                '{{wall.hero.blow}}',
                '{{wall.hero.strongBlow}}',
                '{{wall.hero.segmentHits}}',
                '{{wall.hero.gateHits}}',
                '{{wall.hero.segmentSeconds}}',
              ],
              [
                '[[good:spear_iron|Żelazna Włócznia]]',
                '{{wall.ironSpear.blow}}',
                '{{wall.ironSpear.strongBlow}}',
                '{{wall.ironSpear.segmentHits}}',
                '{{wall.ironSpear.gateHits}}',
                '{{wall.ironSpear.segmentSeconds}}',
              ],
              [
                '[[good:sword_long|Długi Miecz]]',
                '{{wall.longSword.blow}}',
                '{{wall.longSword.strongBlow}}',
                '{{wall.longSword.segmentHits}}',
                '{{wall.longSword.gateHits}}',
                '{{wall.longSword.segmentSeconds}}',
              ],
              [
                '[[good:sword_short|Krótki Miecz]]',
                '{{wall.shortSword.blow}}',
                '{{wall.shortSword.strongBlow}}',
                '{{wall.shortSword.segmentHits}}',
                '{{wall.shortSword.gateHits}}',
                '{{wall.shortSword.segmentSeconds}}',
              ],
              [
                '[[good:spear_wooden|Drewniana Włócznia]]',
                '{{wall.woodenSpear.blow}}',
                '{{wall.woodenSpear.strongBlow}}',
                '{{wall.woodenSpear.segmentHits}}',
                '{{wall.woodenSpear.gateHits}}',
                '{{wall.woodenSpear.segmentSeconds}}',
              ],
              [
                '[[good:crossbow|Kusza]]',
                '{{wall.crossbow.blow}}',
                '{{wall.crossbow.strongBlow}}',
                '{{wall.crossbow.segmentHits}}',
                '{{wall.crossbow.gateHits}}',
                '{{wall.crossbow.segmentSeconds}}',
              ],
              [
                '[[good:bow_long|Długi Łuk]]',
                '{{wall.longBow.blow}}',
                '{{wall.longBow.strongBlow}}',
                '{{wall.longBow.segmentHits}}',
                '{{wall.longBow.gateHits}}',
                '{{wall.longBow.segmentSeconds}}',
              ],
              [
                '[[good:bow_short|Krótki Łuk]]',
                '{{wall.shortBow.blow}}',
                '{{wall.shortBow.strongBlow}}',
                '{{wall.shortBow.segmentHits}}',
                '{{wall.shortBow.gateHits}}',
                '{{wall.shortBow.segmentSeconds}}',
              ],
              [
                'Pięści',
                '{{wall.fist.blow}}',
                '{{wall.fist.strongBlow}}',
                '{{wall.fist.segmentHits}}',
                '{{wall.fist.gateHits}}',
                '{{wall.fist.segmentSeconds}}',
              ],
              ['Strzały z budynku', '{{wall.houseBow.blow}}', '-', '-', '-', '-'],
            ],
            num: [1, 2, 3, 4, 5],
            foot: 'Czas dla jednego żołnierza. Budynek nie strzela do palisady, trafia ją tylko zabłąkana strzała. Katapulta i budynek nie mogą mieć Amuletu Siły. Cyra zabiera {{wall.heroBow.blow}} zdrowia palisady na strzał, Cyra Franków {{wall.frankHeroBow.blow}}.',
          },
        },
        {
          list: [
            'Doświadczenie w walce nie wzmacnia ciosów w palisadę.',
            'Żołnierz sam nie atakuje palisady. Bije ją na rozkaz albo wtedy, gdy zagradza mu drogę do wroga.',
            'Gdy padnie jeden odcinek, żołnierze idą przez wyłom i nie burzą sąsiednich.',
            'Zniszczona palisada lub brama zostawia właścicielowi fundament, nawet gdy obok stoi wróg. Budowniczy odbuduje go dopiero, gdy w promieniu {{wall.foundationEnemyNear}} hexów nie będzie żadnego wroga.',
          ],
        },
        {
          h: 'Mur kamienny',
        },
        {
          table: {
            head: ['Element', 'Zdrowie', 'Naprawa za uderzenie', 'Koszt'],
            rows: [
              [
                'Odcinek lub narożnik',
                '{{stoneWall.wallHp}}',
                '{{stoneWall.wallRepair}}',
                '[[good:stone|Kamień]] ×{{stoneWall.wallStone}}',
              ],
              [
                'Brama',
                '{{stoneWall.gateHp}}',
                '{{stoneWall.gateRepair}}',
                '[[good:stone|Kamień]] ×{{stoneWall.gateStone}}, [[good:iron|Żelazo]] ×{{stoneWall.gateIron}}',
              ],
            ],
            num: [1, 2],
          },
        },
        {
          list: [
            'Mur kamienny stawiasz kawałek po kawałku: odcinek prosty w dwóch kierunkach, cztery narożniki i bramę. Kawałek wybierasz w rzędzie ikon na pasku narzędzia albo klawiszem obrotu. Następny kawałek sam przykleja się do wolnego końca muru.',
            'Gdy kawałek nie trafia dokładnie w drugi koniec muru, narzędzie podpowiada kilka kawałków, które domkną mur, i stawia je jednym kliknięciem.',
            'Budowniczowie wznoszą mur jak budynek: przy jednym kawałku pracuje ich kilku naraz, a pracy jest tyle, ile kawałek kosztuje.',
            'Brama muru to osobny kawałek. Otwierasz i zamykasz ją tak samo jak bramę palisady. Zbudowana brama od razu działa w trybie automatycznym.',
            'Mur kamienny dostaje obrażenia jak palisada, z kolumny Budynek, i żołnierz traktuje go tak samo. Zniszczony odcinek lub brama zostawia fundament, tak jak palisada.',
            'Mur obronny postawiony na mapie jako budynek zostaje budynkiem. Ściany lochów na mapach są dekoracją i nie da się ich zburzyć.',
          ],
        },
      ],
      see: [
        'article:damage',
        'article:catapult',
        'article:construction',
        'good:stone',
        'good:iron',
        'good:wood',
      ],
    },
    {
      id: 'catapult',
      name: 'Katapulty',
      lead: 'Kamień rani wszystko na hexie upadku i sześciu hexach dookoła, także twoich ludzi.',
      blocks: [
        {
          figure: {
            id: 'catapult-splash',
            caption: 'Gdzie spada kamień',
          },
        },
        {
          p: 'Do Katapulty wsiada do {{catapult.crew}} żołnierzy albo bohaterów, z dowolną bronią. Wystarczy 1, żeby jechała i strzelała. Bez dowódcy nie rusza się i nie strzela. Kamienie nic nie kosztują. Zdrowie, zasięg, tempo strzałów i koszt pokazuje karta [[building:catapult|Katapulty]].',
        },
        {
          list: [
            'Z pełną załogą na pokładzie jedzie o {{catapult.fullCrewFasterPct}}% szybciej.',
            'Załoga głodnieje także w Katapulcie. Głodny żołnierz najpierw je to, co ma w torbie, potem wysiada na posiłek i sam wraca. Drugi w tym czasie jedzie i strzela dalej.',
            'Samotny kierowca zatrzymuje Katapultę na czas posiłku, a po powrocie wykonuje ostatni rozkaz.',
          ],
        },
        {
          p: 'Bizantyjczycy budują zamiast niej [[building:catapult_byzantine|Bizantyjską Katapultę]]. Kosztuje tyle co Katapulta i dodatkowo {{catapultByzantine.greekFire}} szt. [[good:greek_fire|Ognia Greckiego]], jeździ o {{catapultByzantine.fasterPct}}% szybciej, jej kamień zadaje o {{catapultByzantine.strongerPct}}% więcej obrażeń i strzela tak samo często, ale płonącymi kamieniami: tam, gdzie kamień spadnie, przez {{groundFire.seconds}} s pali się ogień. Kto w nim stoi, także swój, traci co sekundę do {{groundFire.perSecond}} zdrowia, a w zbroi mniej. Taki kamień może też [[article:draughts|podpalić]] ludzi, budynki i pojazdy, w które trafi, także twoje.',
        },
        {
          h: 'Kamień',
        },
        {
          p: 'Ile kamień zabiera ludziom, pojazdom i budynkom, pokazuje wiersz Katapulty w tabeli [[article:damage|Kalkulator obrażeń]]. Palisada dostaje tyle samo co budynek: [[article:walls|Palisady i bramy]].',
        },
        {
          table: {
            head: ['Budynek', 'Zdrowie', 'Kamieni do zniszczenia', 'Czas dla 1 Katapulty'],
            rows: [
              [
                '[[building:tower_00|Wieża obronna 1]], Wiking',
                '{{hp.tower1}}',
                '{{stone.tower1}}',
                '{{stone.tower1Seconds}}',
              ],
              [
                '[[building:tower_01|Wieża obronna 2]], Wiking',
                '{{hp.tower2}}',
                '{{stone.tower2}}',
                '{{stone.tower2Seconds}}',
              ],
              [
                '[[building:tower_02|Wieża obronna 3]] (Bizantyjczycy)',
                '{{hp.tower3}}',
                '{{stone.tower3}}',
                '{{stone.tower3Seconds}}',
              ],
              [
                '[[building:tower|Wieża]] (Saraceni)',
                '{{hp.tower}}',
                '{{stone.tower}}',
                '{{stone.towerSeconds}}',
              ],
              [
                '[[building:headquarters|Kwatera główna]], Wiking',
                '{{hp.hq}}',
                '{{stone.hq}}',
                '{{stone.hqSeconds}}',
              ],
              [
                'Kwatera główna, Frankowie',
                '{{hp.frankHq}}',
                '{{stone.frankHq}}',
                '{{stone.frankHqSeconds}}',
              ],
              [
                'Kwatera główna, Bizantyjczycy',
                '{{hp.byzantineHq}}',
                '{{stone.byzantineHq}}',
                '{{stone.byzantineHqSeconds}}',
              ],
            ],
            num: [1, 2, 3],
          },
        },
        {
          h: 'Co obrywa',
        },
        {
          table: {
            head: ['Pod kamieniem', 'Kamień'],
            rows: [
              ['Wróg', 'Rani'],
              ['Swoi ludzie, pojazdy, budynki, palisady', 'Rani'],
              ['Neutralni i sojusznicy', 'Rani, nie psuje stosunków'],
              ['Gracz, z którym masz pokój ustawiony w lobby', 'Omija'],
              ['Dzieci', 'Omija'],
              ['Ludzie wewnątrz budynków', 'Omija'],
              ['Drzewa', 'Przewraca'],
            ],
          },
        },
        {
          h: 'Celność',
        },
        { p: 'Celność rośnie jak u łucznika: [[article:aim|Trafienie i strzelanie]].' },
        {
          list: [
            'Na {{catapult.max}} hexach niecelny kamień spada do {{stone.spread.0}} hexów od celu przy 0 trafień, do {{stone.spread.25}} przy 25 i do {{stone.spread.50}} przy 50. Od {{aim.noSpreadPoints}} trafień zawsze spada w cel.',
            'Kamień nie leci poza zasięg Katapulty. Taki, który by go przekroczył, spada przed celem.',
            'Trafienia zbiera dowódca. Liczy się każdy kamień, który coś uszkodził, także budynek, ale tylko raz, nawet gdy trafił kilka celów.',
            'Z [[good:parchment|Pergaminem]] w torbie dowódcy każde trafienie liczy się ×{{parchment.factor}}.',
          ],
        },
        {
          h: 'Postawy Katapulty',
        },
        {
          table: {
            head: ['Postawa', 'Szuka wroga', 'Promień', 'Rusza się'],
            rows: [
              ['Atak', 'Wokół siebie', '{{catapult.searchRadius}}', 'Tak'],
              [
                'Obrona',
                'Wokół swojej pozycji',
                '{{catapult.searchRadius}}',
                'Tak, do {{catapult.leash}} hexów od pozycji',
              ],
              ['Ignorowanie', 'Wokół swojej pozycji', '{{catapult.min}}-{{catapult.max}}', 'Nie'],
            ],
            foot: 'Nowa Katapulta stoi w Ignorowaniu. Sama atakuje tylko cel, który widzi. Rozkaz ataku działa w każdej postawie.',
          },
        },
        { p: 'Cele w zasięgu {{catapult.min}}-{{catapult.max}} hexów wybiera w tej kolejności:' },
        {
          steps: [
            'Wieże, Kwatera główna, Koszary, budynki, z których ktoś strzela, i wrogie Katapulty.',
            'Łucznicy i inni strzelcy.',
            'Pozostali żołnierze.',
            'Inne budynki i ludzie.',
          ],
        },
        {
          list: [
            'W Ataku i Obronie, gdy w zasięgu nie ma żadnego celu z dwóch pierwszych grup, podjeżdża do takiego celu, jeśli jest do {{catapult.priorityReach}} hexów od niej. Robi to nawet wtedy, gdy ma w zasięgu pozostałych żołnierzy albo wrogowie stoją przy jej boku.',
            'Gdy nie ma w kogo strzelać, odjeżdża od pojedynczego wroga bliżej niż {{catapult.min}} hexów. Gdy tak blisko jest ich dwóch lub więcej, stoi w miejscu.',
            'Gdy cel jest dalej niż {{catapult.max}}, podjeżdża na {{catapult.bandMin}}-{{catapult.max}} hexów.',
            'Strzela tylko, gdy stoi. Gdy Katapulty się stykają, strzela tylko ta, która już stamtąd strzela. Pozostałe odjeżdżają na wolne miejsce, a gdy go nie ma, czekają.',
            'Możesz kazać jej strzelać w dowolne miejsce na ziemi. Palisadę ostrzeliwuje tylko na rozkaz.',
          ],
        },
        {
          h: 'Co niszczy Katapultę',
        },
        {
          table: {
            head: ['Broń', 'Obrażenia', 'Trafień do zniszczenia'],
            rows: [
              ['Druga Katapulta', '{{stone.vehicle}}', '{{stone.vehicleKills}}'],
              ['[[good:crossbow|Kusza]]', '{{vs.catapult.crossbow}}', '{{vs.catapult.crossbowHits}}'],
              [
                'Włócznie, [[good:sword_long|Długi Miecz]]',
                '{{vs.catapult.spear}}',
                '{{vs.catapult.spearHits}}',
              ],
              ['[[good:bow_long|Długi Łuk]]', '{{vs.catapult.longBow}}', '{{vs.catapult.longBowHits}}'],
              [
                '[[good:sword_short|Krótki Miecz]]',
                '{{vs.catapult.shortSword}}',
                '{{vs.catapult.shortSwordHits}}',
              ],
              [
                '[[good:sword_short|Krótki Miecz]] Saracenów',
                '{{vs.catapult.saracenShortSword}}',
                '{{vs.catapult.saracenShortSwordHits}}',
              ],
              ['[[good:bow_short|Krótki Łuk]]', '{{vs.catapult.shortBow}}', '{{vs.catapult.shortBowHits}}'],
              ['Pięści', '{{vs.catapult.fist}}', '{{vs.catapult.fistHits}}'],
              ['Strzała z budynku', '{{arrow.vehicle}}', '{{vs.catapult.arrowHits}}'],
            ],
            num: [1, 2],
            foot: 'Doświadczenie nie działa na pojazdy, amulety atakującego działają.',
          },
        },
      ],
      see: ['article:vehicles', 'article:walls', 'article:aim', 'article:exp-combat', 'building:catapult'],
    },
  ],
};

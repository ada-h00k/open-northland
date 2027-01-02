import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Nacje',
  items: [
    {
      id: 'nations',
      name: 'Porównanie nacji',
      lead: 'Tabela porównuje wszystkie nacje z Wikingami. Więcej o każdej przeczytasz na jej stronie.',
      blocks: [
        {
          data: 'nations',
        },
      ],
      see: [
        'article:hunter-hut',
        'article:rites',
        'article:bazaar',
        'article:pyramid',
        'article:exp-work',
        'article:exp-combat',
        'article:family',
        'article:damage',
      ],
    },
    {
      id: 'hunter-hut',
      name: 'Chata myśliwego',
      lead: 'Unikalny budynek Franków, którzy byli świetnymi myśliwymi. Zapewnia im nieskończoną ilość zwierzyny, więc mogą grać bez Fermy bydła.',
      blocks: [
        { h: 'Jak działa' },
        {
          steps: [
            '[[job:hunter|Myśliwy]] zastawia wnyki i wypatruje śladów {{hut.near}}-{{hut.far}} hexów od chaty.',
            'Po około {{hut.signsNovice}} próbach trafia na zwierzę, a mistrz już po {{hut.signsMaster}}. Postęp widać w jego oknie.',
            'Zanosi zdobycz do chaty i robi z niej {{hut.meat}} szt. [[good:meat|Mięsa]] i {{hut.leather}} szt. [[good:leather|Skóry]].',
          ],
        },
        { p: 'Jeśli w okolicy są dzikie zwierzęta, najpierw poluje na nie.' },
        { h: 'Gdzie ją postawić' },
        {
          list: [
            'Postaw ją na skraju osady. Próba {{hut.wild}} hexów od budynków liczy się w całości, a tuż obok budynku tylko w {{hut.townSign}}%.',
            'Gdy osada obrośnie chatę, Myśliwi chodzą dalej i tropią dłużej.',
            '[[article:work-flag|Flaga robocza]] przenosi tropienie w inne miejsce, ale zdobycz i tak trafia do chaty.',
            'Na łąkach i śniegu trafiają się jelenie, na pustyni kozy, w górach jedne i drugie.',
          ],
        },
        { h: 'Ilu Myśliwych' },
        {
          p: 'W chacie pracuje do {{hut.hunters}} Myśliwych i [[job:carrier|Tragarz]]. Wszystkie chaty dzielą tę samą zwierzynę, więc każdy kolejny Myśliwy daje mniej, a od {{hut.pastLast}}. już nic.',
        },
        {
          table: {
            head: ['Myśliwi we wszystkich chatach', 'Każdy z nich tropi', 'Razem'],
            rows: [
              [1, '{{hut.eachOne}}%', '{{hut.togetherOne}}%'],
              [2, '{{hut.eachTwo}}%', '{{hut.togetherTwo}}%'],
              [4, '{{hut.eachFour}}%', '{{hut.togetherFour}}%'],
              [8, '{{hut.eachEight}}%', '{{hut.togetherEight}}%'],
            ],
            num: [0, 1, 2],
          },
        },
        { h: 'Doświadczenie' },
        {
          p: 'Próba mistrza liczy się o {{hut.skill}}% więcej. Im więcej doświadczenia i im lepsze narzędzie, tym więcej sztuk z jednej zdobyczy.',
        },
        { h: 'Pełna chata' },
        {
          p: 'Gdy brakuje miejsca na Mięso albo Skórę, Myśliwi noszą je do magazynu. Jeśli i tam nie ma miejsca na jedno z nich, nadmiar przepada. Jeśli nie ma na żadne, polowanie staje.',
        },
      ],
      see: ['building:work_hunter_hut', 'job:hunter', 'article:wildlife', 'article:work-flag'],
    },
    {
      id: 'rites',
      name: 'Błogosławieństwa Bizantyjczyków',
      lead: 'Bizantyjscy Kapłani zamieniają w Świątyni Monety na łaskę. Za łaskę udzielasz błogosławieństw, które chronią wojsko albo zwiększają produkcję.',
      blocks: [
        { h: 'Jak działa' },
        {
          steps: [
            '[[job:priest|Kapłan]] składa w [[building:work_temple|Świątyni]] ofiarę z [[good:coin|Monety]]. Każda daje {{nation.byzantine.graceCoin}} łaski, a od Kapłana z pełnym doświadczeniem {{nation.byzantine.graceCoinFull}}.',
            'Łaska ze wszystkich twoich Świątyń trafia do wspólnego zapasu, najwyżej {{nation.byzantine.graceMax}}.',
            'Gdy wystarczy jej na błogosławieństwo, dostajesz powiadomienie. Udzielasz go, kiedy chcesz, przyciskiem w Akcjach.',
          ],
        },
        { h: 'Błogosławieństwa' },
        {
          table: {
            head: ['Błogosławieństwo', 'Działanie', 'Czas'],
            rows: [
              [
                'Boska Opieka',
                'Każdy żołnierz i bohater, którego masz w chwili błogosławieństwa, może raz przeżyć śmiertelny cios. Zostaje mu {{nation.byzantine.carePct}}% zdrowia',
                '{{nation.byzantine.careTime}}',
              ],
              [
                'Złoty Wiek',
                'Każdy cykl w warsztatach daje o {{nation.byzantine.agePct}}% sztuki więcej z tych samych surowców. Nie dotyczy Monet',
                '{{nation.byzantine.ageTime}}',
              ],
            ],
            foot: 'Oba błogosławieństwa mogą trwać naraz. Tego samego udzielisz znowu dopiero, gdy się skończy. Osoby, na które działa, otacza blask.',
          },
        },
        { h: 'Koszt w łasce' },
        {
          table: {
            head: ['Ludzie w osadzie', 'Boska Opieka', 'Złoty Wiek'],
            rows: [
              [20, '{{nation.byzantine.careCost20}}', '{{nation.byzantine.ageCost20}}'],
              [100, '{{nation.byzantine.careCost100}}', '{{nation.byzantine.ageCost100}}'],
              [300, '{{nation.byzantine.careCost300}}', '{{nation.byzantine.ageCost300}}'],
            ],
            num: [1, 2],
            foot: 'Koszt rośnie co {{nation.byzantine.riteStep}} osób, coraz wolniej.',
          },
        },
        { h: 'Kapłani' },
        {
          list: [
            'Każdemu Kapłanowi osobno wybierasz w jego panelu, w sekcji Produkcja, czy ma błogosławić żołnierzy Oliwą, czy zbierać łaskę. Gdy ma robić jedno i drugie, najpierw błogosławi.',
            'Monety przynoszą do Świątyni jej Kapłani i [[job:carrier|Tragarz]].',
            'Jak Kapłani leczą żołnierzy: [[article:religion|Religia i świątynia]].',
          ],
        },
      ],
      see: ['building:work_temple', 'job:priest', 'good:coin', 'article:religion'],
    },
    {
      id: 'bazaar',
      name: 'Bazar',
      lead: 'Unikalny budynek Saracenów, którzy byli świetnymi kupcami. Zamieniasz w nim towary, których masz za dużo, na te, których brakuje.',
      blocks: [
        { h: 'Jak działa handel' },
        {
          steps: [
            'W panelu Bazaru wybierasz przy towarach Sprzedaż albo Kupno.',
            '[[job:trader|Kupcy]] chodzą wzdłuż straganów, a ludzie z okolicy przychodzą z nimi porozmawiać. Każda rozmowa daje {{market.talk}} wartości handlu, nawet gdy nie wybierzesz żadnego towaru.',
            'Uzgodnione transakcje załatwia Kupiec, który stoi najbliżej drzwi, często kilka za jednym wejściem. Na każdą poświęca {{market.dealTime}}: sprzedaje jedną sztukę z półki i kupuje jedną sztukę wybranego towaru, jeśli wystarczy wartości handlu. Pozostali dalej rozmawiają.',
            'Towar przywozi i wywozi [[job:carrier|Tragarz]], a Kupcy pomagają mu, gdy brakuje towaru do sprzedania.',
          ],
        },
        {
          p: 'Bazar mieści {{market.purse}} wartości handlu i po {{market.pursePerPerson}} więcej za każdego mieszkańca osady. Gdy jest pełny, sprzedaż stoi, dopóki Kupcy czegoś nie kupią.',
        },
        { h: 'Ceny' },
        { data: 'market' },
        {
          list: [
            'Kupno kosztuje {{market.buyPct}}% ceny sprzedaży, więc nie zarobisz na odsprzedawaniu.',
            'Każda sprzedana sztuka obniża cenę towaru, a każda kupiona ją podnosi. Gdy przestajesz nim handlować, cena wraca do zwykłej. Po {{market.recovery}} różnica jest już około trzy razy mniejsza.',
            'Kupcy nie sprzedają poniżej {{market.floorPct}}% zwykłej ceny i nie kupują powyżej {{market.ceilingPct}}%. Czekają, aż cena się poprawi.',
            '[[good:desert_cloak|Płaszcz Pustyni]] kupisz tu, zanim uszyje go twój [[building:work_tailor_02|Zakład krawiecki 3]].',
          ],
        },
        { h: 'Łup z walki' },
        {
          p: 'Bazar zarabia też na wojnie. Za zabitych wrogów i zburzone budynki od razu dostajesz wartość handlu, obojętnie gdzie walczy twoje wojsko.',
        },
        {
          list: [
            'Za żołnierza lub bohatera dostajesz {{market.spoilsSoldier}}, a za dorosłego osadnika {{market.spoilsCivilian}}. Budynek daje {{market.spoilsBuilding}} za każde {{market.spoilsHitpoints}} zdrowia, czyli od {{market.spoilsWeakest}} do {{market.spoilsStrongest}}. Za dzieci, potwory, palisady i nieskończone budowy nie ma nic.',
            'Każdy łup obniża stawkę za następne. {{market.spoilsHalf}} żołnierzy zabitych naraz obniża ją o połowę. Gdy nie walczysz, stawka rośnie i po {{market.recovery}} liczy się już tylko około jedna trzecia dawnych łupów.',
            'Kilka mniejszych ataków z przerwami daje więcej niż jedna wielka bitwa.',
            'Łup trafia tylko do gotowego Bazaru, a co się w nim nie zmieści, przepada. Postaw go przed wojną i wydawaj wartość handlu na bieżąco.',
          ],
        },
        { h: 'Jak zarobić najwięcej' },
        {
          list: [
            'Sprzedawaj kilka towarów naraz. Cena każdego spada osobno.',
            'Postaw Bazar w ruchliwym miejscu, blisko magazynu. Gdy nikogo nie ma w pobliżu, Kupiec sprzedaje sam, ale dużo wolniej i bez punktów za rozmowę.',
            'Naczynia, Meble, Buty i Pergamin zostaw doświadczonym rzemieślnikom: z tych samych surowców robią więcej sztuk na sprzedaż.',
            'Trzymaj na Bazarze stałych Kupców. Doświadczony załatwia {{haul.pair}} transakcje naraz, a przy 50% doświadczenia robi to co drugi raz.',
          ],
        },
        { h: 'Budowa i praca' },
        {
          list: [
            'Możesz mieć tylko jeden Bazar. Do budowy potrzebujesz Kupca oraz [[good:tile|Dachówek]] i [[good:ornament|Marmuru]]. Pracuje w nim {{market.merchants}} Kupców i {{market.carriers}} Tragarzy.',
            'Kupiec z Bazaru nie jeździ na [[article:trade|trasy]].',
            'Bazar nie bierze towaru poniżej [[article:hauling|minimum magazynu]] ani z magazynów udostępnionych przez sojusznika.',
            'Rozmowa z Kupcem podnosi ludziom [[article:needs|Towarzystwo]]. Ta sama osoba przychodzi najwyżej raz na {{market.idleRest}}, a jeśli odrywa się od pracy, raz na {{market.workRest}}.',
            'Wolni przychodzą z odległości do {{market.idleReach}} hexów od wejścia, pracujący do {{market.workReach}}. Nie przychodzą żołnierze, dzieci ani nikt, kto niesie towar, rąbie albo buduje.',
          ],
        },
      ],
      see: ['building:work_bazaar', 'job:trader', 'article:trade', 'article:hauling'],
    },
    {
      id: 'pyramid',
      name: 'Piramida Seta',
      lead: 'Ostatni budynek Egipcjan. Przywołuje burzę piaskową, która spowalnia walkę, więc Trucizna i Balsam Leczniczy mają czas zadziałać.',
      blocks: [
        { h: 'Jak działa' },
        {
          steps: [
            '[[job:priest|Kapłan]] zużywa na jedną modlitwę {{storm.oil}} szt. [[good:holy_oil|Oliwy]] i {{storm.coins}} szt. [[good:coin|Monet]] i podnosi [[good:wrath_of_set|Gniew Seta]] o {{storm.step}}%. Modlitwa trwa {{storm.prayer}} s. Doświadczony Kapłan podnosi go za tę samą cenę bardziej.',
            'Przy pełnym ładunku klikasz burzę w Akcjach.',
            'Wskazujesz miejsce najwyżej {{storm.near}} hexów od swojego wojownika. Burza zużywa cały ładunek.',
          ],
        },
        { h: 'Co robi burza' },
        {
          table: {
            head: ['Na co działa', 'Egipcjanie', 'Inni wojownicy'],
            rows: [
              ['Chód', 'wolniejszy o {{storm.kinWalk}}%', 'wolniejszy o {{storm.walk}}%'],
              ['Ataki', 'wolniejsze o {{storm.kinAttack}}%', 'wolniejsze o {{storm.attack}}%'],
              [
                'Strzały, Oszczepy i Toporki',
                '{{storm.shots}}% leci obok celu',
                '{{storm.shots}}% leci obok celu',
              ],
            ],
          },
        },
        {
          table: {
            head: ['Cecha', 'Wartość'],
            rows: [
              ['Czas', 'rozpędza się {{storm.gather}} s, potem {{storm.seconds}} s wieje z pełną siłą'],
              [
                'Zasięg',
                'pełna siła do {{storm.core}} hexów od środka, dalej słabnie, na {{storm.radius}} hexach zanika',
              ],
              ['Ruch', 'krąży w losowych kierunkach, najwyżej {{storm.wander}} hexów od wskazanego miejsca'],
            ],
          },
        },
        {
          list: [
            'Liczy się nacja wojownika, a nie to, komu służy: Egipcjan wroga burza spowalnia tak samo jak twoich. Cywilów nie spowalnia wcale.',
            'Wiatr znosi też strzały bohaterów i wież.',
            'Kamieni z katapult nie znosi.',
            'Dwie burze w jednym miejscu nie działają mocniej niż jedna. Kto wyjdzie z burzy, znów porusza się jak zwykle.',
          ],
        },
        { h: 'Budowa i praca' },
        {
          list: [
            'Możesz mieć tylko jedną Piramidę. Odkrywa ją [[job:druid|Druid]] po {{storm.works}} pracach, a osada musi mieć już pierwszego Kapłana.',
            'Pracuje w niej {{storm.priests}} Kapłanów i [[job:carrier|Tragarz]]. Gdy ładunek jest pełny, nie modlą się i nie zużywają towarów.',
          ],
        },
      ],
      see: ['building:work_pyramid', 'job:priest', 'good:holy_oil', 'good:poison', 'good:balm_heal'],
    },
  ],
};

import type { ArticleGroup } from '../article.js';

export const EXPERIENCE: ArticleGroup = {
  group: 'Erfahrung',
  items: [
    {
      id: 'exp-work',
      name: 'Arbeitserfahrung',
      lead: 'Erfahrung wächst für den ganzen Beruf: die Schwerter eines Schmieds zählen auch für seine Kettenhemden. Nur beim Sammeln zählt jedes Material einzeln: 100% bei Holz beschleunigen den Stein nicht.',
      blocks: [
        {
          h: 'Was Erfahrung bringt',
        },
        {
          figure: {
            id: 'exp-curve',
            caption: 'Die ersten Stücke bringen am meisten, danach immer weniger, bis 100%',
          },
        },
        {
          data: 'experience',
        },
        {
          p: 'Die Tabelle zählt gewöhnliche Arbeiten, zum Beispiel abgeerntete Felder. Die erste Arbeit lehrt {{exp.firstWorkTimes}}-mal so viel wie die letzte. Wie viele Arbeiten andere Tätigkeiten wert sind, zeigt die Tabelle weiter unten. Jedes Prozent zählt: Was bei einem Stück übrig bleibt, geht auf das nächste über.',
        },
        {
          h: 'Was volle Erfahrung bringt',
        },
        {
          table: {
            head: ['Beruf', 'Bei 100%'],
            rows: [
              ['[[job:collector|Abbauer]], [[job:builder|Bauarbeiter]]', 'Arbeitet doppelt so schnell'],
              ['[[good:mushroom|Pilze]]', 'Ein zweiter Pilz bei jedem Fund'],
              [
                '[[job:fisher|Fischer]]',
                'Angelt doppelt so schnell und zieht einmal in {{exp.secondFishIn}} Fängen einen zweiten Fisch heraus',
              ],
              [
                '[[job:farmer|Farmer]], [[job:herb_mush_guy|Kräutergärtner]]',
                'Doppelte Ernte von jedem Feld',
              ],
              ['Werkstätten, Schlachten', '+{{exp.masteryBonusUnits}} Stück aus jeder Charge'],
              ['[[job:hunter|Jäger]]', '{{wild.skillCadaver}}% mehr aus erlegtem Wild'],
              ['[[job:carrier|Träger]]', '{{haul.pair}} Stück auf einmal bei jedem Gang'],
              [
                '[[job:trader|Händler]]',
                '{{haul.pair}} Stück auf einmal zwischen Karren und deinem Gebäude, im Basar {{haul.pair}} Geschäfte in jedem Gespräch',
              ],
              [
                '[[job:scout|Kundschafter]]',
                'Sieht {{vision.scoutFull}} Hexfelder weit statt {{vision.scout}}',
              ],
              [
                '[[job:priest|Priester]]',
                'Segnet {{blessing.radiusFull}} Hexfelder im Umkreis statt {{blessing.radius}} und gibt {{blessing.healthFull}} Gesundheit pro Sekunde statt {{blessing.health}}',
              ],
            ],
            foot: 'Halbe Erfahrung bringt die Hälfte davon, z. B. eine doppelte Ernte von jedem zweiten Feld. Erfahrung zusammen mit Werkzeug: [[article:tools|Werkzeug]]. Bau: [[article:construction|Bau, Ausbau, Reparatur]].',
          },
        },
        {
          p: 'Der zweite [[good:mushroom|Pilz]] fällt zu Boden, der zweite Fisch liegt am Ufer. Der [[job:collector|Abbauer]] und der Fischer tragen das erste Stück weg und kommen für das zweite zurück, falls es nicht schon jemand geholt hat. Der Schwarm verliert nur einen Fisch.',
        },
        {
          p: 'Ein ausgewählter eigener Siedler hat einen Berufsstern. Er erscheint, sobald seine beste Fähigkeit im Beruf {{star.step}}% erreicht, und wächst alle {{star.step}}% bis {{star.full}}%.',
        },
        {
          p: 'Die [[tribe:2|Franken]] lernen in Werkstätten um {{nation.frank.workshopLessonPct}}% schneller. Dieselbe Arbeit, die andere auf 100% bringt, bringt sie auf {{nation.frank.workshopMaxPct}}% und einen Bonus von +{{nation.frank.workshopMaxBonusUnits}} Stück pro Zyklus. Die Erfahrung für neue Berufe sammeln sie wie alle anderen.',
          when: 'nation.frank.workshopMaxPct',
        },
        {
          h: 'Wie viel Arbeit nötig ist',
        },
        {
          table: {
            head: ['Arbeit', 'Zählt je', 'Bis zur Hälfte ({{exp.quotedPct}}%)', 'Bis 100%'],
            rows: [
              ['Holz', 'Arbeitsminute', '{{exp.wood.minutesQuoted}}', '{{exp.wood.minutesFull}}'],
              [
                'Lehm, Bruchstein, Eisen, Gold',
                'Arbeitsminute',
                '{{exp.craft.minutesQuoted}}',
                '{{exp.craft.minutesFull}}',
              ],
              ['Fischfang', 'Arbeitsminute', '{{exp.fish.minutesQuoted}}', '{{exp.fish.minutesFull}}'],
              [
                'Werkstatt',
                'Ware aus einer Zutat',
                '{{exp.workshop.repeatsQuoted}}',
                '{{exp.workshop.repeatsFull}}',
              ],
              [
                'Erkunden, Route des Händlers',
                'Minute Fußweg',
                '{{exp.walk.minutesQuoted}}',
                '{{exp.walk.minutesFull}}',
              ],
              [
                'Kräuter, Weizen, Jagd',
                'abgeerntetes Feld, Stück vom Kadaver',
                '{{exp.field.repeatsQuoted}}',
                '{{exp.field.repeatsFull}}',
              ],
              ['Pilze', 'Pilz', '{{exp.pick.repeatsQuoted}}', '{{exp.pick.repeatsFull}}'],
              ['Bau, Reparatur', 'Hammerschlag', '{{exp.build.repeatsQuoted}}', '{{exp.build.repeatsFull}}'],
              ['Tragen', 'Lieferung', '{{exp.haul.repeatsQuoted}}', '{{exp.haul.repeatsFull}}'],
            ],
            num: [2, 3],
            foot: 'Eine Arbeitsminute sind die Schläge oder Würfe und {{exp.carrySeconds}} s für jedes heimgetragene Stück. Im Siedlerpanel steht auf der Seite Erfahrung jede Fähigkeit in einer eigenen Zeile: ihr Prozentwert, im Tooltip auch, was sie bringt.',
          },
        },
        {
          p: 'In der Werkstatt lehrt jede Ware so viel wie eine gewöhnliche Arbeit, und jede Zutat über die erste hinaus bringt {{exp.furtherInputPct}}% einer Arbeit dazu. [[good:water|Wasser]] und [[good:honey|Honig]] bringen je {{exp.selfFilledPct}}%. Ein [[good:sword_long|Langschwert]] aus drei Zutaten lehrt also doppelt so viel wie [[good:flour|Mehl]] aus einer. Der [[job:baker|Bäcker]] lernt langsamer: Eine Ware zählt für ihn zu {{exp.bakerPct}}%, für den [[job:brewer|Braumeister]] zu {{exp.brewerPct}}%. Auch der [[job:breeder|Viehzüchter]] lernt langsamer, zu {{exp.breederPct}}%: Ein geschlachtetes Tier zählt wie eine Ware aus einer Zutat, ein gezüchtetes nach dem, was es gekostet hat. Ein Fahrzeug lehrt mit jedem Hammerschlag.',
        },
        {
          p: 'Beim Abbau von Holz, Lehm, Bruchstein und Erzen und beim Fischfang lehrt die Dauer der Arbeit. Können und besseres Werkzeug verkürzen die Arbeit an einem Stück, es lehrt also weniger, eine Arbeitsminute aber gleich viel. Den [[job:builder|Bauarbeiter]] lehrt jeder Schlag, und ein Stück Straße oder Palisade so viel wie gleich lange Arbeit an einem Gebäude.',
        },
        {
          p: 'Einen neuen Beruf schaltet die Erfahrung in einem anderen Beruf frei, beim Sammeln die in einem einzelnen Material: Ackerbau schaltet den [[job:miller|Müller]] frei, Abbau - Holz den [[job:joiner|Schreiner]]. Für eine Voraussetzung zählt jedes Stück gleich, egal wie lange seine Arbeit dauert. Die Voraussetzungen stehen unter [[article:trades|Berufe und Schule]]. Erfahrung bleibt beim Berufswechsel erhalten.',
        },
        {
          h: 'Pergament',
        },
        {
          list: [
            'Mit einem [[good:parchment|Pergament]] in der Tasche zählt jede Arbeit im Beruf seines Trägers und jeder Kampf ×{{parchment.factor}}. Münzdrill und [[building:school|Schule]] bleiben, wie sie sind. Beim Fahrzeugbau hebt es nur die Leistung, die Voraussetzungen zählen wie sonst.',
            'Es nutzt sich nach dem ab, was es gelehrt hat, nicht nach der Zeit: Es bringt so viel wie {{parchment.works}} gewöhnliche Arbeiten und reicht meist für eine halbe bis gut eine Stunde Arbeit. Im Kampf fügt es etwa {{parchment.fight}} Punkte hinzu. Wem die Arbeit keine Erfahrung mehr bringen kann, dem dient das Pergament als Werkzeug, schwächer als das hölzerne und zusätzlich zu dem, das er hält: +{{parchment.pieces}} Stück aus jedem Durchlauf in der Werkstatt, ein weiteres Stück [[good:wheat|Weizen]] von {{parchment.fieldPct}}% der Felder, und Schläge, Würfe und Bauen gehen um {{parchment.pacePct}}% des Tempos bloßer Hände schneller. Es nutzt sich dann ab wie beim Lernen. Wo Werkzeug nichts bringt, wie bei Pilzen oder beim Tragen, bringt auch das Pergament nichts und nutzt sich nicht ab. Ein zweites Pergament in derselben Tasche wartet, bis das erste verbraucht ist.',
            'Der [[job:sewer|Näher]] fertigt es aus {{parchment.leather}} [[good:leather|Leder]] schon in der [[building:work_tailor_00|Näherei (Stufe 1)]], ohne Erfahrung, genau wie [[good:shoes|Schuhe]]. Jedes Volk stellt es her. Der Schalter Pergament des Assistenten gibt es Zivilisten, Soldaten und Arbeitern außer [[job:scout|Kundschaftern]]. Die Erfahrungsgrenze unter dem Schalter liegt anfangs bei {{assistant.experienceLimit}}%, also bekommt es jeder, dem es noch etwas bringt. Eine niedrigere übergeht Arbeiter und Soldaten, die sie erreicht haben.',
          ],
        },
        {
          h: 'Wie die anderen Berufe lernen',
        },
        {
          list: [
            'Den [[job:carrier|Träger]] lehrt jede Lieferung, und {{exp.carrierTrader}} Lieferungen schalten den [[job:trader|Händler]] frei.',
            'Den Kundschafter lehren der Fußweg und aufgestellte Wegweiser, höchstens einer je Minute Fußweg. Den Händler lehrt der Weg auf seiner Route, womit er dort auch handelt, und im Basar jedes Geschäft.',
            'Den [[job:priest|Priester]] lehren der Segen, das Öl, das er in seinen Tempel bringt, und Opfer. Ein erfahrener bekommt aus einem Opfer mehr Gnade und holt in der [[building:work_pyramid|Pyramide des Seth]] aus demselben Öl mehr [[good:wrath_of_set|Zorn des Seth]] heraus.',
            '[[job:woman|Frauen]] und Kinder sammeln keine Erfahrung.',
            'Säen, Gießen, [[building:school|Schule]] und die Ausbildung in der [[building:barracks|Kaserne]] bringen keine Erfahrung. Das Exerzieren für Münzen bringt Kampferfahrung: [[article:exp-combat|Kampferfahrung]]. Der Meisterkurs in der Schule der Byzantiner lässt einen Beruf schneller lernen: [[article:trades|Berufe und Schule]].',
          ],
        },
      ],
      see: ['article:tools', 'article:trades', 'article:exp-combat', 'article:construction'],
    },
    {
      id: 'exp-combat',
      name: 'Kampferfahrung',
      lead: 'Jeder Mensch hat eine Kampferfahrung von 0 bis {{combat.fightCapPoints}} Punkten, gemeinsam für jede Waffe.',
      blocks: [
        {
          h: 'Was Erfahrung bringt',
        },
        {
          p: 'Bei {{combat.fightCapPoints}} Punkten verursacht ein Nahkampfschlag {{combat.fightDealtPct}}% mehr Schaden, und jeder Schlag oder Pfeil, der den Kämpfer trifft, {{combat.fightTakenPct}}% weniger. Beides steigt mit jedem Punkt gleichmäßig.',
        },
        {
          table: {
            head: [
              'Punkte',
              'Nahkampf verursacht',
              'Aus einem Schlag {{combat.sampleBlow}} wird',
              'Erlitten',
            ],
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
            foot: 'Über {{combat.fightCapPoints}} Punkte steigt nichts mehr.',
          },
        },
        {
          p: 'Der Bonus auf verursachten Schaden gilt für Nahkampfschläge gegen Menschen, Tiere und Gebäude. Er gilt nicht gegen [[article:walls|Palisaden]] und [[article:vehicles|Fahrzeuge]] und nicht für Pfeile und das [[article:catapult|Katapult]]. Einem Bogenschützen bringt Erfahrung Genauigkeit und weniger erlittenen Schaden, keine stärkeren Pfeile.',
        },
        {
          h: 'Mit Amuletten',
        },
        {
          p: 'Das [[good:amulet_strength|Stärkeamulett]] addiert seinen Bonus zum Erfahrungsbonus: Mit voller Erfahrung kommt ein Nahkampfschlag auf ×{{combat.fightStrengthFactor}}. Das [[good:amulet_defense|Verteidigungsamulett]] multipliziert sich mit der Erfahrung: Mit voller Erfahrung erleidet der Kämpfer ×{{combat.fightDefenseFactor}} Schaden. Amulette: [[article:draughts|Getränke und Amulette]].',
        },
        {
          p: 'Ohne Erfahrung trifft ein Bogenschütze {{aim.basePct}}% seiner Schüsse, ab {{aim.noSpreadPoints}} Punkten landet jeder Schuss im Ziel. Das [[article:catapult|Katapult]] zählt eigene Treffer. Details: [[article:aim|Treffen und Schießen]].',
        },
        {
          h: 'Wie man sie bekommt',
        },
        {
          list: [
            'Kampf: Ein Nahkampfschlag, der Schaden verursacht, bringt {{combat.fightMeleePerSecond}} Punkte je Sekunde seines Ausholens, ein Schuss {{combat.fightShotPerSecond}} Punkte je Sekunde des Spannens. Eine langsame Waffe lernt so schnell wie eine flinke, und ein Bogen bringt pro Sekunde weniger. Das Kurzschwert der Wikinger und die Speere der Ägypter schlagen schneller zu, doch jeder ihrer Schläge zählt wie ein volles Ausholen, also lernen sie schneller.',
            'Schläge und Schüsse auf Gebäude, [[article:walls|Palisaden]] und [[article:vehicles|Fahrzeuge]] bringen {{combat.fightStructurePct}}% davon.',
            'Tiere lehren nur bis {{exp.animalFightPoints}} Punkte: Schläge und Schüsse auf sie und die Wunden, die sie schlagen. Darüber zählt nur der Kampf mit Menschen.',
            'Erlittene Schläge: Wer verwundet wird, ob von einem Menschen, einem Tier, einem Turm oder einem Katapult, bekommt {{combat.fightTakenPerSecond}} Punkte je Sekunde des gegnerischen Schlags.',
            'Exerzieren: Ein Soldat, bewaffnet oder nicht, zahlt eine [[good:coin|Münze]] für {{coinDrill.termSeconds}} s in deiner [[building:barracks|Kaserne]] und bekommt am Ende {{coinDrill.points}} Punkte. Wähle die Soldaten und klicke mit rechts auf deine eigene Kaserne.',
          ],
        },
        {
          p: 'Je mehr Punkte, desto langsamer kommen im Kampf neue hinzu: bei {{combat.fightGainSamplePoints}} Punkten bringen ausgeteilte und erlittene Schläge und Schüsse {{combat.fightGainSamplePct}}% ihrer Punkte, kurz vor dem vollen Zähler {{combat.fightGainAtFullPct}}%. Das Exerzieren bringt immer die vollen {{coinDrill.points}} Punkte.',
        },
        {
          p: 'Mit einem [[good:parchment|Pergament]] in der Tasche bringt der Kampf ×{{parchment.factor}} Punkte, bis es verbraucht ist: Es fügt etwa {{parchment.fight}} hinzu. Am Münzdrill ändert es nichts.',
        },
        {
          p: '[[tribe:1|Wikinger]] sammeln im Kampf ×{{nation.viking.fightXpFactor}} Punkte.',
          when: 'nation.viking.fightXpFactor',
        },
        {
          p: '[[tribe:3|Byzantiner]] sammeln im Kampf nur ×{{nation.byzantine.fightXpFactor}} Punkte, exerzieren dafür in der Kaserne bis {{nation.byzantine.drillLimit}} Punkte.',
          when: 'nation.byzantine.drillLimit',
        },
        {
          p: 'Das Exerzieren gibt einem byzantinischen Soldaten {{nation.byzantine.coinPoints}} Punkte pro Münze.',
          when: 'nation.byzantine.coinPoints',
        },
        {
          p: 'Faust und jede Waffe zählen gleich, die Schüsse des [[job:hunter|Jägers]] auch. Die Erfahrung bleibt nach einem Waffen- oder Berufswechsel. Wer {{coinDrill.limit}} Punkte oder mehr hat, exerziert nicht mehr und holt sich den Rest im Kampf. Unterbrechen ein Kampf oder ein neuer Befehl das Exerzieren, kommt die Münze zurück, Punkte gibt es keine. Es gehen nur so viele Soldaten, wie die Kaserne freie Münzen hat, die nächsten zuerst; die übrigen bleiben stehen.',
        },
        {
          p: 'Im Siedlerfenster ist das die Zeile Kämpfen: ihr Anteil am vollen Zähler in Prozent und im Tooltip die Boni: mehr verursachter Schaden mit einer Nahkampfwaffe oder bloßen Händen, die Treffsicherheit mit einem Bogen und wie viel weniger Schaden er erleidet. Einem Helden steigt die Erfahrung durch Kämpfen nicht, außer die Mission schaltet es ein.',
        },
        {
          p: 'Bessere Waffen schaltet die Herstellung frei, nicht der Kampf. Die Bedingung steht auf der Karte der Waffe, z. B. [[good:sword_long|Langschwert]]. Wer welche Waffe trägt: [[article:equip|Soldaten ausrüsten]].',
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
      name: 'Berufe und Schule',
      lead: 'Ein entdeckter Beruf bleibt dem ganzen Dorf, auch wenn der Siedler stirbt, der ihn entdeckt hat.',
      blocks: [
        {
          p: 'Die Lobby-Einstellung „Berufsentwicklung: Alles von Anfang an freigeschaltet“ hebt die Voraussetzungen ziviler Berufe und Produkte auf. Kartenverbote bleiben. Zum Soldaten wird ein Zivilist nur in der [[building:barracks|Kaserne]], bei jeder Einstellung; ein Soldat oder ein Siedler, der einmal einer war, ergreift jeden Soldatenberuf ohne Voraussetzungen.',
        },
        {
          h: 'Was einen Beruf freischaltet',
        },
        {
          data: 'jobs',
        },
        {
          p: 'Nennt eine Voraussetzung zwei Fähigkeiten, zählt die Summe. [[job:builder|Bauarbeiter]], Abbauer, [[job:farmer|Farmer]], [[job:hunter|Jäger]], [[job:fisher|Fischer]], [[job:carrier|Träger]] und [[job:scout|Kundschafter]] sind von Anfang an offen.',
        },
        {
          p: 'Produkte entdeckst du genauso, [[good:furniture|Möbel]] zum Beispiel mit Schreinern: {{exp.furnitureNeed}} Mal.',
        },
        {
          p: 'Wer die Voraussetzung erfüllt, kann den Beruf sofort annehmen. Alle anderen müssen einen Kurs in der [[building:school|Schule]] machen oder dieselbe Voraussetzung durch Arbeit erreichen.',
        },
        {
          h: 'Schule und Kaserne',
        },
        {
          table: {
            head: ['Eigenschaft', 'Schule', 'Kaserne'],
            rows: [
              ['Plätze', '{{school.seats}}', '{{barracks.seats}}'],
              ['Lehrt', 'zivilen Beruf oder Produkt', 'Beruf Soldat'],
              ['Dauer', 'siehe Tabelle unten', '{{barracks.drillSeconds}} s'],
              ['Wer', 'erwachsener Mann', 'erwachsener Mann'],
              [
                'Nach dem Kurs',
                'neuer Beruf, wartet an der Schule auf Zuweisung',
                'Unbewaffneter Soldat, der alte Beruf bleibt bekannt',
              ],
            ],
            foot: 'Sind alle Plätze belegt, warten weitere Schüler vor der Tür.',
          },
        },
        {
          list: [
            'Geht ein Schüler essen oder schlafen, behält er seinen Fortschritt. Wer vom Kurs abberufen wird, verliert ihn.',
            'Ein Schüler, der zur Schule im Bau geschickt wird, trägt Material hin und wartet, bis sie fertig ist.',
            'Ein abgeschlossener Kurs bleibt für immer, auch nach einem Berufswechsel.',
            'Ein Kurs lehrt auch, was auf dem Weg liegt, sofern die Siedlung es schon entdeckt hat: die Berufe davor und die Waren desselben Berufs, die nicht mehr Arbeit verlangen. Nach dem Kurs für die [[good:armor_plate|Plattenrüstung]] fertigt ein Schmied auch das [[good:sword_long|Langschwert]], umgekehrt aber nicht. Je mehr Arbeit eine Ware verlangt, desto länger der Kurs. Die Schule selbst entdeckt nichts und bringt keine Erfahrung.',
          ],
        },
        {
          h: 'Die Schule der Byzantiner',
        },
        {
          p: 'Wer den Meisterkurs besucht, lernt seinen Beruf von da an ×{{practice.factor}}. Nur die Schule der Byzantiner hält ihn ab. Wähle einen Arbeiter, klicke mit der rechten Maustaste auf die Schule und wähle "Meisterkurs". Der Kurs kostet nichts.',
        },
        {
          list: [
            'Der Kurs dauert etwa {{practice.courseSeconds}} s und wird in jedem Beruf einmal besucht. Der Arbeitsplatz wartet auf den Arbeiter.',
            'Nur die Erfahrung wächst schneller. Für Entdeckungen zählt jedes gefertigte Stück, wie ohne den Kurs. Mit einem [[good:parchment|Pergament]] in der Tasche geht das Lernen ×{{practice.withParchment}}.',
            'Wer in jeder Fertigkeit seines Berufs, in der er gearbeitet hat, schon 100% hat, gewinnt durch den Kurs nichts. Für Soldaten gibt es ihn nicht.',
            'Der Assistenten-Schalter "Meisterkurs in der Schule" schickt nur Leute, die in einem Gebäude Waren herstellen, also in einer Werkstatt, auf einer Farm oder in einer Kräuterhütte, und weniger als {{practice.belowPct}}% Erfahrung in ihrem Beruf haben. Zuerst gehen die, die seit {{practice.idleSeconds}} s untätig sind, und höchstens {{practice.atOnce}} arbeitende sind zugleich weg. {{practice.seatsKeptFree}} Schulplatz bleibt für deine Befehle frei. Abbauer, Träger und andere kannst du selbst schicken.',
            'Bei eingeschaltetem Schalter bleibt, wer in der Schule gerade einen dieser Berufe gelernt hat, gleich für den Meisterkurs, es sei denn, deine Befehle warten auf ihn.',
          ],
        },
        {
          h: 'Kursdauer',
        },
        {
          p: 'Ein Kurs lehrt einen Beruf zusammen mit einem seiner Produkte. Die Dauer umfasst beide Teile, auch wenn der Schüler den Beruf schon hat.',
        },
        {
          table: {
            head: ['Kurse', 'Dauer'],
            rows: [
              ['Beruf mit einem Grundprodukt', '{{course.tradeSeconds}} s'],
              [
                '[[job:collector|Abbauer]] mit [[good:iron|Eisen]] oder [[good:gold|Gold]]',
                '{{course.oreSeconds}} s',
              ],
              [
                '[[good:armor_leather|Lederrüstung]], [[good:spear_iron|Eisenspeer]], [[good:sword_long|Langschwert]], [[good:javelin|Wurfspeer]], [[good:throwing_axe|Wurfbeil]]',
                '{{course.shortSeconds}} s',
              ],
              ['Beruf mit den meisten anderen Produkten', '{{course.commonSeconds}} s'],
              [
                '[[good:potion_heal_big|Heiltrank]], [[good:crockery|Geschirr]], [[good:armor_chain|Kettenhemd]], [[good:armor_plate|Plattenrüstung]]',
                '{{course.healSeconds}} s',
              ],
              [
                '[[good:handcart|Handkarren]], [[good:crossbow|Armbrust]], Amulette',
                '{{course.handcartSeconds}} s',
              ],
              ['[[good:oxcart|Ochsenkarren]], [[good:caravan|Karawane]]', '{{course.oxcartSeconds}} s'],
              [
                '[[good:ship_small|Schiff]], [[good:ship_big|Großes Schiff]], [[good:catapult|Katapult]]',
                '{{course.shipSeconds}} s',
              ],
            ],
            num: [1],
          },
        },
        {
          h: 'Beruf und Arbeitsplatz',
        },
        {
          p: 'Nach „Beruf wechseln“ verliert der Siedler seinen Arbeitsplatz und bekommt von selbst keinen neuen. Ausnahme sind Schulabgänger, wenn du ihren Schalter im [[article:assistant|Assistenten]] einschaltest.',
        },
        {
          table: {
            head: ['Beruf', 'Gebäude', 'Ohne Gebäude'],
            rows: [
              ['[[job:builder|Bauarbeiter]]', 'nicht nötig', 'Geht selbst zur Baustelle.'],
              ['[[job:scout|Kundschafter]]', 'nicht nötig', 'Folgt Befehlen.'],
              ['[[job:trader|Händler]]', 'nicht nötig', 'Fährt seine [[article:trade|Route]].'],
              ['[[job:civilian|Zivilist]]', 'nicht nötig', 'Arbeitet nicht, wartet auf Zuweisung.'],
              [
                '[[job:collector|Abbauer]], [[job:hunter|Jäger]], [[job:fisher|Fischer]]',
                'wahlweise',
                'Arbeitet von der [[article:work-flag|Arbeitsfahne]] aus, die ihm beim Berufsantritt vor die Füße gesetzt wird.',
              ],
              ['[[job:farmer|Farmer]], [[job:herb_mush_guy|Kräutergärtner]]', 'nötig', 'Bestellt kein Feld.'],
              ['[[job:carrier|Träger]]', 'nötig', 'Trägt nichts.'],
              ['Übrige zivile Berufe', 'nötig', 'Steht untätig herum.'],
            ],
          },
        },
        {
          list: [
            'Rechtsklick auf ein Gebäude („Hier arbeiten“) wechselt sofort den Beruf und gibt den Arbeitsplatz.',
            'Ein Siedler, dessen Beruf das Gebäude beschäftigt, behält ihn und nimmt diesen Platz, auch ein Abbauer, Jäger oder Fischer.',
            'Ein Abbauer, Jäger oder Fischer, der die Voraussetzung für das Handwerk des Gebäudes erfüllt, wird stattdessen dessen Handwerker.',
            'Erfüllt der Siedler die Voraussetzung für diesen Beruf nicht, nimmt er im Gebäude einen freien Trägerplatz, falls es einen gibt.',
            'Ein Soldat nimmt nur einen Platz in seinem Beruf.',
            '„Arbeitsplatz aufheben“ und der Abriss des Gebäudes nehmen den Beruf nicht weg.',
            'Frauen, Kinder und Helden bekommen nie einen Beruf.',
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

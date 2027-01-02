import type { ArticleGroup } from '../article.js';

export const MILITARY: ArticleGroup = {
  group: 'Militär',
  items: [
    {
      id: 'damage',
      name: 'Schadensrechner',
      lead: 'Ein Mensch hat {{health.human}} Gesundheit. Die Tabelle zeigt, was ein Schlag davon abzieht.',
      blocks: [
        {
          data: 'matrix',
        },
        {
          figure: {
            id: 'direction',
            caption: 'Woher der Schlag kommt',
          },
        },
        {
          h: 'Was den Schaden ändert',
        },
        {
          table: {
            head: ['Faktor', 'Wert'],
            rows: [
              [
                '[[article:exp-combat|Kampferfahrung]] des Angreifers (nur Nahkampf)',
                'bis ×{{combat.fightCapFactor}}',
              ],
              ['[[article:exp-combat|Kampferfahrung]] des Ziels', 'bis ×{{combat.fightTakenFactor}}'],
              ['Schlag von der hinteren Flanke', '×{{combat.backSideFactor}}'],
              ['Schlag von hinten', '×{{combat.behindFactor}}'],
            ],
            foot: 'Ein Schlag von vorne oder von der vorderen Flanke ändert den Schaden nicht. Stärke-, Treffer- und Verteidigungsamulett: [[article:draughts|Getränke und Amulette]].',
          },
        },
        {
          list: [
            'Die Erfahrung des Angreifers verstärkt keine Pfeile und Steine und keine Schläge gegen Fahrzeuge und Palisaden. Die Erfahrung des Ziels senkt jeden Schlag und Schuss auf einen Menschen.',
            'Die Schlagrichtung zählt bei Menschen und Monstern, das Verteidigungsamulett nur bei Menschen. Beim Pfeil richtet sich die Richtung nach dem Ort, von dem er abgeschossen wurde.',
            'Ein Soldat mit [[good:sword_short|Kurzschwert]] bei Wikingern, Franken, Byzantinern und Ägyptern trägt einen Schild. Damit nimmt er von einem Hieb von vorn und von den Seiten nur {{combat.shieldTakenPct}}% und hält {{combat.shieldPct}}% der Pfeile von dort auf, auch die aus Gebäuden. Der Schild deckt den Rücken nicht und hält keinen Stein eines Katapults auf. Ein aufgehaltener Pfeil macht keinen Schaden und bringt niemandem Erfahrung. Das Kurzschwert der Sarazenen hat keinen Schild.',
            'Ein Katapult kann kein Amulett der Stärke tragen.',
            'Palisaden nehmen Schaden aus der Spalte Gebäude: [[article:walls|Palisaden und Tore]].',
            'Kinder lassen sich nicht verwunden.',
          ],
        },
        {
          h: 'Waffen der Völker',
        },
        {
          p: 'Die Tabelle rechnet mit den Waffen des Volkes, dessen Wappen du oben im Fenster wählst. Wie sich Waffen und Soldaten der Völker unterscheiden, zeigt [[article:nations|Die Völker im Vergleich]]. Helden haben eigene Werte.',
        },
        {
          h: 'Tiere und Monster',
        },
        {
          p: 'Die Spalte Tier zeigt, was ein wildes Tier abbekommt, die Spalte Monster, was ein Schlangenmensch oder ein Werwolf abbekommt. Ein Drache hat kein Fell und bekommt die Spalte Ohne Rüstung ab, wie ein Mensch ohne Rüstung. Ein Monster trägt weder Rüstung noch Amulett und hat keine Kampferfahrung; die Schlagrichtung zählt wie bei einem Menschen. Der Drache hat {{dragon.hitpoints}} Gesundheit. Kein Stamm bildet ihn aus: Ein Drache steht nur dort, wo eine Karte ihn hinstellt.',
        },
        {
          h: 'Rüstungen',
        },
        {
          data: 'armour',
        },
        {
          p: 'Schwere Waffen und Rüstungen machen langsamer: [[article:walking|Gehtempo]].',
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
      name: 'Soldaten ausrüsten',
      lead: 'Das Heer bewaffnest du mit den Zählern im Fenster Assistent. Die Ausrüstung eines einzelnen Siedlers änderst du in seinem Panel.',
      blocks: [
        {
          p: 'Die Zähler für das Heer und die Einberufung in die Kaserne beschreibt [[article:assistant|Assistent]].',
        },
        {
          h: 'Waffen- und Rüstungsleisten',
        },
        {
          p: 'Jede Soldatenart hat eigene Leisten. Ein Soldat nimmt von links den ersten Gegenstand, den das Lager hat, und übergeht durchgestrichene. Anfangs stehen die stärksten Gegenstände links. Ein Klick streicht einen Gegenstand durch, Ziehen ändert die Reihenfolge.',
        },
        {
          list: [
            'Gibt es keine Waffe, wartet er, und das Fenster zeigt „wartet auf eine Waffe“.',
            'Gibt es keine Rüstung, geht er ohne und legt sie später nur auf deinen Befehl an.',
          ],
        },
        {
          h: 'Rekrut nach der Ausbildung',
        },
        {
          table: {
            head: ['Die Kaserne hat', 'Rekrut'],
            rows: [
              ['Waffe und Rüstung', 'Kommt voll ausgerüstet heraus'],
              ['Nur Waffe oder nur Rüstung', 'Nimmt, was da ist, und holt den Rest aus einem Lager'],
              ['Nichts', 'Holt erst die Waffe, dann die Rüstung'],
            ],
            foot: 'Liegt etwas Besseres von der Leiste in einem Lager in Reichweite, holt der Rekrut es dort, statt das Schlechtere aus der Kaserne zu nehmen.',
          },
        },
        {
          h: 'Sammelpunkt',
        },
        {
          list: [
            'Im Panel der [[building:barracks|Kaserne]] kannst du eine Sammelflagge setzen oder mit Rechtsklick auf den Boden klicken, während nur die Kaserne ausgewählt ist.',
            'Soldaten, die die Kaserne danach ausbildet, gehen zur Flagge, und jeder nimmt seinen eigenen Platz in den Reihen um sie herum als seinen Posten ein. Ein Rekrut, der zuerst eine Waffe holt, beendet diesen Weg an der Flagge.',
            'Ohne Flagge bleiben neue Soldaten an der Tür der Kaserne.',
          ],
        },
        {
          h: 'Was die Kaserne lagert',
        },
        {
          table: {
            head: ['Ware', 'Wie viele'],
            rows: [
              [
                'Jede Waffe, Rüstung, [[good:shoes|Schuhe]], [[good:mead|Met]], [[good:spice|Gewürze]], jeder Trank und jedes Amulett',
                '{{barracks.gearStock}}',
              ],
              ['Nahrung', '{{barracks.foodStock}}'],
              ['[[good:coin|Münze]]', '{{barracks.coinStock}}'],
            ],
            num: [1],
            foot: 'Ware, der du Vorrang gibst, holen die Träger der Kaserne selbst aus den Lagern: [[article:hauling|Träger und Lager]].',
          },
        },
        {
          h: 'Von Hand ändern',
        },
        {
          table: {
            head: ['Wer', 'Kann wechseln'],
            rows: [
              ['Soldat', 'Waffe, Rüstung, Schuhe, Ausrüstung'],
              ['Mann mit Beruf', 'Werkzeug, Schuhe, Ausrüstung'],
              ['Held', 'Nur Rucksack: [[article:heroes|Helden]]'],
              ['Frau, Kind', 'Nichts'],
            ],
          },
        },
        {
          list: [
            'Eine neue Waffe ändert sofort die Soldatenart. Legt er die Waffe ab, wird er ein einfacher [[job:soldier_unarmed|Soldat]].',
            'Ein gebrauchter Gegenstand behält seine Abnutzung. Beim Tauschen oder Ablegen kehrt er ins Lager zurück, und stirbt sein Besitzer, liegt er auf dem Boden. Sind weniger als {{gear.keptPct}}% übrig, geht er verloren.',
            'Im Lager und in einem Haufen auf dem Boden werden gebrauchte Stücke einer Ware zusammengezählt: Zwei abgetragene Paar Schuhe können ein neues ergeben, und der Rest bleibt als abgetragenes Paar oder geht unter {{gear.keptPct}}% verloren. Auch beim Siedler: Ein gebrauchtes Stück, das er holt, füllt das auf, das er hat. Zwei halbe Tränke ergeben einen vollen auf einem Platz. Siedler nehmen zuerst ganze Stücke. Werkstätten, Bau und Handel verwenden nur ganze.',
            'Waffen, Rüstungen und Amulette nutzen sich nicht ab und kehren immer ins Lager zurück.',
          ],
        },
        {
          h: 'Wer bessere Waffen tragen darf',
        },
        {
          p: 'Jeder Soldat nimmt jede Waffe aus dem Lager, egal wie erfahren er ist. Die Grenze liegt bei der Herstellung: [[good:spear_iron|Eisenspeer]] und [[good:sword_long|Langschwert]] macht nur ein erfahrener [[job:smith|Schmied]], den [[good:bow_long|Langbogen]] nur ein erfahrener [[job:armorer|Waffenbauer]]. Die [[good:crossbow|Armbrust]] verlangt noch mehr Erfahrung, und nur die Franken stellen sie her. Wie viel Erfahrung nötig ist, steht auf der Karte jeder dieser Waffen.',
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
      name: 'Treffen und Schießen',
      lead: 'Ein Nahkampfschlag geht nur daneben, wenn das Ziel schon mehr als {{aim.meleeFollow}} Hexfelder aus der Waffenreichweite heraus ist. Je öfter ein Bogenschütze getroffen hat, desto genauer schießt er.',
      blocks: [
        {
          h: 'Fernwaffen',
        },
        {
          table: {
            head: ['Waffe', 'Normale Reichweite', 'Reichweite im Turm', 'Bleibt zum Schuss stehen auf'],
            rows: [
              [
                '[[good:bow_short|Kurzbogen]]',
                '{{shortBow.min}}-{{shortBow.max}}',
                '0-{{shortBow.towerMax}}',
                '{{shortBow.min}}-{{shortBow.standoff}}',
              ],
              [
                '[[good:bow_long|Langbogen]]',
                '{{longBow.min}}-{{longBow.max}}',
                '0-{{longBow.towerMax}}',
                '{{longBow.min}}-{{longBow.standoff}}',
              ],
              [
                '[[good:crossbow|Armbrust]]',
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
            foot: 'Reichweite in Hexfeldern. Ein Bogenschütze, der auf ein Ziel zugeht, bleibt etwas näher stehen, als er reicht, damit ihm das Ziel nicht aus der Reichweite läuft. Auf Ziele näher als die untere Grenze der Reichweite schießt er nicht, außer er steht im Turm. Das Schusstempo, auch für Jägerbogen und Katapult, zeigt die Tabelle unter [[article:damage|Schadensrechner]].',
          },
        },
        {
          h: 'Genauigkeit',
        },
        {
          table: {
            head: ['Punkte', 'Chance auf genauen Schuss'],
            rows: [
              ['0', '{{aim.basePct}}%'],
              ['50', '{{aim.samplePct}}%'],
              ['{{aim.noSpreadPoints}}+', 'Immer im Ziel'],
            ],
            num: [0, 1],
            foot: 'Jeder Punkt [[article:exp-combat|Kampferfahrung]] bringt 1% mehr, auch Punkte aus dem Exerzieren und aus Kämpfen mit einer anderen Waffe. Ab {{aim.noSpreadPoints}} Punkten landet auch ein ungenauer Pfeil im Ziel. Das [[article:catapult|Katapult]] zählt eigene Treffer, aber nach derselben Tabelle. Helden treffen immer. Die Armbrust bringt {{crossbow.aimPct}} Prozentpunkte dazu. Ein müder Schütze verliert {{fatigue.tiredAimPct}} Prozentpunkte, einer ohne Kondition {{fatigue.spentAimPct}}: [[article:needs|Bedürfnisse]].',
          },
        },
        {
          h: 'Streuung ungenauer Pfeile',
        },
        {
          list: [
            'Ein ungenauer Pfeil landet nah am Ziel: vom [[good:bow_short|Kurzbogen]] bis {{aim.spreadShort}} Hexfelder daneben, vom [[good:bow_long|Langbogen]] bis {{aim.spreadLong}}, von der [[good:crossbow|Armbrust]] bis {{aim.spreadCrossbow}}, vom Langbogen im Turm bis {{aim.spreadTower}}. Die Streuung wächst mit der Entfernung.',
            'Ein ungenauer Pfeil kann einen anderen Feind dort verletzen, wo er einschlägt.',
            'Stirbt das Ziel, während der Schütze spannt, fliegt der Pfeil trotzdem dorthin, wo es fiel, und kann dort einen anderen Feind verletzen. Ein solcher Pfeil verbraucht weder [[good:greek_fire|Griechisches Feuer]] noch [[good:poison|Gift]].',
            'Pfeile verletzen weder Eigene noch Verbündete oder Neutrale.',
            'Ein Bogenschütze hält vor einen laufenden Feind, ein Gebäude schießt dorthin, wo der Feind beim Schuss gerade ist.',
            'Ein [[article:pyramid|Sandsturm]] trägt einen Teil der Pfeile vom Ziel ab, selbst die eines Schützen, der nie verfehlt.',
          ],
        },
        {
          h: 'Armbrust',
        },
        {
          list: [
            'Die [[good:crossbow|Armbrust]] ist die Stufe über dem Langbogen. Nur die Franken stellen sie her: Ihr [[job:armorer|Waffenbauer]] baut eine in der [[building:work_armory_01|Waffenhütte 2]] aus {{crossbow.wood}} [[good:wood|Holz]] und {{crossbow.iron}} [[good:iron|Eisen]] und braucht dafür mehr Erfahrung als für den Langbogen. Jedes Volk kann eine erbeutete Armbrust lagern und tragen.',
            'Sie trifft hart, aber selten: alle {{crossbow.seconds}} s, der Langbogen alle {{longBow.seconds}} s. Ein Armbrustschütze trägt sie geladen, darum fliegt sein erster Bolzen, sobald er gezielt hat. Danach lädt er sie {{crossbow.reloadSeconds}} s lang: Er steht wehrlos da und marschiert erst los, wenn er fertig ist.',
            'Am besten wirkt sie gegen Stahl. Einem Feind im [[good:armor_chain|Kettenhemd]] nimmt ein Bolzen {{crossbow.chainDamage}} Gesundheit, ein Pfeil des Langbogens {{longBow.chainDamage}}, einem Feind ohne Rüstung {{crossbow.damage}} und {{longBow.damage}}. Ein Bolzen fliegt schneller als ein Pfeil und fast gerade, und die Trefferchance liegt {{crossbow.aimPct}} Prozentpunkte höher als mit einem Bogen.',
            'Sonst kämpft ein Armbrustschütze wie ein Bogenschütze: Er kann danebenschießen, seine Bolzen brennen durch [[good:greek_fire|Griechisches Feuer]] und vergiften, wenn er [[good:poison|Gift]] trägt, und vor einem Bolzen schützt dasselbe wie vor einem Pfeil: ein Schild, der Pfeilblock eines Volkes oder ein [[good:potion_agility|Trank des Verschwimmens]].',
          ],
        },
        {
          h: 'Wurfspeer',
        },
        {
          list: [
            'Ein [[good:javelin|Wurfspeer]] kommt in einen Taschenplatz. Ein Soldat oder Held, der auf einen Feind zugeht, bleibt {{javelin.min}}-{{javelin.max}} Felder vor ihm stehen und wirft, bevor er in den Nahkampf geht.',
            'Ein Wurf nimmt einem Feind ohne Rüstung {{javelin.damage}} Gesundheit, durch Rüstung weniger. Gebäuden, Palisaden und Fahrzeugen schadet er nicht. Ein Wurfspeer reicht für {{javelin.throws}} Würfe mit {{javelin.cooldown}} s Pause dazwischen.',
            'Nur die Sarazenen stellen ihn her: Ihr Schmied schmiedet einen in der Schmiede aus {{javelin.wood}} [[good:wood|Holz]] und {{javelin.iron}} [[good:iron|Eisen]]. Jedes Volk kann einen erbeuteten Wurfspeer lagern, tragen und werfen.',
            'Der Schalter Wurfspeere des Assistenten schickt jeden Soldaten mit Schwert oder Speer nach einem, Bogen- und Armbrustschützen erst, wenn du ihre Waffe in der Liste darunter einschaltest. Wer einen [[good:bow_short|Kurzbogen]] trägt, schießt auch aus der Nähe und wirft deshalb nie. Ein Volk, das keine Wurfspeere herstellt, sieht den Schalter, sobald es einen im Lager hat.',
            'Geworfen wird auf Menschen und Tiere, nie auf Gebäude, Palisaden oder Fahrzeuge. Ein Bogenschütze, dessen Bogen den Feind erreicht, schießt stattdessen, und ein Soldat auf einem Turm wirft nicht.',
            'Ein Wurf trifft immer, auch im [[article:pyramid|Sandsturm]], außer das Ziel fällt vorher oder verschwindet in einem Gebäude. Er bringt keine Kampferfahrung.',
            'Ein Wurf vergiftet das Opfer, wenn der Werfer [[good:poison|Gift]] trägt, brennt aber nie durch [[good:greek_fire|Griechisches Feuer]], das dabei unverbraucht bleibt. Weder ein Schild noch der Pfeilblock eines Volkes noch ein [[good:potion_agility|Trank des Verschwimmens]] schützt vor einem Wurf.',
          ],
        },
        {
          h: 'Wurfbeil',
        },
        {
          list: [
            'Ein [[good:throwing_axe|Wurfbeil]] kommt in einen Taschenplatz. Ein Soldat oder Held, der auf einen Feind zugeht, bleibt {{throwingAxe.min}}-{{throwingAxe.max}} Felder vor ihm stehen und wirft, bevor er in den Nahkampf geht.',
            'Ein Wurf nimmt einem Feind ohne Rüstung {{throwingAxe.damage}} Gesundheit, durch Rüstung weniger. Gebäuden, Palisaden und Fahrzeugen schadet er nicht. Ein Wurfbeil reicht für {{throwingAxe.throws}} Würfe mit {{throwingAxe.cooldown}} s Pause dazwischen. Wer auch einen [[good:javelin|Wurfspeer]] trägt, wartet auf jeden für sich.',
            'Jeder Treffer betäubt einen Menschen oder ein Tier, das ihn überlebt, für {{throwingAxe.stun}} s: Es geht nicht und kämpft nicht, und der Werfer kommt inzwischen näher. Wer floh oder auf Befehl ging, geht weiter, sobald er zu sich kommt. Jeder Treffer beginnt die Betäubung von vorn, aber die Pause zwischen zwei Würfen ist länger, ein einzelner Werfer hält also niemanden endlos fest. Ein Fahrzeug wird nie betäubt, ein Gefrorener bleibt gefroren.',
            'Nur die Wikinger stellen es her: Ihr Schmied schmiedet eines in der Schmiede aus {{throwingAxe.wood}} [[good:wood|Holz]] und {{throwingAxe.iron}} [[good:iron|Eisen]]. Jedes Volk kann ein erbeutetes Wurfbeil lagern, tragen und werfen.',
            'Der Schalter Wurfbeile des Assistenten schickt jeden Soldaten mit Schwert oder Speer nach einem, Bogen- und Armbrustschützen erst, wenn du ihre Waffe in der Liste darunter einschaltest. Wer einen [[good:bow_short|Kurzbogen]] trägt, schießt auch aus der Nähe und wirft deshalb nie. Ein Volk, das keine Wurfbeile herstellt, sieht den Schalter, sobald es eines im Lager hat.',
            'Sonst wird es wie der Wurfspeer geworfen: auf Menschen und Tiere, nie von einem Turm; es trifft immer, bringt keine Kampferfahrung, vergiftet, wenn der Werfer [[good:poison|Gift]] trägt, brennt nie durch [[good:greek_fire|Griechisches Feuer]], und weder Schild noch Pfeilblock eines Volkes noch [[good:potion_agility|Trank des Verschwimmens]] schützt davor.',
          ],
        },
        {
          h: 'Turmposten',
        },
        {
          list: [
            'Einen Bogenschützen auf dem Posten kann niemand treffen. Feinde können nur auf den Turm schießen.',
            'Die Reichweite auf dem Turm zählt ab der nächsten Turmwand. Auf dem Turm reicht jeder Bogen mindestens so weit wie der am weitesten schießende Bogen am Boden.',
            'Auf dem Turm schießt ein Bogenschütze {{tower.paceTimes}}-mal so schnell wie am Boden. Bei gleicher Erfahrung richtet er ein Mehrfaches des Schadens eines Zivilisten an, der sich drinnen versteckt. Auf dem Posten sammelt ein Bogenschütze so schnell Erfahrung wie am Boden, und hungrig wird er auch nicht schneller.',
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
      name: 'Soldatenmodi',
      lead: 'Der Modus sagt, ob ein Soldat selbst Feinde sucht und wie weit er ihnen folgt. Neue Soldaten und Helden stehen im Modus Verteidigung.',
      blocks: [
        {
          figure: {
            id: 'leash',
            caption: 'Wie weit er verfolgt',
          },
        },
        {
          p: 'Im Modus Ignorant lässt ein Soldat ein Ziel los, das sich mehr als {{stance.ignoreLeash}} Hexfelder von seinem Haltepunkt entfernt hat.',
        },
        {
          table: {
            head: ['Modus', 'Sucht Feinde', 'Radius', 'Gibt auf, wenn', 'Wenn er getroffen wird'],
            rows: [
              [
                'Angriff',
                'Um sich herum',
                '{{stance.search}} oder die Reichweite der Waffe, wenn größer',
                'Ziel stirbt oder ist unerreichbar',
                'Geht auf den Angreifer los',
              ],
              [
                'Verteidigung',
                'Um den Haltepunkt',
                '{{stance.search}} oder die Reichweite der Waffe, wenn größer',
                'Ziel entfernt sich mehr als {{stance.defendLeash}} vom Haltepunkt',
                'Geht auf den Angreifer los',
              ],
              [
                'Ignorant',
                'Nur in Waffenreichweite, geht nicht heran',
                'Waffenreichweite',
                'Ziel entfernt sich mehr als {{stance.ignoreLeash}} vom Haltepunkt',
                'Bleibt stehen',
              ],
              [
                'Abwarten',
                'Sucht niemanden',
                'Keiner',
                'Kämpft nie von sich aus',
                'Bleibt stehen und schlägt nicht zurück',
              ],
            ],
            foot: 'Entfernungen in Hexfeldern. Der Haltepunkt ist der Ort, an dem der Soldat stand, als du den Modus gewechselt hast. Ein Bewegungs- oder Angriffsbefehl setzt ihn neu.',
          },
        },
        {
          list: [
            'Ein Soldat im Modus Angriff kehrt zum Haltepunkt zurück, wenn er mehr als {{stance.attackReturn}} Hexfelder davon entfernt zu kämpfen aufhört.',
            'Ein Soldat entdeckt Feinde auch im [[article:fog|Nebel]].',
            'Ein Angriffsbefehl wirkt in jedem Modus.',
            'Ein Bogenschütze auf dem Posten schießt in jedem Modus außer Abwarten auf alles in Reichweite.',
            'Abwarten gibt es nur für Soldaten und Helden. Es passt zu einem Hinterhalt: Niemand verrät sich vor deinem Befehl.',
            'Nach einem normalen Bewegungsbefehl geht der Soldat weiter, auch wenn ihn jemand schlägt. Bei „Unterwegs angreifen“ stellt er sich dem Angreifer.',
          ],
        },
        {
          h: 'Wen er zuerst angreift',
        },
        {
          p: 'Ein Soldat schlägt zuerst die, die sich wehren können: Soldaten, Helden, Katapulte, Türme und schießende Gebäude. Zivilisten, übrige Gebäude und unbewaffnete Fahrzeuge kommen später dran.',
        },
        {
          p: 'Palisaden und die Mauer greift ein Soldat nicht von selbst an: [[article:walls|Palisaden und Tore]].',
        },
        {
          h: 'Wer auf Schläge reagiert',
        },
        {
          table: {
            head: ['Wer', 'Entfernung zum Verwundeten', 'Was er tut'],
            rows: [
              [
                'Soldaten und Helden im Modus Angriff oder Verteidigung',
                '{{stance.soldierAlarm}}',
                'Gehen auf den Angreifer los',
              ],
              ['Soldaten und Helden im Modus Ignorant', '-', 'Schlagen nur, was in Waffenreichweite ist'],
              [
                'Zivilisten und Kundschafter',
                '{{stance.peopleAlarm}}',
                'Fliehen {{stance.fleeMin}}-{{stance.fleeMax}} Hexfelder und kehren zur Arbeit zurück',
              ],
            ],
            num: [1],
            foot: 'Entfernung in Hexfeldern. Nur ein Schlag gegen einen Menschen alarmiert, nicht gegen ein Gebäude oder Tier.',
          },
        },
        {
          h: 'Zivilisten',
        },
        {
          list: [
            'Zivilisten kämpfen nicht. Den Modus stellst du nur bei Soldaten und Helden ein.',
            'Ein Zivilist flieht nicht schon beim Anblick eines Feindes.',
            'Auf der Flucht wirft ein Zivilist getragene Ware ab, und der Träger lässt seinen Karren stehen.',
          ],
        },
        {
          h: 'Schalter „Essen und Schlafen“',
        },
        {
          p: 'Bei „Verboten“ geht ein Soldat nicht von selbst essen, schlafen oder beten. Er isst nicht einmal, was er trägt, oder aus dem Turmvorrat, und Hunger unterbricht keinen langen Befehl. Für Met hält er nur an, wenn kein Feind in der Nähe ist. Dasselbe gilt für Nahrung und Proviant in seinem Gepäck. Met bremst seinen Hunger nur, ohne Tränke oder Essen im Gepäck verhungert er am Ende. Da hilft der Befehl Iss oder das Zurückschalten auf „Erlaubt“.',
        },
        {
          p: 'Tränke, Amulette und die Befehle Iss, Schlaf, Bete wirken in beiden Stellungen. Im Befehlsmenü heißen die Stellungen „Erlaube Soldaten Regeneration“ und „Verbiete Soldaten Regeneration“.',
        },
        {
          h: 'Ruhe nahe am Kampf',
        },
        {
          table: {
            head: ['Was in der Nähe ist', 'Hexfelder', 'Der Soldat'],
            rows: [
              ['Kampf', 'bis {{alert.restClearance}}', 'Schläft, betet und redet nicht'],
              [
                'Feindlicher Soldat im Angriff oder in der Verteidigung, auf der Karte sichtbar',
                'bis {{alert.standTo}}',
                'Ebenso',
              ],
            ],
            foot: 'Essen geht er erst, wenn die Energie auf {{need.criticalPct}}% sinkt. Im Modus Ignorant ruht ein Soldat ganz normal.',
          },
        },
      ],
      see: ['article:defence', 'article:aim', 'article:fog', 'article:needs'],
    },
    {
      id: 'heroes',
      name: 'Helden',
      lead: 'Helden kommen von der Karte. Man kann sie weder ausbilden noch ihren Beruf wechseln.',
      blocks: [
        {
          table: {
            head: ['Eigenschaft', 'Soldat', 'Held'],
            rows: [
              ['Sichtweite in Hexfeldern', '{{vision.soldier}}', '{{vision.hero}}'],
              ['Genauigkeit mit dem Bogen', 'Steigt mit der Kampferfahrung', 'Immer genau'],
              ['Kampferfahrung', 'Steigt', 'Steigt nur, wenn die Mission es erlaubt'],
              ['Essen und Schlaf', 'Braucht er', 'Braucht er nicht'],
              [
                'Waffe, Rüstung, Schuhe',
                'Austauschbar, Schuhe nutzen sich ab',
                'Fest, Schuhe nutzen sich nicht ab',
              ],
              ['Gewicht der Ausrüstung', 'Bremst', 'Bremst nicht'],
              ['Wohnhaus und Arbeitsplatz', 'Möglich', 'Keine'],
              ['Magische Kiste', 'Öffnet er nicht', 'Öffnet er'],
            ],
          },
        },
        {
          h: 'Heldenwaffen',
        },
        {
          table: {
            head: ['Held', 'Waffe', 'Rüstung'],
            rows: [
              ['[[job:hero_spear_siegfried|Sigurd]]', 'Speer', '[[good:armor_plate|Plattenrüstung]]'],
              ['[[job:hero_sword_bjarni|Bjarni]]', 'Schwert', '[[good:armor_chain|Kettenhemd]]'],
              ['[[job:hero_saber_hatschi|Hatschi]]', 'Säbel', '[[good:armor_chain|Kettenhemd]]'],
              ['[[job:heroine_bow_xena|Cyra]]', 'Bogen', '[[good:armor_leather|Lederrüstung]]'],
            ],
            foot: 'Reichweite, Schlagtempo und Schaden zeigt die Tabelle unter [[article:damage|Schadensrechner]], wenn du dort die Helden einschaltest. Helden eines anderen Stammes kämpfen etwas anders: wähle oben im Fenster sein Wappen.',
          },
        },
        {
          h: 'Rucksack',
        },
        {
          list: [
            'In den Rucksack nimmt ein Held nur: [[good:amulet_strength|Stärkeamulett]], [[good:amulet_defense|Verteidigungsamulett]], [[good:amulet_crithit|Trefferamulett]], [[good:amulet_speed|Windamulett]], [[good:amulet_frost|Frostamulett]], [[good:amulet_fire|Feueramulett]], [[good:amulet_thunder|Donneramulett]], [[good:desert_cloak|Wüstenumhang]], [[good:balm_heal|Heilbalsam]], [[good:poison|Gift]], [[good:potion_heal_small|Kleiner Heiltrank]], [[good:potion_heal_big|Heiltrank]], [[good:potion_berserker|Berserkertrank]], [[good:potion_agility|Trank des Verschwimmens]], [[good:javelin|Wurfspeer]], [[good:throwing_axe|Wurfbeil]].',
          ],
        },
      ],
      see: ['article:damage', 'article:chests', 'article:fog', 'article:exp-combat'],
    },
    {
      id: 'defence',
      name: 'Türme und Verteidigungsmodus',
      lead: 'Ein Gebäude im Verteidigungsmodus schießt von selbst auf Feinde. Jede Person, die sich drinnen versteckt, bringt {{shelter.shotsPerSeat}} Schuss pro Sekunde.',
      blocks: [
        {
          h: 'Verteidigungsmodus',
        },
        {
          list: [
            '„Verteidigungsmodus starten“ wirkt auf ein Gebäude, „Ganzes Dorf“ auf alle Verteidigungsgebäude.',
            'Den Modus startest du selbst. Ein Angriff auf das Dorf löst ihn nicht aus.',
            'Er endet nicht von selbst, sondern läuft, bis du „Verteidigungsmodus stoppen“ klickst oder das Gebäude zerstört ist.',
          ],
        },
        {
          h: 'Wer sich versteckt',
        },
        {
          list: [
            'Zivilisten, Frauen und Kinder laufen zum nächsten Gebäude mit freiem Platz, das sie zu Fuß erreichen.',
            'Soldaten, Helden und [[job:scout|Kundschafter]] bleiben draußen.',
            'Wer keinen Platz findet, arbeitet weiter.',
            'Im Verteidigungsmodus bricht ein Siedler Essen und Schlaf ab. Drinnen arbeitet er nicht und isst, was er bei sich hat oder was das Gebäude vorrätig hat.',
            'Wer drinnen ist, lässt sich nicht angreifen.',
            'Wird das Gebäude zerstört, kommen alle heraus, die sich drinnen versteckt haben.',
          ],
        },
        {
          h: 'Verteidigungsgebäude',
        },
        {
          table: {
            head: ['Gebäude', 'Plätze', 'Schüsse pro Sekunde'],
            rows: [
              ['[[building:headquarters|Hauptquartier]]', '{{shelter.hq}}', '{{shelter.hqShots}}'],
              [
                '[[building:tower_02|Wachturm 3]] (Byzantiner)',
                '{{shelter.tower3}}',
                '{{shelter.tower3Shots}}',
              ],
              ['[[building:tower_01|Wachturm 2]]', '{{shelter.tower2}}', '{{shelter.tower2Shots}}'],
              ['[[building:tower|Turm]] (Sarazenen)', '{{shelter.tower}}', '{{shelter.towerShots}}'],
              ['[[building:tower_00|Wachturm 1]]', '{{shelter.tower1}}', '{{shelter.tower1Shots}}'],
              ['[[building:barracks|Kaserne]]', '{{shelter.barracks}}', '{{shelter.barracksShots}}'],
            ],
            num: [1, 2],
            foot: 'Schüsse pro Sekunde bei vollem Gebäude. Die Posten der Bogenschützen, die die Karte des Turms zeigt, belegen keine Plätze zum Verstecken. Ein im Turm beschäftigter Bogenschütze schießt von selbst, ohne Verteidigungsmodus: [[article:aim|Treffen und Schießen]].',
          },
        },
        {
          h: 'Pfeile aus Gebäuden',
        },
        {
          p: 'Wie viel ein Pfeil abzieht, zeigt die Zeile „Pfeile aus Gebäuden“ in der Tabelle unter [[article:damage|Schadensrechner]].',
        },
        {
          list: [
            'Ein Gebäude schießt {{shelter.range}} Hexfelder weit ab der nächsten Wand, auch auf Feinde direkt an den Mauern.',
            'Ein Gebäude schießt auch auf Feinde im Nebel.',
            'Die Pfeile kosten nichts.',
            'Es schießt zuerst auf Soldaten und Helden, auf Zivilisten erst ganz zuletzt.',
          ],
        },
        {
          h: 'Verteidigungserfahrung',
        },
        {
          list: [
            'Jeden Pfeil aus einem Gebäude schießt eine der Personen, die sich drinnen verstecken. Ohne Erfahrung fliegen {{aim.basePct}}% ihrer Pfeile genau ins Ziel. Jeder Punkt Verteidigungserfahrung bringt 1% mehr, bei vollen {{defence.capPoints}} Punkten sind es {{defence.capPct}}%.',
            'Einen Feind nahe der Gebäudemitte trifft jeder Pfeil. Weiter weg zählt die Treffsicherheit, auch an den äußeren Mauern eines großen Gebäudes.',
            'Ein Pfeil, der jemanden verwundet, bringt dem Schützen {{defence.arrowPoints}} Punkte, ein Treffer auf ein Gebäude, eine [[article:walls|Palisade]] oder ein [[article:vehicles|Fahrzeug]] {{combat.fightStructurePct}}% davon. Je mehr Punkte, desto langsamer kommen neue dazu. Mit einem [[good:parchment|Pergament]] in der Tasche bekommt der Schütze ×{{parchment.factor}}.',
            'Wer mehr [[article:exp-combat|Kampferfahrung]] hat, etwa ein [[job:hunter|Jäger]] oder ein ehemaliger Soldat, zielt mit dieser.',
            'Die Verteidigungserfahrung zeigt das Siedlerfenster in der Zeile "Verteidigung". Sie wird nicht zu Kampferfahrung.',
            'Müdigkeit verschlechtert die Treffsicherheit der Versteckten nicht.',
          ],
        },
        {
          p: '[[tribe:1|Wikinger]] sammeln ×{{nation.viking.fightXpFactor}} Punkte Verteidigungserfahrung. Alle anderen Nationen lernen die Verteidigung im üblichen Tempo.',
          when: 'nation.viking.fightXpFactor',
        },
        {
          h: 'Turmvorrat',
        },
        {
          table: {
            head: ['Turm', 'Fasst Met', 'Fasst Nahrung', 'Fasst je Waffenart'],
            rows: [
              ['[[building:tower_00|Wachturm 1]]', '{{tower1.mead}}', '{{tower1.food}}', '{{tower1.weapon}}'],
              ['[[building:tower_01|Wachturm 2]]', '{{tower2.mead}}', '{{tower2.food}}', '{{tower2.weapon}}'],
              [
                '[[building:tower_02|Wachturm 3]] (Byzantiner)',
                '{{tower3.mead}}',
                '{{tower3.food}}',
                '{{tower3.weapon}}',
              ],
              ['[[building:tower|Turm]] (Sarazenen)', '{{tower.mead}}', '{{tower.food}}', '{{tower.weapon}}'],
            ],
            num: [1, 2, 3],
            foot: 'Posten und Trägerplätze zeigt die Karte des Turms. Ein Turm fasst so viele [[good:spice|Gewürze]] wie Met.',
          },
        },
        {
          h: 'Türme',
        },
        {
          data: 'towers',
        },
        {
          h: 'Turmbesatzung',
        },
        {
          list: [
            'Alle Schützen teilen sich dieselben Posten: [[job:soldier_bow_short|Kurzbogenschütze]], [[job:soldier_bow_long|Langbogenschütze]] und [[job:soldier_crossbow|Armbrustschütze]] können jeden davon besetzen, in beliebiger Mischung. Du teilst ihn zu wie einem Arbeitsplatz.',
            'Ein Bogenschütze auf dem Posten kann seinen Bogen gegen einen anderen Bogen oder eine Armbrust tauschen. Er verliert den Posten, wenn er ein Schwert oder einen Speer nimmt.',
            'Die Besatzung isst aus dem Turmvorrat und schläft auf dem Posten. Zum Essen kommt sie erst herunter, wenn der Vorrat leer ist.',
            'Der Assistent holt die Bogenschützen nur für [[good:mead|Met]], [[good:spice|Gewürze]] und [[good:greek_fire|Griechisches Feuer]] vom Turm, für das Feuer immer nur einen Mann je Turm. Andere Ausrüstung gibst du ihnen selbst in Auftrag.',
            '„Garnison abziehen“ holt die Bogenschützen aus dem Turm und wählt sie aus, damit du ihnen gleich einen Befehl geben kannst. Auch ein Bewegungsbefehl holt einen Bogenschützen vom Posten.',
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
      name: 'Palisaden und Tore',
      lead: 'Eine Palisade verliert den ganzen Schaden eines Schlags aus der Spalte Gebäude, ohne Teilen oder Runden. Jeder Schlag und Schuss, der einem Gebäude schadet, schadet also auch ihr.',
      blocks: [
        {
          table: {
            head: ['Element', 'Gesundheit', 'Reparatur je Arbeitsschlag', 'Kosten'],
            rows: [
              ['Palisadenabschnitt', '{{wall.segmentHp}}', '{{wall.segmentRepair}}', '1 [[good:wood|Holz]]'],
              ['Tor', '{{wall.gateHp}}', '{{wall.gateRepair}}', 'Kostenlos, entsteht aus Abschnitten'],
            ],
            num: [1, 2],
            foot: 'Reparatur kostet nichts. Einen Abschnitt repariert immer nur ein Bauarbeiter zur Zeit.',
          },
        },
        {
          h: 'Bau eines Tors',
        },
        {
          list: [
            'Ein Tor belegt {{wall.gateSegments}} deiner fertigen Abschnitte in gerader Linie. Jeder braucht mindestens {{wall.gateMinHealthPct}}% Gesundheit und ebenen Boden, und im Durchgang darf niemand stehen.',
            'Das Tor entsteht sofort, geschlossen und mit voller Gesundheit, auch wenn die Abschnitte beschädigt waren.',
          ],
        },
        {
          h: 'Tormodi',
        },
        {
          table: {
            head: ['Modus', 'Wirkung'],
            rows: [
              ['Öffnen', 'Alle kommen durch, auch Feinde'],
              ['Schließen', 'Niemand kommt durch, auch Eigene nicht'],
              [
                'Automatisch',
                'Offen. Schließt, wenn ein Feind auf {{wall.gateEnemyNear}} Hexfelder herankommt, und öffnet, wenn er wieder weg ist',
              ],
            ],
            foot: 'Das Tor schließt bei jedem Menschen oder Fahrzeug eines Spielers, mit dem du Krieg hast, auch bei Zivilisten. Tiere schließen es nicht.',
          },
        },
        {
          list: ['Das Tor schließt erst, wenn niemand im Durchgang steht.'],
        },
        {
          h: 'Wie schnell eine Palisade fällt',
        },
        {
          table: {
            head: [
              'Waffe',
              'Gesundheit je Schlag',
              'Mit Stärkeamulett',
              'Schläge: Abschnitt',
              'Schläge: Tor',
              'Dauer: Abschnitt',
            ],
            rows: [
              [
                '[[building:catapult|Katapult]]',
                '{{wall.catapult.blow}}',
                '-',
                '{{wall.catapult.segmentHits}}',
                '{{wall.catapult.gateHits}}',
                '{{wall.catapult.segmentSeconds}}',
              ],
              [
                'Held im Nahkampf',
                '{{wall.hero.blow}}',
                '{{wall.hero.strongBlow}}',
                '{{wall.hero.segmentHits}}',
                '{{wall.hero.gateHits}}',
                '{{wall.hero.segmentSeconds}}',
              ],
              [
                '[[good:spear_iron|Eisenspeer]]',
                '{{wall.ironSpear.blow}}',
                '{{wall.ironSpear.strongBlow}}',
                '{{wall.ironSpear.segmentHits}}',
                '{{wall.ironSpear.gateHits}}',
                '{{wall.ironSpear.segmentSeconds}}',
              ],
              [
                '[[good:sword_long|Langschwert]]',
                '{{wall.longSword.blow}}',
                '{{wall.longSword.strongBlow}}',
                '{{wall.longSword.segmentHits}}',
                '{{wall.longSword.gateHits}}',
                '{{wall.longSword.segmentSeconds}}',
              ],
              [
                '[[good:sword_short|Kurzschwert]]',
                '{{wall.shortSword.blow}}',
                '{{wall.shortSword.strongBlow}}',
                '{{wall.shortSword.segmentHits}}',
                '{{wall.shortSword.gateHits}}',
                '{{wall.shortSword.segmentSeconds}}',
              ],
              [
                '[[good:spear_wooden|Holzspeer]]',
                '{{wall.woodenSpear.blow}}',
                '{{wall.woodenSpear.strongBlow}}',
                '{{wall.woodenSpear.segmentHits}}',
                '{{wall.woodenSpear.gateHits}}',
                '{{wall.woodenSpear.segmentSeconds}}',
              ],
              [
                '[[good:crossbow|Armbrust]]',
                '{{wall.crossbow.blow}}',
                '{{wall.crossbow.strongBlow}}',
                '{{wall.crossbow.segmentHits}}',
                '{{wall.crossbow.gateHits}}',
                '{{wall.crossbow.segmentSeconds}}',
              ],
              [
                '[[good:bow_long|Langbogen]]',
                '{{wall.longBow.blow}}',
                '{{wall.longBow.strongBlow}}',
                '{{wall.longBow.segmentHits}}',
                '{{wall.longBow.gateHits}}',
                '{{wall.longBow.segmentSeconds}}',
              ],
              [
                '[[good:bow_short|Kurzbogen]]',
                '{{wall.shortBow.blow}}',
                '{{wall.shortBow.strongBlow}}',
                '{{wall.shortBow.segmentHits}}',
                '{{wall.shortBow.gateHits}}',
                '{{wall.shortBow.segmentSeconds}}',
              ],
              [
                'Fäuste',
                '{{wall.fist.blow}}',
                '{{wall.fist.strongBlow}}',
                '{{wall.fist.segmentHits}}',
                '{{wall.fist.gateHits}}',
                '{{wall.fist.segmentSeconds}}',
              ],
              ['Pfeile aus Gebäuden', '{{wall.houseBow.blow}}', '-', '-', '-', '-'],
            ],
            num: [1, 2, 3, 4, 5],
            foot: 'Dauer für einen Soldaten. Ein Gebäude schießt nicht auf Palisaden, nur ein verirrter Pfeil trifft sie. Katapulte und Gebäude können kein Amulett der Stärke tragen. Cyra nimmt der Palisade {{wall.heroBow.blow}} Gesundheit pro Schuss, die Cyra der Franken {{wall.frankHeroBow.blow}}.',
          },
        },
        {
          list: [
            'Kampferfahrung verstärkt Schläge gegen Palisaden nicht.',
            'Ein Soldat greift eine Palisade nicht von selbst an. Er schlägt sie auf Befehl oder wenn sie ihm den Weg zum Feind versperrt.',
            'Fällt ein Abschnitt, gehen die Soldaten durch die Bresche und lassen die Nachbarabschnitte stehen.',
            'Eine zerstörte Palisade oder ein zerstörtes Tor hinterlässt dem Besitzer ein Fundament. Bauarbeiter bauen es erst wieder auf, wenn kein Feind des Besitzers innerhalb von {{wall.foundationEnemyNear}} Hexfeldern ist; das Fundament entsteht auch dann, wenn Feinde in der Nähe sind.',
          ],
        },
        {
          h: 'Steinmauer',
        },
        {
          table: {
            head: ['Element', 'Gesundheit', 'Reparatur je Arbeitsschlag', 'Kosten'],
            rows: [
              [
                'Mauerstück oder Ecke',
                '{{stoneWall.wallHp}}',
                '{{stoneWall.wallRepair}}',
                '[[good:stone|Bruchstein]] ×{{stoneWall.wallStone}}',
              ],
              [
                'Tor',
                '{{stoneWall.gateHp}}',
                '{{stoneWall.gateRepair}}',
                '[[good:stone|Bruchstein]] ×{{stoneWall.gateStone}}, [[good:iron|Eisen]] ×{{stoneWall.gateIron}}',
              ],
            ],
            num: [1, 2],
          },
        },
        {
          list: [
            'Eine Steinmauer setzt du Stück für Stück: ein gerades Stück in zwei Richtungen, vier Ecken und ein Tor. Das Stück wählst du in der Symbolreihe im Werkzeughinweis oder mit der Drehtaste. Das nächste Stück schließt von selbst am offenen Ende der Mauer an.',
            'Würde ein Stück neben einem anderen Ende der Mauer enden, ohne es zu treffen, zeigt das Werkzeug die wenigen Stücke, die die Mauer schließen, und setzt sie mit einem Klick.',
            'Baumeister errichten eine Mauer wie ein Gebäude: An einem Stück arbeiten mehrere zugleich, und ein Stück braucht so viel Arbeit, wie es kostet.',
            'Das Tor ist ein eigenes Stück. Es öffnet und schließt wie ein Palisadentor. Ein fertiges Tor steht gleich im Automatikmodus.',
            'Eine Steinmauer bekommt Schaden wie eine Palisade, aus der Spalte Gebäude, und ein Soldat behandelt sie genauso. Ein zerstörtes Stück oder Tor hinterlässt ein Fundament, wie bei der Palisade.',
            'Eine Mauer, die eine Karte als Gebäude hinstellt, bleibt ein Gebäude. Die Kerkermauern auf Karten sind Kulisse und lassen sich nicht einreißen.',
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
      name: 'Katapulte',
      lead: 'Der Stein verletzt alles auf dem Hexfeld des Einschlags und auf den sechs Hexfeldern ringsum, auch deine Leute.',
      blocks: [
        {
          figure: {
            id: 'catapult-splash',
            caption: 'Wo der Stein einschlägt',
          },
        },
        {
          p: 'Ein Katapult fasst bis zu {{catapult.crew}} Soldaten oder Helden, mit beliebiger Waffe. Einer genügt zum Fahren und Schießen. Ohne Kommandant bewegt es sich nicht und schießt nicht. Steine kosten nichts. Gesundheit, Reichweite, Schusstempo und Kosten zeigt die Karte des [[building:catapult|Katapults]].',
        },
        {
          list: [
            'Mit voller Besatzung an Bord fährt es {{catapult.fullCrewFasterPct}}% schneller.',
            'Die Besatzung wird auch im Katapult hungrig. Ein hungriger Soldat isst zuerst, was er in der Tasche hat, steigt dann zum Essen aus und kommt von selbst zurück. Der andere fährt und schießt inzwischen weiter.',
            'Ein einzelner Fahrer hält das Katapult für seine Mahlzeit an und führt nach der Rückkehr den letzten Befehl aus.',
          ],
        },
        {
          tribes: ['byzantine'],
          p: 'Byzantiner bauen stattdessen das [[building:catapult_byzantine|Byzantinische Katapult]]. Es kostet {{catapultByzantine.greekFire}} [[good:greek_fire|Griechisches Feuer]] mehr, fährt {{catapultByzantine.fasterPct}}% schneller, sein Stein richtet {{catapultByzantine.strongerPct}}% mehr Schaden an und es schießt genauso oft, aber mit brennenden Steinen: Wo ein Stein einschlägt, brennt {{groundFire.seconds}} s lang ein Feuer. Wer darin steht, auch deine eigenen Leute, verliert bis zu {{groundFire.perSecond}} Gesundheit pro Sekunde, in Rüstung weniger.',
        },
        {
          h: 'Stein',
        },
        {
          p: 'Wie viel ein Stein Menschen, Fahrzeugen und Gebäuden abzieht, zeigt die Zeile Katapult in der Tabelle unter [[article:damage|Schadensrechner]]. Palisaden nehmen davon so viel wie Gebäude: [[article:walls|Palisaden und Tore]].',
        },
        {
          table: {
            head: ['Gebäude', 'Gesundheit', 'Steine bis zur Zerstörung', 'Dauer für 1 Katapult'],
            rows: [
              [
                '[[building:tower_00|Wachturm 1]], Wikinger',
                '{{hp.tower1}}',
                '{{stone.tower1}}',
                '{{stone.tower1Seconds}}',
              ],
              [
                '[[building:tower_01|Wachturm 2]], Wikinger',
                '{{hp.tower2}}',
                '{{stone.tower2}}',
                '{{stone.tower2Seconds}}',
              ],
              [
                '[[building:tower_02|Wachturm 3]] (Byzantiner)',
                '{{hp.tower3}}',
                '{{stone.tower3}}',
                '{{stone.tower3Seconds}}',
              ],
              [
                '[[building:tower|Turm]] (Sarazenen)',
                '{{hp.tower}}',
                '{{stone.tower}}',
                '{{stone.towerSeconds}}',
              ],
              [
                '[[building:headquarters|Hauptquartier]], Wikinger',
                '{{hp.hq}}',
                '{{stone.hq}}',
                '{{stone.hqSeconds}}',
              ],
            ],
            num: [1, 2, 3],
            foot: 'Hauptquartier der Franken: {{hp.frankHq}} Gesundheit, {{stone.frankHq}} Steine, {{stone.frankHqSeconds}}. Hauptquartier der Byzantiner: {{hp.byzantineHq}} Gesundheit, {{stone.byzantineHq}} Steine, {{stone.byzantineHqSeconds}}.',
          },
        },
        {
          h: 'Wer etwas abbekommt',
        },
        {
          table: {
            head: ['Unter dem Stein', 'Stein'],
            rows: [
              ['Feind', 'Verletzt'],
              ['Eigene Leute, Fahrzeuge, Gebäude, Palisaden', 'Verletzt'],
              ['Neutrale und Verbündete', 'Verletzt, trübt das Verhältnis nicht'],
              ['Spieler, mit dem in der Lobby Frieden eingestellt ist', 'Verschont'],
              ['Kinder', 'Verschont'],
              ['Leute in Gebäuden', 'Verschont'],
              ['Bäume', 'Wirft um'],
            ],
          },
        },
        {
          h: 'Genauigkeit',
        },
        {
          p: 'Die Genauigkeit steigt wie beim Bogenschützen: [[article:aim|Treffen und Schießen]]. Auf {{catapult.max}} Hexfeldern landet ein ungenauer Stein bei 0 Treffern bis {{stone.spread.0}} Hexfelder neben dem Ziel, bei 25 bis {{stone.spread.25}}, bei 50 bis {{stone.spread.50}}. Er landet nie außer Reichweite: Ein Stein, der über die Reichweite hinausfliegen würde, fällt stattdessen vor das Ziel. Ab {{aim.noSpreadPoints}} Treffern landet er im Ziel. Die Treffer sammelt der Kommandant: Es zählt jeder Stein, der etwas beschädigt hat, auch ein Gebäude, aber nur einmal, auch wenn er mehrere Ziele trifft. Mit einem [[good:parchment|Pergament]] in der Tasche des Kommandanten zählt jeder ×{{parchment.factor}}.',
        },
        {
          h: 'Katapultmodi',
        },
        {
          table: {
            head: ['Modus', 'Sucht Feinde', 'Radius', 'Bewegt sich'],
            rows: [
              ['Angriff', 'Um sich herum', '{{catapult.searchRadius}}', 'Ja'],
              [
                'Verteidigung',
                'Um seine Position',
                '{{catapult.searchRadius}}',
                'Ja, bis {{catapult.leash}} Hexfelder von der Position',
              ],
              ['Ignorant', 'Um seine Position', '{{catapult.min}}-{{catapult.max}}', 'Nein'],
            ],
            foot: 'Ein neues Katapult steht im Modus Ignorant. Von selbst greift es nur Ziele an, die es sieht. Ein Angriffsbefehl wirkt in jedem Modus.',
          },
        },
        {
          list: [
            'In seiner Reichweite von {{catapult.min}}-{{catapult.max}} Hexfeldern schießt es zuerst auf Türme, das Hauptquartier, die Kaserne, Häuser, aus denen geschossen wird, und feindliche Katapulte, dann auf Bogenschützen und andere Schützen, dann auf die übrigen Soldaten und erst zuletzt auf andere Häuser und Leute.',
            'Außer im Modus Ignorant gilt: Ist kein Ziel aus den ersten beiden Gruppen in Reichweite, zieht es ein solches Ziel bis {{catapult.priorityReach}} Hexfelder entfernt näher heran: ein Turm, das Hauptquartier, die Kaserne, ein Haus, aus dem geschossen wird, ein feindliches Katapult oder Bogenschützen und andere Soldaten, die schießen. Es fährt auch dann heran, wenn andere Soldaten in Reichweite sind oder Feinde an seiner Seite stehen.',
            'Ist nichts in Reichweite, fährt es vor einem einzelnen Feind weg, der näher als {{catapult.min}} Hexfelder steht; stehen zwei oder mehr so nah, bleibt es stehen. Ist das Ziel weiter als {{catapult.max}}, rückt es auf {{catapult.bandMin}}-{{catapult.max}} Hexfelder heran.',
            'Es schießt nur im Stand. Von Katapulten, die sich berühren, schießt nur eines: das, das dort bereits schießt. Die anderen fahren auf einen freien Platz oder warten, wo sie stehen, wenn es keinen gibt.',
            'Du kannst es auf eine beliebige Stelle am Boden schießen lassen. Palisaden beschießt es nur auf Befehl.',
          ],
        },
        {
          h: 'Was ein Katapult zerstört',
        },
        {
          table: {
            head: ['Waffe', 'Schaden', 'Treffer zum Zerstören'],
            rows: [
              ['Zweites Katapult', '{{stone.vehicle}}', '{{stone.vehicleKills}}'],
              ['[[good:crossbow|Armbrust]]', '{{vs.catapult.crossbow}}', '{{vs.catapult.crossbowHits}}'],
              [
                'Speere, [[good:sword_long|Langschwert]]',
                '{{vs.catapult.spear}}',
                '{{vs.catapult.spearHits}}',
              ],
              ['[[good:bow_long|Langbogen]]', '{{vs.catapult.longBow}}', '{{vs.catapult.longBowHits}}'],
              [
                '[[good:sword_short|Kurzschwert]]',
                '{{vs.catapult.shortSword}}',
                '{{vs.catapult.shortSwordHits}}',
              ],
              [
                '[[good:sword_short|Kurzschwert]] der Sarazenen',
                '{{vs.catapult.saracenShortSword}}',
                '{{vs.catapult.saracenShortSwordHits}}',
              ],
              ['[[good:bow_short|Kurzbogen]]', '{{vs.catapult.shortBow}}', '{{vs.catapult.shortBowHits}}'],
              ['Fäuste', '{{vs.catapult.fist}}', '{{vs.catapult.fistHits}}'],
              ['Pfeil aus Gebäude', '{{arrow.vehicle}}', '{{vs.catapult.arrowHits}}'],
            ],
            num: [1, 2],
            foot: 'Erfahrung wirkt nicht gegen Fahrzeuge, Amulette des Angreifers schon.',
          },
        },
      ],
      see: ['article:vehicles', 'article:walls', 'article:aim', 'article:exp-combat', 'building:catapult'],
    },
  ],
};

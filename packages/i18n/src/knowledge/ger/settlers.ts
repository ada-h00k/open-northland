import type { ArticleGroup } from '../article.js';

export const SETTLERS: ArticleGroup = {
  group: 'Siedler',
  items: [
    {
      id: 'needs',
      name: 'Bedürfnisse',
      lead: 'Bei {{need.drivePct}}% lässt ein Siedler die Arbeit liegen und kümmert sich um das Bedürfnis.',
      blocks: [
        {
          p: 'Die Lobby-Einstellung „Bedürfnisse: Deaktiviert“ hält die Balken an und schaltet den Hunger ab.',
        },
        {
          h: 'Balken',
        },
        {
          table: {
            head: ['Balken', 'Sinkt mit der Zeit', 'Sinkt bei Arbeit', 'Füllt auf', 'Bei 0%'],
            rows: [
              [
                'Energie',
                '{{need.energyMinutePct}}% pro Minute',
                'ja',
                '[[article:food|Mahlzeit]]',
                '[[article:health|stirbt nach {{health.starveTime}}]]',
              ],
              [
                'Kondition',
                '{{need.staminaMinutePct}}% pro Minute',
                'ja',
                'Schlaf',
                'Angriffe {{fatigue.spentAttackPct}}% langsamer, die Chance auf einen genauen Schuss {{fatigue.spentAimPct}} Prozentpunkte geringer; der Schritt wird schon ab {{need.drivePct}}% langsamer',
              ],
              [
                'Soziale Motivation',
                '{{need.companyMinutePct}}% pro Minute',
                'nein',
                'Gespräch',
                'keine Strafe',
              ],
              [
                'Religion',
                'nein',
                'nur bei Waffen und Rüstungen',
                '[[article:religion|Gebet]]',
                'stellt keine Waffen und Rüstungen her',
              ],
            ],
            foot: 'Beim Kartenstart steht jeder Balken zufällig auf {{need.startMinPct}}-100%.',
          },
        },
        {
          h: 'Arbeit, Gehen und Kampf',
        },
        {
          table: {
            head: ['Was er tut', 'Energie pro Minute', 'Kondition pro Minute'],
            rows: [
              ['Steht', '{{need.energyMinutePct}}%', '{{need.staminaMinutePct}}%'],
              ['Geht', '{{walk.energyPct}}%', '{{need.staminaMinutePct}}%'],
              ['Arbeitet, in jedem Beruf gleich viel', '{{work.energyPct}}%', '{{work.staminaPct}}%'],
              [
                'Kämpft: jeder Hieb und Schuss, auch der Schuss des Jägers',
                '{{combat.energyPct}}%',
                '{{combat.staminaPct}}%',
              ],
            ],
            num: [1, 2],
            foot: 'Das Sinken mit der Zeit ist schon eingerechnet.',
          },
        },
        {
          list: [
            'In [[good:shoes|Schuhen]] kostet eine Last den Siedler nichts zusätzlich.',
            'Barfuß verliert er pro Minute mehr Energie: {{barefoot.roadPct}}% auf der Straße, {{barefoot.landPct}}% auf normalem Boden und {{barefoot.roughPct}}% auf Sand, im Gebirge und auf Schnee. Mit Last sind es {{barefoot.roadLadenPct}}%, {{barefoot.landLadenPct}}% und {{barefoot.roughLadenPct}}%.',
            'Frauen tragen keine Schuhe, verlieren beim Gehen aber nur so viel Energie wie im Stehen: {{need.energyMinutePct}}% pro Minute.',
          ],
        },
        {
          p: '[[tribe:1|Wikinger]] verlieren im Kampf weniger als andere: {{nation.viking.combatPct}}% Energie und {{nation.viking.combatStaminaPct}}% Kondition pro Minute. Der Schuss des Jägers kostet sie so viel wie alle anderen.',
          when: 'nation.viking.combatPct',
        },
        {
          h: 'Schwellen',
        },
        {
          figure: {
            id: 'need-bar',
            caption: 'Was auf dem Balken passiert',
          },
        },
        {
          table: {
            head: ['Stand', 'Was passiert'],
            rows: [
              [
                '{{need.criticalPct}}%',
                'Meldung zu Energie, Kondition oder Religion. Bei Energie und Kondition wartet eine Last nicht mehr: Sie kommt auf den Boden oder bleibt im abgestellten Karren.',
              ],
              [
                '{{need.drivePct}}%',
                'Beendet den Handgriff, liefert die getragene Last ab und lässt die Arbeit liegen. Bei Energie bricht er auch einen Weg mit leeren Händen ab, und getragenes Essen isst er an Ort und Stelle. Bei Kondition dauert jeder Schritt {{step.tiredExtra}} s länger, Angriffe sind {{fatigue.tiredAttackPct}}% langsamer und die Chance auf einen genauen Schuss sinkt um {{fatigue.tiredAimPct}} Prozentpunkte.',
              ],
              [
                '{{need.satedPct}}%',
                'Zu Hause füllt der Siedler erst Kondition, dann Energie bis zu diesem Stand auf und geht wieder.',
              ],
              [
                '{{need.overfillPct}}%',
                'Obergrenze. Eine Mahlzeit oder Schlaf zu Hause kann Vorrat über 100% anlegen.',
              ],
            ],
          },
        },
        {
          h: 'Schlaf',
        },
        {
          table: {
            head: ['Wer', 'Schlafdauer', 'Kondition je Schlaf: außer Haus', 'zu Hause'],
            rows: [
              ['Mann', '{{sleep.manSeconds}} s', '+{{sleep.manAwayPct}}%', '+{{sleep.manHomePct}}%'],
              [
                '[[job:woman|Frau]]',
                '{{sleep.womanSeconds}} s',
                '+{{sleep.womanAwayPct}}%',
                '+{{sleep.womanHomePct}}%',
              ],
              [
                'Händler, Kundschafter (immer wie zu Hause)',
                '{{sleep.manSeconds}} s',
                '+{{sleep.manHomePct}}%',
                '-',
              ],
              ['Soldat (wo immer er schläft)', '{{sleep.soldierSeconds}} s', '+{{sleep.soldierPct}}%', '-'],
            ],
            num: [1, 2, 3],
          },
        },
        {
          h: 'Ausnahmen',
        },
        {
          table: {
            head: ['Wer', 'Balken'],
            rows: [
              ['Baby, Kind', 'Keine. Erwachsene starten mit 100% auf jedem Balken.'],
              ['[[article:heroes|Held]]', 'Keine.'],
              ['Monster, Tiere', 'Keine.'],
              ['Soldat', 'Ohne Soziale Motivation.'],
              [
                'Träger eines [[good:amulet_wanderer|Amuletts des Wanderers]]',
                'Energie und Kondition sinken weder mit der Zeit noch bei der Arbeit noch beim Gehen noch barfuß. Essen und Schlaf füllen sie weiter auf, Soziale Motivation und Religion wirken wie sonst.',
              ],
              ['Mitfahrer im Karren', 'Balken sinken nicht, Gesundheit bleibt gleich.'],
              [
                'Passagier auf dem Schiff',
                'Trinkt zuerst, was er bei sich hat. Ist das Schiff angedockt, geht er zum Essen an Land, auf See isst er aus dem Frachtraum. Schläft wie außer Haus, redet. Betet erst wieder an Land.',
              ],
            ],
          },
        },
        {
          h: 'Religion und Soziale Motivation',
        },
        {
          p: 'Ein Siedler betet, bis die Religion 100% erreicht oder Energie oder Kondition auf {{need.drivePct}}% fallen. Wer betet, wo und was es bringt: [[article:religion|Religion und Tempel]].',
        },
        {
          table: {
            head: ['Tätigkeit', 'Dauer', 'Bringt'],
            rows: [
              [
                'Gespräch',
                '{{talk.shortSeconds}}-{{talk.longSeconds}} s',
                'Bis +{{talk.pct}}% Soziale Motivation.',
              ],
              [
                'Ein Kind bekommen, jeder Elternteil',
                '-',
                '+{{family.coupleCompanyPct}}% Soziale Motivation.',
              ],
              [
                'Ein Schluck [[good:beer|Bier]]',
                '-',
                'Soziale Motivation fällt {{draught.beerHold}} lang nicht.',
              ],
            ],
            num: [1],
          },
        },
        {
          list: [
            'Ein Siedler sucht das Gespräch mit jemandem in der Nähe, der untätig steht oder auch reden möchte. Je niedriger seine Soziale Motivation, desto weiter geht er und desto eher holt er jemanden von der Arbeit.',
            'Fällt die Soziale Motivation unter {{need.passingChatPct}}%, spricht er so einen Nachbarn auch zwischen zwei Aufgaben kurz an, höchstens ein paar Schritte von der Arbeit entfernt.',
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
      name: 'Essen',
      lead: 'Nahrung sind Brot, Fleisch und Fisch. Eine zu Hause gegessene Mahlzeit bringt {{home.factor}}-mal so viel Energie.',
      blocks: [
        {
          h: 'Was eine Mahlzeit bringt',
        },
        {
          table: {
            head: ['Mahlzeit', 'Energie außer Haus', 'Energie zu Hause', 'Soziale Motivation'],
            rows: [
              ['[[good:bread|Nahrung]]', '+{{meal.plainPct}}%', '+{{meal.plainHomePct}}%', '-'],
              [
                '[[good:candy|Kuchen]]',
                '+{{meal.candyPct}}%',
                '+{{meal.candyHomePct}}%',
                '+{{meal.candyCompanyPct}}%',
              ],
              ['Reifer Beerenstrauch', '+{{meal.plainPct}}%', '-', '-'],
            ],
            num: [1, 2, 3],
            foot: 'Eine Mahlzeit dauert {{meal.seconds}} s und verbraucht 1 Stück. Soldaten essen nicht zu Hause, und Kuchen bringt ihnen so viel wie Nahrung: +{{meal.plainPct}}%.',
          },
        },
        {
          p: 'Ein Siedler mit [[good:spice|Gewürzen]] im Gepäck verbraucht bei jeder Mahlzeit, zu Hause wie unterwegs, auch am Strauch, eine Prise und bekommt zusätzlich +{{spice.energyPct}}% Energie und +{{spice.staminaPct}}% Kondition. Er hebt die Prise für eine spätere Mahlzeit auf, wenn im Energiebalken kein Platz mehr für den ganzen Zuschlag ist: Ein Balken fasst höchstens {{need.overfillPct}}%.',
        },
        {
          p: 'Ein Siedler geht zum Essen dorthin, wo er es am nächsten hat, auch in eine Werkstatt mit Essen im Vorrat. Liegen an einem Ort Kuchen und Nahrung, nimmt er den Kuchen.',
        },
        {
          h: 'Wo ein Siedler isst',
        },
        {
          steps: [
            'Eigene Speisekammer, wenn die Haustür höchstens {{reach.walk}} Hexfelder entfernt ist.',
            'Nächstes Lager, nächste Werkstatt oder nächster Haufen im Umkreis von {{reach.goods}} Hexfeldern, oder ein reifer Strauch näher als {{reach.bushAtHand}} Hexfelder.',
            'Nächster reifer Strauch im Umkreis von {{reach.goods}} Hexfeldern.',
            'Nächstes Essen, wohin der Siedler auch gehen kann, auch das eigene Wohnhaus, wenn es weiter weg ist.',
          ],
        },
        {
          p: 'Speisekammern anderer Familien und Vorräte anderer Spieler sind tabu, Sträucher gehören niemandem. [[article:roads|Wegweiser]] erweitern diese Reichweiten. Was unter dem [[article:hauling|Lagerminimum]] liegt, isst niemand und trägt niemand nach Hause.',
        },
        {
          p: 'Ein Soldat kann Nahrung auch im Gepäck tragen und an Ort und Stelle essen: [[article:draughts|Getränke und Amulette]].',
        },
        {
          h: 'Lieferung in die Speisekammer',
        },
        {
          steps: [
            'Eine [[job:woman|Frau]] mit fertigem Wohnhaus holt zuerst [[good:meat|Fleisch]] aus der nächsten [[building:work_animal_farm|Viehzüchterei]], sonst das nächste Essen außerhalb von Wohnhäusern.',
            'Sie trägt {{haul.carry}} Stück nach Hause.',
            'Mit [[good:crockery|Geschirr]] im Haus bringt jede Lieferung {{haul.crockeryDelivery}} Stück in die Speisekammer.',
          ],
        },
        {
          p: 'Die Frau bringt Essen, bis die Speisekammer voll ist. Grenzen: [[article:family|Familie und Wohnhaus]].',
        },
      ],
      see: ['article:needs', 'article:family', 'article:gathering', 'good:bread', 'good:candy'],
    },
    {
      id: 'health',
      name: 'Gesundheit und Heilung',
      lead: 'Ein Mensch hat {{health.human}} Gesundheit, und die volle Gesundheit kehrt von selbst in {{health.regenMinutes}} Minuten zurück.',
      blocks: [
        {
          h: 'Was die Gesundheit ändert',
        },
        {
          table: {
            head: ['Quelle', 'Änderung', 'Bedingung', 'Zeit für {{health.human}} Gesundheit'],
            rows: [
              [
                'Regeneration',
                '+{{health.regenPerSecond}}/s',
                'Energie über 0%, auch im Kampf',
                '{{health.regenTime}}',
              ],
              [
                '[[article:religion|Segen eines Priesters]]',
                '+{{blessing.health}}/s',
                'Priester kniet in der Nähe',
                '{{blessing.healTime}}',
              ],
              ['Hunger', '-{{health.starvePerSecond}}/s', 'Energie 0%', '{{health.starveTime}}'],
            ],
            num: [1, 3],
            foot: 'Regeneration endet bei {{health.human}}, der Segen heilt aber darüber hinaus bis {{blessing.ceiling}}.',
          },
        },
        {
          p: 'Bei {{health.nearDeath}} Gesundheit meldet das Spiel, dass der Siedler im Sterben liegt, außer wenn gerade ein Heiltrank in ihm wirkt.',
        },
        {
          h: 'Heiltränke',
        },
        {
          list: [
            'Der [[good:potion_heal_big|Heiltrank]] hat {{draught.healUses}} Schlucke; nur ihn braut der Druide. Der [[good:potion_heal_small|Kleine Heiltrank]] hat {{draught.healSmallUses}} Schlucke, wirkt genauso und wird nicht mehr hergestellt: Man findet ihn auf Karten oder erhält ihn im Handel oder als Tribut.',
            'Lässt eine Wunde den Siedler unter {{draught.healBelow}} Gesundheit, trinkt er einen Schluck, der {{draught.healSip}} Gesundheit über {{draught.healSeconds}} s zurückgibt. Den nächsten trinkt er erst, wenn der erste nicht mehr wirkt und er immer noch darunter liegt.',
            'Ein tödlicher Hieb tötet trotz des Tranks, und die angebrochene Flasche bleibt beim Gefallenen. Am meisten bringt der Trank daher in einer Rüstung, die zur Waffe des Gegners passt, am wenigsten unter schweren Hieben und gegen mehrere Gegner zugleich.',
            'Auch Hunger löst das Trinken aus, sobald die Gesundheit unter {{draught.healBelow}} fällt.',
          ],
        },
        {
          h: 'Heilbalsam',
        },
        {
          list: [
            '[[good:balm_heal|Heilbalsam]] wird im Beutel getragen und reicht für {{balm.uses}} Anwendungen. Eine Anwendung wirkt {{balm.seconds}} s und gibt {{balm.perSecond}} Gesundheit pro Sekunde zurück, zusätzlich zur Regeneration.',
            'Ein Siedler beginnt eine Anwendung, wenn ihn eine Wunde unter {{balm.below}} Gesundheit lässt, und die nächste, wenn die erste aufgebraucht ist und er immer noch darunter liegt. Gesundheit, die der Balsam über das volle Maß hinaus gäbe, verfällt. Vor einem tödlichen Hieb rettet er nicht.',
            'Balsam und Heiltrank wirken unabhängig voneinander und können gleichzeitig heilen. Solange einer wirkt, liegt ein schwaches warmes Licht unter den Füßen des Siedlers, der Gesundheitsbalken leuchtet türkis, und wer darauf zeigt, sieht, wie viel sie zusammen geben.',
            'Nur der ägyptische [[job:druid|Druide]] stellt ihn her, aus [[good:water|Wasser]] und [[good:herb|Kräutern]], in der [[building:work_druid_01|Alchemistenhütte 2]] oder [[building:work_druid_02|3]]. Erbeuteten Heilbalsam kann jedes Volk tragen.',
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
      name: 'Zustände der Siedler',
      lead: 'Die Symbole neben der Ausrüstung im Fenster eines Siedlers zeigen, was gerade auf ihn wirkt. Zeige auf ein Symbol, um zu sehen, wann es endet.',
      blocks: [
        { h: 'Schädlich' },
        {
          table: {
            head: ['Zustand', 'Was er bewirkt', 'Woher er kommt'],
            rows: [
              [
                '[[state:frozen|Eingefroren]]',
                'Er bewegt sich nicht, kämpft nicht und arbeitet nicht.',
                'Wiederholte frostige Hiebe: das [[good:amulet_frost|Frostamulett]] oder ein von der Karte festgelegter Feind',
              ],
              [
                '[[state:shocked|Vom Blitz getroffen]]',
                'Er bewegt sich nicht und kämpft nicht.',
                'Ein Blitz durch das [[good:amulet_thunder|Donneramulett]], für {{thunder.holdSeconds}} s',
              ],
              [
                '[[state:stunned|Betäubt]]',
                'Er bewegt sich nicht und kämpft nicht.',
                'Ein [[good:throwing_axe|Wurfbeil]] für {{throwingAxe.stun}} s, ein kritischer Treffer mit dem [[good:amulet_crithit|Trefferamulett]] für {{amulet.stunSeconds}} s',
              ],
              [
                '[[state:poisoned|Vergiftet]]',
                'Er verliert in {{poison.seconds}} s noch einmal {{poison.pct}}% des Schadens dieses Hiebs, und Tränke und Balsam heilen ihn um {{poison.healingLostPct}}% weniger.',
                '[[good:poison|Gift]] der Ägypter',
              ],
              [
                '[[state:ablaze|Brennt leicht oder heftig]]',
                'Kleines Feuer nimmt ihm {{fire.small}} Gesundheit in {{fire.smallSeconds}} s, großes {{fire.big}} in {{fire.bigSeconds}} s. Mehr: [[article:draughts|In Brand setzen]].',
                '[[good:amulet_fire|Feueramulett]], [[good:greek_fire|Griechisches Feuer]], [[building:catapult_byzantine|Byzantinisches Katapult]]',
              ],
              [
                '[[state:burning|Im Feuer]]',
                'Er verliert bis zu {{groundFire.perSecond}} Gesundheit pro Sekunde, bis er das Feuer verlässt.',
                'Ein Stein des [[building:catapult_byzantine|Byzantinischen Katapults]]: Der Boden brennt {{groundFire.seconds}} s lang',
              ],
              [
                '[[state:starving|Ausgehungert]]',
                'Er verliert {{health.starvePerSecond}} Gesundheit pro Sekunde, bis er isst.',
                'Energie bei 0%: [[article:health|Gesundheit und Heilung]]',
              ],
              [
                '[[state:spent|Erschöpft]]',
                'Er greift {{fatigue.spentAttackPct}}% langsamer an, trifft um {{fatigue.spentAimPct}} Prozentpunkte schlechter und geht langsamer.',
                'Kondition bei 0%: [[article:needs|Bedürfnisse]]',
              ],
              [
                '[[state:weakened|Geschwächt]]',
                'Er greift {{brew.spentAttackPct}}% langsamer an und marschiert {{brew.spentWalkPct}}% langsamer.',
                '[[good:potion_berserker|Berserkertrank]]: {{brew.spentSeconds}} s lang nach der Raserei',
              ],
              [
                '[[state:tired|Müde]]',
                'Er greift {{fatigue.tiredAttackPct}}% langsamer an, trifft um {{fatigue.tiredAimPct}} Prozentpunkte schlechter und geht langsamer.',
                'Kondition bei {{need.drivePct}}% oder weniger: [[article:needs|Bedürfnisse]]',
              ],
              [
                '[[state:chilled|Unterkühlt]]',
                'Er geht, kämpft und arbeitet langsamer.',
                'Frostige Hiebe, wie beim Einfrieren',
              ],
              [
                '[[state:sandBlown|Im Sandsturm]]',
                'Er geht bis zu {{storm.walk}}% und greift bis zu {{storm.attack}}% langsamer an, und Pfeile fliegen am Ziel vorbei.',
                '[[article:pyramid|Pyramide des Seth]]',
              ],
              [
                '[[state:faithless|Keine Religion]]',
                'Er stellt keine Waffen und Rüstungen her.',
                'Religion bei 0%: [[article:religion|Religion und Tempel]]',
              ],
            ],
          },
        },
        { h: 'Hilfreich' },
        {
          table: {
            head: ['Zustand', 'Was er bewirkt', 'Woher er kommt'],
            rows: [
              [
                '[[state:hidden|Verborgen]]',
                'Feinde sehen ihn nicht und greifen ihn nicht an.',
                '[[good:desert_cloak|Wüstenumhang]], nach {{cloak.seconds}} s Stillstehen',
              ],
              [
                '[[state:ambush|Schlag aus dem Versteck]]',
                'Sein nächster Nahkampfschlag oder Wurf richtet ×{{cloak.ambushFactor}} Schaden an. Mit Nahkampfwaffe geht er bis dahin {{cloak.rushPct}}% schneller.',
                '[[good:desert_cloak|Wüstenumhang]], bis {{cloak.ambushSeconds}} s nach dem Versteck',
              ],
              [
                '[[state:blessed|Gesegnet]]',
                'Er gewinnt {{blessing.health}}-{{blessing.healthFull}} Gesundheit pro Sekunde, bis {{blessing.ceiling}}.',
                'Ein Priester kniet in der Nähe: [[article:religion|Religion und Tempel]]',
              ],
              [
                '[[state:cared|Unter Göttlicher Obhut]]',
                'Er überlebt einen tödlichen Hieb.',
                '[[article:rites|Riten der Byzantiner]]',
              ],
              [
                '[[state:raging|In Raserei]]',
                'Er greift {{brew.attackPct}}% schneller an und marschiert {{brew.walkPct}}% schneller. Hiebe schaden ihm {{brew.takenPct}}% weniger.',
                '[[good:potion_berserker|Berserkertrank]] für {{brew.rageSeconds}} s',
              ],
              [
                '[[state:agile|Verschwommen]]',
                '{{agility.dodgePct}}% der Pfeile und Bolzen bleiben neben ihm im Boden stecken.',
                '[[good:potion_agility|Trank des Verschwimmens]] für {{agility.seconds}} s',
              ],
              [
                '[[state:hastened|Beschleunigt]]',
                'Er geht bis zu {{agility.walkPct}}% schneller.',
                '[[good:potion_agility|Trank des Verschwimmens]], die ersten {{agility.hasteSeconds}} s',
              ],
              [
                '[[state:potionMending|Heilt durch Trank]]',
                'Er gewinnt {{draught.healPerSecond}} Gesundheit pro Sekunde zusätzlich zur üblichen Heilung.',
                '[[good:potion_heal_big|Heiltrank]] für {{draught.healSeconds}} s',
              ],
              [
                '[[state:mending|Heilt durch Balsam]]',
                'Er gewinnt {{balm.perSecond}} Gesundheit pro Sekunde zusätzlich zur üblichen Heilung.',
                '[[good:balm_heal|Heilbalsam]] für {{balm.seconds}} s',
              ],
              [
                '[[state:relief|Gestärkt]]',
                'Energie und Kondition sinken {{draught.meadReliefPct}}% langsamer.',
                '[[good:mead|Met]]',
              ],
              [
                '[[state:merry|Vergnügt]]',
                'Die Soziale Motivation sinkt nicht.',
                '[[good:beer|Bier]] für {{draught.beerHold}}',
              ],
              [
                '[[state:practised|Meisterkurs]]',
                'Er lernt seinen jetzigen Beruf ×{{practice.factor}}.',
                '[[building:school|Schule]] der Byzantiner, dauerhaft',
              ],
            ],
          },
        },
        { h: 'Von der Karte festgelegt' },
        {
          table: {
            head: ['Zustand', 'Was er bewirkt'],
            rows: [
              [
                '[[state:frostBlows|Frostige Hiebe]]',
                'Seine Hiebe und Schüsse kühlen aus, wiederholte frieren den Getroffenen ein.',
              ],
              ['[[state:needsNothing|Ohne Bedürfnisse]]', 'Seine Bedürfnisbalken ändern sich nicht.'],
              ['[[state:unharmable|Unverwundbar]]', 'Er verliert keine Gesundheit.'],
              ['[[state:slow|Verlangsamt]]', 'Er geht langsamer.'],
              ['[[state:fast|Beschleunigt]]', 'Er geht schneller.'],
              [
                '[[state:noExperience|Keine Erfahrung]]',
                'Er sammelt weder bei der Arbeit noch im Kampf welche.',
              ],
              ['[[state:shoesLast|Unverwüstliche Schuhe]]', 'Seine Schuhe nutzen sich nicht ab.'],
              ['[[state:ageless|Wird nicht erwachsen]]', 'Er bleibt ein Kind.'],
            ],
          },
        },
      ],
      see: ['article:needs', 'article:health', 'article:draughts', 'article:aim'],
    },
    {
      id: 'family',
      name: 'Familie und Wohnhaus',
      lead: 'Für die Geburt eines Kindes braucht es Essen in der Speisekammer. Je mehr Leute du hast, desto mehr.',
      blocks: [
        {
          table: {
            head: ['Deine Leute', 'Essen pro Kind', 'Mit Geschirr im Haus'],
            rows: [
              ['bis {{childFood.tier1.to}}', '{{childFood.tier1.food}}', '{{childFood.tier1.withCrockery}}'],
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
              ['ab {{childFood.tier5.from}}', '{{childFood.tier5.food}}', '{{childFood.tier5.withCrockery}}'],
            ],
            num: [1, 2],
            foot: 'Alle zählen mit, auch Kinder und Soldaten. Mit [[good:crockery|Geschirr]] im Haus verbraucht jedes Kind auch eine Nutzung davon.',
          },
        },
        {
          p: 'Danach bleiben die Eltern {{family.coupleTime}} zusammen im Haus. Der Vater arbeitet in dieser Zeit nicht. Bei der Geburt bekommt jeder von ihnen +{{family.coupleCompanyPct}}% [[article:needs|Soziale Motivation]]. In einem Wohnhaus können mehrere Paare gleichzeitig ein Kind zeugen.',
        },
        {
          h: 'Wohnhaus zuweisen',
        },
        {
          list: [
            'Ein Wohnhaus bekommt man nur mit dem Befehl „Wohnhaus zuweisen“. Niemand zieht von selbst ein, die Hochzeit bringt nur den Ehepartner mit.',
            'Ein Wohnhaus fasst so viele Familien, wie die Spalte Familien der Stufentabelle angibt, mit [[good:furniture|Möbeln]] mehr. Bei vollem Haus wirkt der Befehl nicht.',
            'Eine neue Zuweisung zieht die ganze Familie um: Siedler, Ehepartner und heranwachsendes Kind.',
          ],
        },
        {
          h: 'Hochzeit',
        },
        {
          list: [
            'Geheiratet wird nur auf den Befehl „Heirate“.',
            'Der Befehl verbindet den Siedler mit der nächsten erwachsenen Person des anderen Geschlechts vom selben Volk und Spieler. Eine Frau nimmt einen Mann mit Beruf vor einem Zivilisten.',
            'Der Partner muss in der [[article:roads|Wegweiser]]-Reichweite des Siedlers sein. Sonst verfällt der Befehl, und das Spiel meldet „Kein Partner“.',
            'Soldaten, Helden, Kundschafter und Siedler auf dem Weg in [[building:barracks|Kaserne]] oder [[building:school|Schule]] heiraten nicht.',
            'Das Paar wohnt im Haus der Frau. Hat sie keines, im Haus des Mannes.',
          ],
        },
        {
          h: 'Aufwachsen',
        },
        {
          table: {
            head: ['Abschnitt', 'Alter', 'Seit Geburt'],
            rows: [
              ['Baby', 'unter {{age.childYears}} Jahren', '0-{{age.childTime}}'],
              ['Kind', '{{age.childYears}}-{{age.adultYears}} Jahre', '{{age.childTime}}-{{age.adultTime}}'],
              ['Erwachsen', 'ab {{age.adultYears}} Jahren', 'ab {{age.adultTime}}'],
            ],
            foot: 'Ein Lebensjahr dauert {{age.yearSeconds}} s, das Siedlerpanel zeigt das Alter in vollen Jahren. Ein Kind läuft ums Haus. Erwachsen wird ein Junge [[job:civilian|Zivilist]], ein Mädchen [[job:woman|Frau]]. Niemand stirbt an Altersschwäche.',
          },
        },
        {
          h: 'Stufen des Wohnhauses',
        },
        {
          figure: {
            id: 'home-levels',
            caption: 'Stufen des Wohnhauses',
          },
        },
        {
          data: 'homes',
        },
        {
          p: 'Die Speisekammer hat getrennte Grenzen für Nahrung und Kuchen: Wohnhaus 1 fasst {{home.larder}} + {{home.candyLarder}} Stück. Ein Siedler kann im Wohnhaus eines anderen Volkes desselben Spielers wohnen.',
        },
        {
          h: 'Hausausstattung',
        },
        {
          table: {
            head: ['Ware', 'Ab', 'Bringt', '1 Stück reicht für', 'Frau holt unter'],
            rows: [
              [
                '[[good:crockery|Geschirr]]',
                'Wohnhaus 1',
                'Essenslieferung bringt {{haul.crockeryDelivery}} Stück, und ein Kind braucht {{childFood.crockerySaving}} Essen weniger',
                '{{home.crockeryUses}} Lieferungen oder Kinder',
                '{{home.crockeryFetchBelow}}',
              ],
              [
                '[[good:furniture|Möbel]]',
                'Wohnhaus 1',
                'Platz für weitere Familien',
                '{{home.furnitureChildren}} Kinder, {{home.furnitureSleeps}} Schlafphasen oder {{home.furnitureMeals}} Mahlzeiten',
                'wenn ein Stück Vorrat fehlt',
              ],
              [
                '[[good:holy_oil|Öl]]',
                'Wohnhaus 3',
                '[[article:religion|Heiliges Feuer]]: volle Religion beim Betreten',
                '{{oil.burnTime}}',
                '{{home.oilFetchBelow}}',
              ],
            ],
            num: [4],
            foot: 'Ein Wohnhaus fasst bis zu {{home.wareUnits}} Stück Geschirr und ebenso viel Öl. An Möbeln hält es je weitere Familie, die es aufnehmen kann, ein Stück Vorrat. Öl brennt ohne Pause, auch wenn niemand nach Hause kommt.',
          },
        },
        {
          list: [
            'Jedes Stück Möbel gibt Platz für eine weitere Familie. Wie viele hineinpassen, steht in der Spalte Mit Möbeln der Stufentabelle. Weitere Familien sind die zuletzt eingezogenen.',
            'Jede weitere Familie nutzt ihr eigenes Stück ab: wenn sie ein Kind zeugt, im Haus schläft oder aus der Speisekammer isst. Die übrigen Familien nutzen keine Möbel ab. Ist ein Stück aufgebraucht, nimmt die Familie das nächste aus dem Vorrat des Hauses.',
          ],
        },
        {
          p: 'Im Wohnhaus-Panel schaltest du für das ganze Dorf Geschirr, Möbel und Öllieferungen ab. Schon eingelagertes Öl brennt weiter.',
        },
        {
          h: 'Wer sein Wohnhaus verliert',
        },
        {
          table: {
            head: ['Wer', 'Was passiert'],
            rows: [
              ['Witwer', 'Verliert es, wenn das Kind erwachsen oder gestorben ist.'],
              ['Witwe', 'Bleibt wohnen.'],
              ['Erwachsenes Kind', 'Verliert es, sobald es erwachsen ist.'],
              [
                'Familie über der Grundzahl',
                'Zieht aus, wenn ihre Möbel aufgebraucht sind und das Haus keinen Vorrat hat oder wenn der Spieler Möbel verbietet, und das Spiel meldet „Ausgezogen“. Ist „Familien gründen“ an, bringt der [[article:assistant|Assistent]] sie in ein Haus mit freiem Platz.',
              ],
              [
                'Händler, Kundschafter, Soldat',
                'Das Wohnhaus bleibt der Familie, er selbst isst und schläft dort nicht.',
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
      name: 'Assistent',
      lead: 'Mit Zählern bestellst du, wie viele Kinder noch geboren und wie viele Rekruten ausgebildet werden sollen. Ein Zähler sinkt, sobald die Bestellung erfüllt ist. Schalter verteilen Ausrüstung aus dem Lager.',
      blocks: [
        {
          h: 'Zähler',
        },
        {
          table: {
            head: ['Zähler', 'Bringt', 'Wer es tut', 'Sinkt', 'Auf ∞ stellbar'],
            rows: [
              ['Töchter', 'Mädchen', 'Ehefrau mit Wohnhaus', 'bei der Geburt', 'nein'],
              ['Söhne', 'Jungen', 'Ehefrau mit Wohnhaus', 'bei der Geburt', 'ja'],
              ['Unbewaffnete Soldaten', 'Rekrut', '[[job:civilian|Zivilist]]', 'nach der Ausbildung', 'ja'],
              [
                'Schwertkämpfer, Speerträger, Bogenschützen',
                'Bewaffnung, dann Rekrut',
                'unbewaffneter Soldat, dann Zivilist',
                'wenn er die Waffe nimmt',
                'ja',
              ],
            ],
            foot: 'Ein Zähler reicht von 0 bis {{assistant.counterMax}}. Ein Befehl an eine einzelne Person geht dem Assistenten vor. Reihenfolge der Waffen und Rüstungen: [[article:equip|Soldaten ausrüsten]].',
          },
        },
        {
          h: 'Schalter',
        },
        {
          table: {
            head: ['Schalter', 'Empfänger'],
            rows: [
              ['[[good:shoes|Schuhe]]', 'erwachsene Männer'],
              [
                'Eisenwerkzeug, Holzwerkzeug',

                'alle mit Beruf außer Soldat, Priester und [[job:scout|Kundschafter]]',
              ],
              [
                'Eisenwerkzeug: Holzwerkzeug ersetzen',

                'Berufstätige mit Holzwerkzeug, solange Eisenwerkzeug an ist',
              ],
              [
                '[[good:javelin|Wurfspeer]]',

                'Soldaten mit Schwert oder Speer, Bogen- und Armbrustschützen, sobald ihre Waffe eingeschaltet ist',
              ],
              [
                '[[good:throwing_axe|Wurfbeil]]',

                'Soldaten mit Schwert oder Speer, Bogen- und Armbrustschützen, sobald ihre Waffe eingeschaltet ist',
              ],
              ['[[good:food_simple|Nahrung]]', 'Soldaten'],
              ['[[good:mead|Met]]', 'Zivilisten, Arbeiter, Soldaten'],
              ['[[good:spice|Gewürze]]', 'Zivilisten, Arbeiter, Soldaten'],
              ['Heiltränke', 'Zivilisten, Arbeiter, Soldaten'],
              ['[[good:balm_heal|Heilbalsam]]', 'Zivilisten, Arbeiter, Soldaten'],
              [
                '[[good:parchment|Pergament]]',

                'Zivilisten, Arbeiter (ohne Kundschafter), Soldaten; für Arbeiter und Soldaten lässt sich eine Erfahrungsgrenze setzen',
              ],
              ['[[good:potion_berserker|Berserkertrank]]', 'Soldaten im Nahkampf'],
              ['[[good:potion_agility|Trank des Verschwimmens]]', 'Soldaten im Nahkampf'],
              ['[[good:greek_fire|Griechisches Feuer]]', 'Bogen- und Armbrustschützen'],
              ['[[good:poison|Gift]]', 'Soldaten'],
              ['[[good:desert_cloak|Wüstenumhang]]', 'Soldaten'],
              ['[[good:beer|Bier]]', 'Zivilisten, Arbeiter (Soldaten nie)'],
              [
                'Amulett des Wanderers, Stärkeamulett, Verteidigungsamulett, Trefferamulett, Windamulett',

                'Zivilisten, Arbeiter, Soldaten',
              ],
              [
                'Schulabgänger automatisch Werkstätten zuweisen',

                'Absolventen der [[building:school|Schule]]',
              ],
              [
                'Meisterkurs in der Schule (Byzantiner)',

                'Arbeiter mit wenig Erfahrung: [[article:trades|Berufe und Schule]]',
              ],
              ['Abbauer versetzen ihre Fahne automatisch', '[[job:collector|Abbauer]] mit Fahne'],
              ['Familien gründen', 'obdachlose Frau, Frau mit Wohnhaus, ausgezogene Familie'],
            ],
          },
        },
        {
          list: [
            'Zu Spielbeginn ist nur „Holzwerkzeug ersetzen“ an.',
            'Wo in der Tabelle Zivilisten, Arbeiter und Soldaten stehen, wählst du mit den gleichnamigen Knöpfen, wer die Ware bekommt. Zivilisten sind Männer ohne Beruf. Sind alle drei aus, ist der Schalter aus.',
            'Schaltest du etwas ab, behalten die Siedler, was sie schon haben.',
            'Ist ein Schalter aus, während die Ware im Lager liegt und jemandem fehlt, erinnert dich eine Meldung daran. An den Fahnenschalter erinnert sie, wenn ein Abbauer an seiner Fahne nichts mehr findet.',
            'Eine Ware, die dein Volk nicht herstellt, steht erst in der Liste, wenn deine Lager welche haben.',
            '„Merken“ oben im Fenster behält diese Einstellungen für deine nächsten Spiele. Von den Zählern bleibt nur ∞, und eine Ware, die das Fenster nicht zeigt, bleibt so, wie sie gemerkt war.',
          ],
        },
        {
          h: 'Geburten',
        },
        {
          list: [
            'Zuerst kommen Töchter zur Welt, dann Söhne. Deshalb hat der Töchterzähler kein ∞, sonst würden nie Söhne geboren.',
            'Bei Zähler 3 warten höchstens 3 Paare gleichzeitig auf ein Kind.',
          ],
        },
        {
          h: 'Familien',
        },
        {
          list: [
            'Ist „Familien gründen“ an, zieht eine obdachlose erwachsene [[job:woman|Frau]] in das nächste Wohnhaus mit freiem Platz, das sie erreichen kann.',
            'Eine Frau mit Wohnhaus bekommt den Befehl „Heirate“, sobald ein Mann frei ist. Eine obdachlose Frau verheiratet der Assistent nicht.',
            'Eine Familie, die mangels [[good:furniture|Möbeln]] ausziehen musste, zieht ebenfalls auf einen freien Platz, auch einen möblierten: [[article:family|Familie und Wohnhaus]].',
          ],
        },
        {
          h: 'Einberufung in die Kaserne',
        },
        {
          list: [
            'In die Kaserne geht nur ein erwachsener, unverheirateter Zivilist ohne Arbeit und ohne Beschäftigung. Der Assistent holt niemanden von der Arbeit weg.',
            'Die Zähler Schwertkämpfer, Speerträger oder Bogenschützen bewaffnen zuerst einen unbewaffneten Soldaten, wenn eine Waffe in seiner Reichweite liegt. Danach sammelt er sich an der nächsten Kaserne.',
            'Einen neuen Rekruten beruft ein solcher Zähler nur ein, solange ein Lager in Reichweite der Kaserne eine Waffe dieser Art für ihn hat. Ein Rekrut, dessen Waffe ausgegangen ist, wechselt zu einem anderen Zähler, dessen Waffe er holen kann.',
          ],
        },
        {
          table: {
            head: ['Was die Einberufung stoppt', 'Was zu tun ist'],
            rows: [
              ['Keine fertige [[building:barracks|Kaserne]]', 'Baue die Kaserne fertig.'],
              ['Kein freier Zivilist', 'Schicke jemanden von Hand in die Kaserne.'],
              [
                'Ein unbewaffneter Soldat wartet auf eine Waffe dieser Art',
                'Liefere die Waffe. Bis dahin belegt er den Platz eines neuen Rekruten.',
              ],
              [
                'Keine Waffe dieser Art in einem Lager in Reichweite der Kaserne',
                'Stelle die Waffe her oder bring sie näher heran.',
              ],
            ],
            foot: 'Ein Rekrut auf dem Weg zur Kaserne zählt schon zum Zähler.',
          },
        },
        {
          h: 'Verteilung',
        },
        {
          list: [
            'Der Assistent rüstet Frauen, Kinder und [[article:heroes|Helden]] nicht aus. Der Turmbesatzung gibt er nur [[good:mead|Met]], [[good:spice|Gewürze]] und [[good:greek_fire|Griechisches Feuer]].',
            'Vorrat unter dem [[article:hauling|Lagerminimum]] verteilt der Assistent nicht.',
            'Ist Nahrung an, trägt ein Soldat ein Stück, mit „Ein zweites Stück“ darunter zwei. [[good:food_simple|Nahrung]] holt er vor Met und Gewürzen und ersetzt später, was er gegessen hat.',
            'Wer ein Amulett des Wanderers trägt, bekommt weder Nahrung noch Met noch Gewürze, und wer einen Nahrungstrank trägt, keine Nahrung. Wer schon einen [[good:potion_heal_small|Kleinen Heiltrank]] hat, geht keinen [[good:potion_heal_big|großen]] holen.',
            'Der Assistent füllt nur leere Plätze und tauscht nichts gegen Besseres. Die Ausnahme ist Werkzeug: Mit „Holzwerkzeug ersetzen“ schickt er Berufstätige mit Holzwerkzeug nach Eisenwerkzeug. Beim [[article:tools|Werkzeug]] gibt er auch das eiserne vor dem hölzernen aus.',
            '[[good:potion_berserker|Berserkertrank]], [[good:potion_agility|Trank des Verschwimmens]], [[good:greek_fire|Griechisches Feuer]], [[good:poison|Gift]], [[good:javelin|Wurfspeere]], [[good:throwing_axe|Wurfbeile]] und den [[good:desert_cloak|Wüstenumhang]] bekommen nur Soldaten. Unter dem Schalter legst du die Reihenfolge ihrer Waffen fest: Ist der Vorrat knapp, gehen die mit einer früheren Waffe zuerst, und wer eine durchgestrichene Waffe trägt, bekommt nichts.',
            'Eine Waffe, die dein Volk nicht herstellt, etwa eine erbeutete [[good:crossbow|Armbrust]], erscheint in den Waffenreihen erst, wenn du eine hast, und steht dann am Ende.',
          ],
        },
        {
          h: 'Schulabgänger',
        },
        {
          list: [
            'Der Absolvent geht auf einen freien Platz seines Berufs. Eine fertige Werkstatt nimmt er vor einer im Bau. Danach zählt, ob dort noch niemand seines Berufs arbeitet, dann, ob sie das gelernte Produkt herstellt, und zuletzt die Nähe.',
            'Ohne freien Platz wartet er an der Schule. [[job:collector|Abbauer]], [[job:hunter|Jäger]], [[job:fisher|Fischer]] und Soldaten teilt der Assistent nicht zu.',
          ],
        },
        {
          p: 'Wie Abbauer ihre Fahne selbst versetzen: [[article:work-flag|Arbeitsfahne]].',
        },
        {
          p: 'Das Fenster „Untertanen“ zeigt, wie vielen Siedlern ein Wohnhaus, Arbeit, Werkzeug, Schuhe, Pergament, ein Partner, Kinder oder Waffen fehlen. Wähle in der Liste „Gegenstand wählen“ etwas aus, um zu sehen, wem es nützen würde und fehlt („Ohne“) oder wer es bei sich trägt („Mit“).',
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
      name: 'Getränke und Amulette',
      lead: 'Tränke trinkt ein Siedler an Ort und Stelle und unterbricht dabei nichts. Für Met hält er unterwegs an, wie zum Essen. Met stellt nichts wieder her: Er bremst das Sinken von Energie und Kondition, essen und schlafen muss der Siedler weiterhin. Ein Amulett nutzt sich nicht ab.',
      blocks: [
        {
          h: 'Getränke',
        },
        {
          table: {
            head: ['Getränk', 'Schlucke', 'Je Schluck', 'Trinkt, wenn'],
            rows: [
              [
                '[[good:mead|Met]]',
                '{{draught.meadUses}}',
                'Energie und Kondition sinken {{draught.meadReliefTime}} lang {{draught.meadReliefPct}}% langsamer',
                'Energie oder Kondition fällt auf {{draught.meadDrinkPct}}% und kein früherer Schluck wirkt noch',
              ],
              [
                '[[good:beer|Bier]]',
                '{{draught.beerUses}}',
                'Soziale Motivation fällt {{draught.beerHold}} lang nicht',
                'Soziale Motivation fällt auf {{need.companyDrinkPct}}%',
              ],
              [
                '[[good:potion_food_small|Kleiner]] / [[good:potion_food_big|Großer Nahrungstrank]]',
                '{{draught.foodPotionUses}} / {{draught.foodPotionBigUses}}',
                '+{{draught.foodPotionPct}}% Energie',
                'Energie fällt auf {{need.drivePct}}%',
              ],
              [
                '[[good:potion_stamina_small|Kleiner]] / [[good:potion_stamina_big|Großer Wachtrank]]',
                '{{draught.staminaPotionUses}} / {{draught.staminaPotionBigUses}}',
                '+{{draught.staminaPotionPct}}% Kondition',
                'Kondition fällt auf {{need.drivePct}}%',
              ],
            ],
            num: [1],
            foot: 'Nahrungs- und Wachtränke braut niemand mehr: Man findet sie auf Karten oder erhält sie im Handel oder als Tribut. Heiltränke: [[article:health|Gesundheit und Heilung]].',
          },
        },
        {
          p: '[[good:beer|Bier]] brauen nur die Franken, in der [[building:work_brewery|Brauerei]] oder der [[building:work_brewery_01|Brauerei 2]], aus [[good:wheat|Weizen]] und [[good:water|Wasser]]. Getragen wird es wie Met. Ein Schluck hebt die Soziale Motivation nicht, er hält nur ihr Sinken eine Zeit lang auf. Soldaten trinken kein Bier, denn ihre Soziale Motivation fällt nicht.',
        },
        {
          p: 'Sarazenen und Ägypter haben [[good:spice|Gewürze]] statt Met. Ihr [[job:dryer|Dörrer]] macht sie im [[building:work_drying_house|Dörrhaus]] aus [[good:honey|Honig]] und [[good:herb|Kräutern]]. Ein Stück hat {{spice.uses}} Prisen, eine für jede Mahlzeit: [[article:food|Essen]]. Jedes Volk kann Gewürze tragen, die es bekommt.',
        },
        {
          h: 'Essen des Soldaten',
        },
        {
          list: [
            'Ein Soldat kann Nahrung im Gepäck tragen. Er holt sie wie Met aus einem Lager: Gib den Befehl in seinem Fenster oder schalte Nahrung im Fenster [[article:assistant|Assistent]] ein. Sinkt seine Energie auf {{need.drivePct}}%, hält er an und isst ein Stück an Ort und Stelle: +{{draught.foodPct}}% Energie, so viel wie eine [[article:food|Mahlzeit außer Haus]].',
            'Nahrung, Met und [[good:spice|Gewürze]] im Gepäck eines Soldaten sind sein [[good:provisions|Proviant]]: Zusammen belegen sie einen Platz, und schon ein einziges Stück davon erscheint als Proviant. Er fasst {{draught.provisionsMeals}} Stück Nahrung, einen Met und einmal Gewürze. Ein Soldat trägt höchstens einen Proviant; was nicht hineinpasst, belegt gewöhnliche Plätze.',
            'Jedes Stück im Proviant wirkt und verbraucht sich für sich, genau wie einzeln getragen. Was ausgegangen ist, ersetzt der Soldat auch bei vollem Gepäck. Der Proviant verschwindet erst, wenn nichts mehr darin ist. Zeige in seinem Fenster darauf, um zu sehen, was übrig ist. Hältst du Alt, bleibt die Karte stehen, und du kannst auf jedes Stück darin zeigen.',
            'Ein hungriger Soldat schont die Nahrung im Gepäck, wenn höchstens {{draught.cakeWalk}} Hexfelder entfernt ein [[good:candy|Kuchen]] liegt: Er geht ihn essen und behält die Nahrung für den Marsch. Eine Turmbesatzung und ein Soldat mit einem Feind in der Nähe essen aus dem Gepäck.',
            'Nahrung und Proviant tragen nur Soldaten. Legt ein Soldat Proviant aus mehreren Stücken ab oder stirbt er, liegt jedes Stück daraus einzeln auf dem Boden. Ein einzelnes Stück, das er ablegt, kommt zurück ins Lager. Wechselt er den Beruf, lässt er die Nahrung am Boden und behält Met und Gewürze, soweit er Platz dafür hat. Angebrochenes bleibt angebrochen, fast Leeres geht verloren.',
          ],
        },
        {
          h: 'Amulette',
        },
        {
          table: {
            head: ['Amulett', 'Wirkung', 'Wann'],
            rows: [
              [
                '[[good:amulet_food|Nahrungsamulett]]',
                '+{{amulet.needPct}}% Energie',
                'jedes Mal, wenn die Energie auf {{need.drivePct}}% fällt',
              ],
              [
                '[[good:amulet_stamina|Wachbleibamulett]]',
                '+{{amulet.needPct}}% Kondition',
                'jedes Mal, wenn die Kondition auf {{need.drivePct}}% fällt',
              ],
              [
                '[[good:amulet_wanderer|Amulett des Wanderers]]',
                'Energie und Kondition sinken nicht, auch nicht bei der Arbeit, beim Gehen und barfuß',
                'immer',
              ],
              [
                '[[good:amulet_strength|Stärkeamulett]]',
                'verursachter Schaden ×{{amulet.strengthFactor}}',
                'jeder Schlag',
              ],
              [
                '[[good:amulet_crithit|Trefferamulett]]',
                '{{amulet.critChancePct}}% Chance auf Schaden ×{{amulet.critFactor}}',
                'jeder Schlag',
              ],
              [
                '[[good:amulet_fire|Feueramulett]]',
                'zusätzlicher Schaden, und der Getroffene kann Feuer fangen',
                'jeder Schlag',
              ],
              [
                '[[good:amulet_frost|Frostamulett]]',
                'verlangsamt den Getroffenen, weitere Schläge frieren ihn ein',
                'jeder Schlag',
              ],
              [
                '[[good:amulet_thunder|Donneramulett]]',
                'zusätzlicher Schaden und eine Chance auf einen Blitz, der den Getroffenen {{thunder.holdSeconds}} s festhält',
                'jeder Schlag',
              ],
              [
                '[[good:amulet_defense|Verteidigungsamulett]]',
                'erlittener Schaden ×{{amulet.defenseFactor}}',
                'jeder erlittene Schlag',
              ],
              [
                '[[good:amulet_speed|Windamulett]]',
                'Schritt {{step.amuletSaved}} s schneller, Schrittaufschläge nur zu {{step.amuletPenaltyPct}}%',
                'jeder Schritt',
              ],
            ],
            foot: 'Feuer-, Frost- und Donneramulett prägt die Münzpräge nicht, Nahrungsamulett und Wachbleibamulett nicht mehr: Man findet sie auf Karten oder erhält sie im Handel oder als Tribut.',
          },
        },
        {
          h: 'Mehrere Amulette zugleich',
        },
        {
          list: [
            'Ein zweites gleiches Amulett bringt nichts.',
            'Verschiedene Amulette wirken zusammen: Stärke und Treffer ergeben bei erfolgreichem Wurf ×{{amulet.comboFactor}}.',
            'Ein kritischer Treffer kann den Getroffenen {{amulet.stunSeconds}} s lang betäuben und bricht dann ab, was er gerade tut, auch einen Schlag. Die Chance beträgt {{amulet.stunBasePct}}% plus den Prozentsatz der Lebenspunkte, den der Treffer gekostet hat. Fahrzeuge sind nicht betroffen.',
            'Mit Nahrungsamulett geht der Siedler nie essen, mit Wachbleibamulett nie schlafen.',
            'Mit dem Amulett des Wanderers trinkt der Siedler keinen Met.',
          ],
        },
        {
          h: 'Wüstenumhang',
        },
        {
          list: [
            'Der [[good:desert_cloak|Wüstenumhang]] belegt einen Platz in der Tasche wie ein Amulett. Wer darin {{cloak.seconds}} s stillsteht, ohne zu gehen, zu arbeiten oder zu kämpfen, ist verborgen: Feinde sehen ihn nicht und greifen ihn nicht an, wilde Tiere auch nicht.',
            'Wer auf dem Nachbarhex steht, sieht ihn, und mit ihm dessen ganze Seite. Geht er weg, verbirgt der Umhang wieder.',
            'Ein aufmerksamer Spieler kann ihn trotzdem finden: Wo er steht, flimmert ganz schwach die Luft. Seine Soldaten bemerken es nicht, und die Minikarte zeigt es nicht.',
            'Ein Schritt, Arbeit, ein eigener Schlag und jeder Treffer verraten ihn sofort, und die {{cloak.seconds}} s beginnen von vorn. Essen und Schlafen stören nicht.',
            'Die eigene Seite und ihre Verbündeten sehen ihn immer, nur blasser.',
            'Der erste Schlag, Schuss oder Wurf aus dem Versteck richtet ×{{cloak.ambushFactor}} Schaden an. Ein Bogen muss noch im Versteck gespannt werden. Mit Schwert, Speer, [[good:javelin|Wurfspeer]] oder [[good:throwing_axe|Wurfbeil]] kann er noch bis {{cloak.ambushSeconds}} s danach zuschlagen. Bis dahin geht ein Kämpfer mit Nahkampfwaffe auch {{cloak.rushPct}}% schneller. Der nächste solche Schlag kommt erst, wenn er sich wieder verborgen hat. Ein kritischer Treffer des [[good:amulet_crithit|Trefferamuletts]] erhöht ihn nicht weiter. Der Umhang selbst betäubt niemanden, Amulett und Wurfbeil können es weiterhin.',
            'Wer verborgen auf Verteidigung oder Angriff steht, läuft dem Feind nicht von weitem entgegen. Mit Schwert oder Speer wartet er, bis jemand auf {{cloak.springs}} Hexfelder herankommt, mit dem Bogen, bis jemand in Reichweite ist. Ein Schlag gegen einen der Seinen in der Nähe ruft ihn sofort heraus.',
            'Nur der sarazenische [[job:sewer|Näher]] fertigt ihn aus {{cloak.wool}} [[good:wool|Wolle]] in der [[building:work_tailor_02|Näherei 3]]. Er verlangt so viel Erfahrung wie der Bau dieser Näherei: {{cloak.works}} Arbeiten im Beruf.',
            'Im [[article:bazaar|Basar]] gibt es ihn auch zu kaufen. Jede Nation kann einen erbeuteten Umhang tragen.',
            'Der [[article:assistant|Assistent]] schickt nur Soldaten nach ihm, Bogenschützen zuerst. Die Reihenfolge der Waffen stellst du unter dem Schalter ein.',
          ],
        },
        {
          h: 'Gift',
        },
        {
          p: '[[good:poison|Gift]] belegt einen Platz in der Tasche wie Tränke und Amulette und reicht für {{poison.uses}} vergiftete Hiebe. Nur der ägyptische [[job:druid|Druide]] braut es, in der [[building:work_druid_01|Alchemistenhütte 2]] oder [[building:work_druid_02|3]], aus [[good:water|Wasser]], [[good:mushroom|Pilzen]], [[good:herb|Kräutern]] und [[good:crockery|Geschirr]]. Erbeutetes Gift kann jedes Volk tragen.',
        },
        {
          list: [
            'Ein Hieb oder Pfeil, der einen Menschen oder ein Tier verwundet, vergiftet ihn: Über {{poison.seconds}} s verliert er {{poison.pct}}% des Schadens dieses Hiebs noch einmal. Daran kann er sterben.',
            'Jeder weitere Hieb legt sein Gift dazu, und alles wirkt dann von Neuem über {{poison.seconds}} s.',
            'Solange das Gift wirkt, heilen ein [[good:potion_heal_big|Heiltrank]] und ein [[good:balm_heal|Heilbalsam]] den Getroffenen um {{poison.healingLostPct}}% weniger.',
            'Gift gibt weniger Schaden als das [[good:amulet_strength|Stärkeamulett]], und er kommt verzögert. Stirbt der Gegner sofort, verfällt der Rest.',
            'Ein Pfeil verbraucht sein Gift schon beim Abschuss, ein Fehlschuss verschwendet es also.',
            'Gebäuden, Palisaden und Fahrzeugen schadet Gift nicht.',
          ],
        },
        {
          h: 'Berserkertrank',
        },
        {
          p: 'Der [[good:potion_berserker|Berserkertrank]] belegt einen Platz im Rucksack wie Tränke und Amulette. Schlucke: {{brew.uses}}. Nur Wikinger brauen ihn, in der [[building:work_druid_01|Alchemistenhütte 2]].',
        },
        {
          list: [
            'Nur wer im Nahkampf kämpft, trinkt ihn. Ein Bogenschütze trinkt ihn nie. Ein Held kann ihn tragen.',
            'Er trinkt einen Schluck von selbst, auf der Stelle, sobald sein Schlag Schaden anrichtet oder ihn selbst ein Schlag trifft.',
            'Ein Schluck löst {{brew.rageSeconds}} s Raserei aus: Schläge {{brew.attackPct}}% schneller, Marsch {{brew.walkPct}}% schneller, {{brew.takenPct}}% weniger Schaden durch jeden Schlag.',
            'Nach der Raserei ist er {{brew.spentSeconds}} s lang geschwächt: Schläge {{brew.spentAttackPct}}% langsamer, Marsch {{brew.spentWalkPct}}% langsamer als normal. Ein Geschwächter trinkt nicht. Nimmt er einen Bogen oder eine Armbrust, endet die Raserei sofort.',
            'Fällt ein ausgeteilter oder erlittener Schlag in die letzten {{brew.renewSeconds}} s der Raserei und ist noch ein Schluck übrig, trinkt er ihn: Die Raserei dauert volle {{brew.rageSeconds}} s länger, ohne Schwäche dazwischen.',
            'Ein Rasender leuchtet rot, ein Geschwächter wirkt abgedunkelt.',
          ],
        },
        {
          h: 'Trank des Verschwimmens',
        },
        {
          p: 'Der [[good:potion_agility|Trank des Verschwimmens]] belegt einen Platz im Rucksack wie Tränke und Amulette. Schlucke: {{agility.uses}}. Die Druiden jedes Volkes brauen ihn in der [[building:work_druid_01|Alchemistenhütte 2]], die ägyptischen auch in der [[building:work_druid_02|3]], aus denselben Zutaten wie einen Heiltrank.',
        },
        {
          list: [
            'Wer ihn trägt, trinkt von selbst einen Schluck, an Ort und Stelle, wenn ein Pfeil ihn verwunden würde. Schon diesem Pfeil kann er ausweichen, selbst einem tödlichen. Bogen- und Armbrustschützen trinken ihn nie. Ein Held darf ihn tragen.',
            'Nach dem Schluck fliegt {{agility.seconds}} s lang jeder Pfeil, der ihn treffen würde, egal von welcher Seite, mit {{agility.dodgePct}}% Chance daneben und bleibt zu seinen Füßen im Boden stecken. Der Schild des Kurzschwerts wirkt getrennt davon und wird zuerst geprüft.',
            'In den ersten {{agility.hasteSeconds}} s nach dem Schluck geht er bis zu {{agility.walkPct}}% schneller.',
            'Er weicht nur Pfeilen und Bolzen aus. Schläge im Nahkampf, geworfene Speere und Beile und Katapultsteine treffen wie immer.',
            'Ist die Wirkung vorbei, trinkt er beim nächsten Pfeil, der ihn verwunden würde, den nächsten Schluck.',
          ],
        },
        {
          h: 'Griechisches Feuer',
        },
        {
          p: '[[good:greek_fire|Griechisches Feuer]] belegt einen Platz in der Tasche wie Tränke und Amulette und reicht für {{greekFire.uses}} Schüsse. Nur die Byzantiner stellen es her, in der [[building:work_druid_01|Alchemistenhütte 2]], aus [[good:mushroom|Pilzen]], [[good:crockery|Geschirr]] und [[good:wood|Holz]]. Erbeutetes kann jedes Volk tragen.',
        },
        {
          list: [
            'Ein Bogen- oder Armbrustschütze, der es trägt, schießt brennende Pfeile. Sie richten an Menschen {{greekFire.bodyPct}}% mehr Schaden an, an Gebäuden, Palisaden und Fahrzeugen {{greekFire.structurePct}}% mehr.',
            'Sie können ihr Ziel auch in Brand setzen.',
            'Stirbt das Ziel, bevor der Pfeil losfliegt, zählt der Schuss nicht.',
            'Die Byzantiner bauen statt des gewöhnlichen Katapults das [[building:catapult_byzantine|Byzantinische Katapult]]. Es kostet {{catapultByzantine.greekFire}} Griechisches Feuer mehr, schießt brennende Steine und fährt schneller.',
          ],
        },
        {
          h: 'In Brand setzen',
        },
        {
          table: {
            head: [
              'Chance auf einen Brand',
              '[[good:amulet_fire|Feueramulett]]',
              '[[good:greek_fire|Griechisches Feuer]]',
              '[[building:catapult_byzantine|Byzantinisches Katapult]]',
            ],
            rows: [
              [
                'Ohne Rüstung, Tunika, Leder, Tiere',
                '{{fire.amuletBare}}%',
                '{{fire.jarBare}}%',
                '{{fire.stoneBare}}%',
              ],
              ['Kette und Platte', '{{fire.amuletMetal}}%', '{{fire.jarMetal}}%', '{{fire.stoneMetal}}%'],
              [
                'Gebäude und Fahrzeug',
                '{{fire.amuletStructure}}%',
                '{{fire.jarStructure}}%',
                '{{fire.stoneStructure}}%',
              ],
            ],
          },
        },
        {
          table: {
            head: ['Kostet Gesundheit', 'Kleines Feuer', 'Großes Feuer'],
            rows: [
              [
                'Mensch und Tier',
                '{{fire.small}} in {{fire.smallSeconds}} s',
                '{{fire.big}} in {{fire.bigSeconds}} s',
              ],
              [
                'Fahrzeug',
                '{{fire.vehicleSmall}} in {{fire.vehicleSmallSeconds}} s',
                '{{fire.vehicleBig}} in {{fire.vehicleBigSeconds}} s',
              ],
              [
                'Gebäude',
                '{{fire.houseSmall}} in {{fire.houseSmallSeconds}} s',
                '{{fire.houseBig}} in {{fire.houseBigSeconds}} s',
              ],
            ],
          },
        },
        {
          list: [
            'Ein schwerer Hieb setzt öfter in Brand. Nimmt er {{fire.doublesPct}}% der Gesundheit, ist die Chance doppelt so groß.',
            'Menschen und Tiere trifft das große Feuer umso öfter, je mehr Gesundheit der Hieb nahm, Gebäude und Fahrzeuge, je stärker sie beschädigt sind.',
            'Es brennt immer nur ein Feuer. Palisaden und Tore brennen nicht.',
          ],
        },
        {
          h: 'Wer sie trägt',
        },
        {
          table: {
            head: ['Wer', 'Was er trägt'],
            rows: [
              ['Erwachsener Mann', '{{amulet.slots}} Plätze für Getränke und Amulette, in jedem Beruf.'],
              ['Soldat', 'Auf diesen Plätzen auch Nahrung und [[good:provisions|Proviant]].'],
              ['Frau, Kind', 'Nichts.'],
            ],
            foot: 'Was ein Held trägt: [[article:heroes|Helden]].',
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

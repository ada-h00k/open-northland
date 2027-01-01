import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Völker',
  items: [
    {
      id: 'nations',
      name: 'Die Völker im Vergleich',
      lead: 'Maßstab sind die Wikinger. Einzelheiten stehen auf der Seite jedes Volkes.',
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
      name: 'Jagdhütte',
      lead: 'Ein Gebäude, das nur die Franken haben. Sie waren hervorragende Jäger, und es liefert ihnen endlos Wild, sie kommen also ohne Viehzüchterei aus.',
      blocks: [
        { h: 'So funktioniert sie' },
        {
          steps: [
            'Ein [[job:hunter|Jäger]] legt {{hut.near}}-{{hut.far}} Hexfelder von der Hütte Schlingen aus und sucht Fährten.',
            'Nach etwa {{hut.signsNovice}} Versuchen stößt er auf ein Tier, ein Meister schon nach {{hut.signsMaster}}. Den Fortschritt zeigt sein Fenster.',
            'Er trägt die Beute zur Hütte und macht daraus {{hut.meat}} [[good:meat|Fleisch]] und {{hut.leather}} [[good:leather|Leder]].',
          ],
        },
        { p: 'Gibt es in der Nähe wilde Tiere, jagt er zuerst diese.' },
        { h: 'Wohin damit' },
        {
          list: [
            'An den Rand der Siedlung. Ein Versuch {{hut.wild}} Hexfelder von Gebäuden entfernt zählt voll, direkt neben einem Gebäude nur zu {{hut.townSign}} %.',
            'Wächst die Siedlung um die Hütte herum, gehen die Jäger weiter und suchen länger.',
            'Eine [[article:work-flag|Arbeitsfahne]] verlegt die Suche woandershin, die Beute kommt trotzdem zur Hütte.',
            'Auf Wiesen und im Schnee gibt es Hirsche, in der Wüste Ziegen, im Gebirge beide.',
          ],
        },
        { h: 'Wie viele Jäger' },
        {
          p: 'In der Hütte arbeiten bis zu {{hut.hunters}} Jäger und ein [[job:carrier|Träger]]. Alle Hütten teilen sich dasselbe Wild: Jeder weitere Jäger bringt weniger dazu, ab dem {{hut.pastLast}}. nichts mehr.',
        },
        {
          table: {
            head: ['Jäger in allen Hütten', 'Jeder von ihnen findet', 'Zusammen'],
            rows: [
              ['{{hut.countOne}}', '{{hut.eachOne}}%', '{{hut.togetherOne}}%'],
              ['{{hut.countTwo}}', '{{hut.eachTwo}}%', '{{hut.togetherTwo}}%'],
              ['{{hut.countFour}}', '{{hut.eachFour}}%', '{{hut.togetherFour}}%'],
              ['{{hut.countEight}}', '{{hut.eachEight}}%', '{{hut.togetherEight}}%'],
            ],
            num: [0, 1, 2],
          },
        },
        { h: 'Erfahrung' },
        {
          p: 'Der Versuch eines Meisters zählt {{hut.skill}} % mehr. Erfahrung und Werkzeug bringen auch mehr Stücke aus einer Beute.',
        },
        { h: 'Volle Hütte' },
        {
          p: 'Fehlt der Platz für Fleisch oder Leder, tragen die Jäger es in ein Lager. Ist auch dort für eines davon kein Platz, geht der Überschuss verloren. Ist für beides keiner, ruht die Jagd.',
        },
      ],
      see: ['building:work_hunter_hut', 'job:hunter', 'article:wildlife', 'article:work-flag'],
    },
    {
      id: 'rites',
      name: 'Riten der Byzantiner',
      lead: 'Byzantinische Priester machen im Tempel aus Münzen Gnade. Mit Gnade bezahlst du Riten, die dein Heer schützen oder die Produktion steigern.',
      blocks: [
        { h: 'So funktioniert es' },
        {
          steps: [
            'Im [[building:work_temple|Tempel]] opfert ein [[job:priest|Priester]] eine [[good:coin|Münze]]. Jede gibt {{nation.byzantine.graceCoin}} Gnade, von einem Priester mit voller Erfahrung {{nation.byzantine.graceCoinFull}}.',
            'Die Gnade aller deiner Tempel kommt in einen gemeinsamen Vorrat, höchstens {{nation.byzantine.graceMax}}.',
            'Reicht sie für einen Ritus, bekommst du eine Meldung. Du hältst ihn ab, wann du willst, mit einer Schaltfläche unter Aktionen.',
          ],
        },
        { h: 'Riten' },
        {
          table: {
            head: ['Ritus', 'Wirkung', 'Dauer'],
            rows: [
              [
                'Göttliche Obhut',
                'Jeder Soldat und Held, den du im Moment des Ritus hast, kann einen tödlichen Hieb überleben. Ihm bleiben {{nation.byzantine.carePct}}% Gesundheit',
                '{{nation.byzantine.careTime}}',
              ],
              [
                'Goldenes Zeitalter',
                'Jeder Durchlauf in den Werkstätten gibt {{nation.byzantine.agePct}}% eines Stücks mehr aus denselben Rohstoffen. Münzen sind ausgenommen',
                '{{nation.byzantine.ageTime}}',
              ],
            ],
            foot: 'Beide Riten können gleichzeitig wirken. Denselben kannst du erst wieder abhalten, wenn er endet. Wen ein Ritus betrifft, den umgibt ein Schein.',
          },
        },
        { h: 'Kosten in Gnade' },
        {
          table: {
            head: ['Menschen in der Siedlung', 'Göttliche Obhut', 'Goldenes Zeitalter'],
            rows: [
              [20, '{{nation.byzantine.careCost20}}', '{{nation.byzantine.ageCost20}}'],
              [100, '{{nation.byzantine.careCost100}}', '{{nation.byzantine.ageCost100}}'],
              [300, '{{nation.byzantine.careCost300}}', '{{nation.byzantine.ageCost300}}'],
            ],
            num: [1, 2],
            foot: 'Die Kosten steigen mit je {{nation.byzantine.riteStep}} Menschen, immer langsamer.',
          },
        },
        { h: 'Priester' },
        {
          list: [
            'Für jeden Priester wählst du in seinem Fenster unter Produktion, ob er Soldaten segnet oder Gnade sammelt. Soll er beides tun, segnet er zuerst.',
            'Die Münzen bringen die Priester des Tempels selbst und sein [[job:carrier|Träger]].',
            'Wie Priester Soldaten heilen: [[article:religion|Religion und Tempel]].',
          ],
        },
      ],
      see: ['building:work_temple', 'job:priest', 'good:coin', 'article:religion'],
    },
    {
      id: 'bazaar',
      name: 'Basar',
      lead: 'Ein Gebäude, das nur die Sarazenen haben, ein Volk von Händlern. Hier werden aus Waren, von denen du zu viel hast, solche, die dir fehlen.',
      blocks: [
        { h: 'So läuft der Handel' },
        {
          steps: [
            'Im Fenster des Basars wählst du für die Waren Verkauf oder Kauf.',
            '[[job:trader|Händler]] schlendern an den Ständen entlang, und Leute aus der Umgebung kommen von selbst zum Reden. Ein Gespräch bringt {{market.talk}} Handelswert, auch wenn keine Ware zum Verkauf oder Kauf gewählt ist.',
            'Um die vereinbarten Geschäfte kümmert sich der Händler, der der Tür am nächsten steht. Er geht hinein, oft für mehrere auf einmal, und braucht für jedes {{market.dealTime}}: Er verkauft ein Stück aus dem Regal und kauft ein Stück einer gewählten Ware, wenn der Handelswert reicht. Die anderen reden weiter. Kommt lange niemand, gibt es Geschäfte auch ohne Gespräch, aber seltener.',
            'Ein [[job:carrier|Träger]] bringt und holt die Waren, und die Händler helfen, wenn nichts mehr zum Verkaufen da ist.',
          ],
        },
        {
          p: 'Der Basar fasst {{market.purse}} Handelswert und {{market.pursePerPerson}} mehr für jeden deiner Leute. Ist er voll, ruht der Verkauf, bis die Händler etwas kaufen.',
        },
        { h: 'Preise' },
        { data: 'market' },
        {
          list: [
            'Ein Kauf kostet {{market.buyPct}}% des Verkaufspreises, am Weiterverkauf verdienst du also nichts.',
            'Jedes verkaufte Stück senkt den Preis der Ware, jedes gekaufte hebt ihn. Handelst du nicht mehr damit, kehrt der Preis zum üblichen zurück: Nach {{market.recovery}} ist noch etwa ein Drittel des Unterschieds übrig.',
            'Die Händler verkaufen nicht unter {{market.floorPct}}% des üblichen Preises und kaufen nicht über {{market.ceilingPct}}%. Sie warten, bis der Preis besser wird.',
            'Den [[good:desert_cloak|Wüstenumhang]] bekommst du hier, bevor deine [[building:work_tailor_02|Näherei 3]] ihn fertigt. Er ist die teuerste Ware, und niemand kauft ihn zurück.',
          ],
        },
        { h: 'Kriegsbeute' },
        {
          p: 'Der Basar verdient auch am Krieg. Getötete Feinde und zerstörte Gebäude bringen sofort Handelswert, wo auch immer deine Armee kämpft.',
        },
        {
          list: [
            'Ein Soldat oder Held: {{market.spoilsSoldier}}. Ein erwachsener Siedler: {{market.spoilsCivilian}}. Ein Gebäude: {{market.spoilsBuilding}} je {{market.spoilsHitpoints}} Gesundheit, also {{market.spoilsWeakest}} bis {{market.spoilsStrongest}}. Kinder, Monster, Palisaden und unfertige Baustellen bringen nichts.',
            'Jede Beute senkt den Satz der nächsten. {{market.spoilsHalf}} Soldaten, die auf einmal fallen, halbieren ihn. Nach {{market.recovery}} Ruhe zählt nur noch etwa ein Drittel von ihnen, und danach steigt der Satz wieder auf den vollen.',
            'Mehrere kleinere Angriffe mit Pausen bringen mehr als eine riesige Schlacht.',
            'Beute bekommt nur ein fertiger Basar, und was nicht hineinpasst, geht verloren. Baue ihn vor dem Krieg und gib den Handelswert laufend aus.',
          ],
        },
        { h: 'So verdienst du am meisten' },
        {
          list: [
            'Verkaufe mehrere Waren zugleich. Der Preis jeder Ware sinkt für sich.',
            'Baue den Basar an einem belebten Ort nahe einem Lager. Ist niemand in der Nähe, verkauft ein Händler allein, aber viel langsamer und ohne Punkte für das Gespräch.',
            'Überlass Geschirr, Möbel, Schuhe und Pergament erfahrenen Handwerkern: Sie machen aus denselben Rohstoffen mehr Stücke zum Verkaufen.',
            'Behalte im Basar dieselben Händler. Ein erfahrener schließt {{haul.pair}} Geschäfte auf einmal ab, bei 50% Erfahrung jedes zweite Mal.',
          ],
        },
        { h: 'Bau und Arbeit' },
        {
          list: [
            'Du kannst nur einen Basar haben. Für den Bau brauchst du einen Händler, [[good:tile|Dachziegel]] und [[good:ornament|Marmor]]. Arbeitsplätze: Händler {{market.merchants}}, Träger {{market.carriers}}.',
            'Ein Händler des Basars fährt keine [[article:trade|Routen]].',
            'Der Basar nimmt nichts unter dem [[article:hauling|Lagerminimum]] und nichts aus Lagern, die ein Verbündeter mit dir teilt.',
            'Ein Gespräch mit einem Händler hebt die [[article:needs|Soziale Motivation]] der Leute. Dieselbe Person kommt höchstens einmal in {{market.idleRest}}, und wenn sie dafür ihre Arbeit verlässt, einmal in {{market.workRest}}.',
            'Unbeschäftigte kommen aus bis zu {{market.idleReach}} Hexfeldern Entfernung vom Eingang, Leute bei der Arbeit aus bis zu {{market.workReach}}. Soldaten, Kinder und alle, die Waren tragen, hacken oder bauen, kommen nicht.',
          ],
        },
      ],
      see: ['building:work_bazaar', 'job:trader', 'article:trade', 'article:hauling'],
    },
    {
      id: 'pyramid',
      name: 'Pyramide des Seth',
      lead: 'Das letzte Gebäude der Ägypter. Es beschwört einen Sandsturm, der den Kampf verlangsamt, sodass Gift und Heilbalsam Zeit haben zu wirken.',
      blocks: [
        { h: 'So funktioniert es' },
        {
          steps: [
            'Ein [[job:priest|Priester]] verbraucht für ein Gebet {{storm.oil}} [[good:holy_oil|Öl]] und {{storm.coins}} [[good:coin|Münze]] und erhöht den [[good:wrath_of_set|Zorn des Seth]] um {{storm.step}}%. Ein Gebet dauert {{storm.prayer}} s. Ein erfahrener erreicht für denselben Preis mehr.',
            'Bei voller Ladung klickst du den Sturm unter Aktionen an.',
            'Du wählst eine Stelle, höchstens {{storm.near}} Hexfelder von einem deiner Kämpfer entfernt. Der Sturm verbraucht die ganze Ladung.',
          ],
        },
        { h: 'Was der Sturm bewirkt' },
        {
          table: {
            head: ['Betrifft', 'Ägypter', 'Andere Kämpfer'],
            rows: [
              ['Gang', '{{storm.kinWalk}}% langsamer', '{{storm.walk}}% langsamer'],
              ['Angriffe', '{{storm.kinAttack}}% langsamer', '{{storm.attack}}% langsamer'],
              [
                'Pfeile, Wurfspeere und Wurfbeile',
                '{{storm.shots}}% fliegen am Ziel vorbei',
                '{{storm.shots}}% fliegen am Ziel vorbei',
              ],
            ],
          },
        },
        {
          table: {
            head: ['Eigenschaft', 'Wert'],
            rows: [
              [
                'Dauer',
                'baut sich {{storm.gather}} s lang auf, dann weht er {{storm.seconds}} s mit voller Kraft',
              ],
              [
                'Reichweite',
                'volle Kraft bis {{storm.core}} Hexfelder von der Mitte, danach schwächer, bei {{storm.radius}} Hexfeldern zu Ende',
              ],
              [
                'Bewegung',
                'zieht zufällig umher, höchstens {{storm.wander}} Hexfelder von der gewählten Stelle',
              ],
            ],
          },
        },
        {
          list: [
            'Es zählt das Volk des Kämpfers, nicht, wem er dient: Ägypter eines Feindes bremst der Sturm wie deine. Zivilisten bremst er nicht.',
            'Die Pfeile von Helden und Türmen trägt der Wind genauso ab.',
            'Katapultsteine lenkt er nicht ab.',
            'Zwei Stürme an einer Stelle wirken nicht stärker als einer. Wer den Sturm verlässt, ist wieder so schnell wie zuvor.',
          ],
        },
        { h: 'Bau und Arbeit' },
        {
          list: [
            'Du kannst nur eine Pyramide haben. Ein [[job:druid|Druide]] entdeckt sie nach {{storm.works}} Arbeiten, und die Siedlung muss schon ihren ersten Priester haben.',
            '{{storm.priests}} Priester und ein [[job:carrier|Träger]] arbeiten dort. Ist die Ladung voll, beten sie nicht und verbrauchen keine Waren.',
          ],
        },
      ],
      see: ['building:work_pyramid', 'job:priest', 'good:holy_oil', 'good:poison', 'good:balm_heal'],
    },
  ],
};

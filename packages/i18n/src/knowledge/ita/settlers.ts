import type { ArticleGroup } from '../article.js';

export const SETTLERS: ArticleGroup = {
  group: 'Coloni',
  items: [
    {
      id: 'needs',
      name: 'Bisogni',
      lead: 'Quando una barra scende al {{need.drivePct}}%, il colono lascia il lavoro e va a ricaricarla.',
      blocks: [
        {
          p: "L'impostazione della lobby «Bisogni: Disattivati» blocca le barre ed elimina la fame.",
        },
        {
          h: 'Barre',
        },
        {
          table: {
            head: ['Barra', 'Cala col tempo', 'Cala lavorando', 'Si ricarica con', 'Allo 0%'],
            rows: [
              [
                'Energia',
                '{{need.energyMinutePct}}% al minuto',
                'sì',
                '[[article:food|un pasto]]',
                '[[article:health|muore dopo {{health.starveTime}}]]',
              ],
              [
                'Resistenza',
                '{{need.staminaMinutePct}}% al minuto',
                'sì',
                'il sonno',
                'attacchi più lenti del {{fatigue.spentAttackPct}}% e probabilità di un tiro preciso più bassa di {{fatigue.spentAimPct}} punti percentuali; il passo rallenta già dal {{need.drivePct}}%',
              ],
              [
                'Socialità',
                '{{need.companyMinutePct}}% al minuto',
                'no',
                'la conversazione',
                'nessuna penalità',
              ],
              [
                'Religione',
                'no',
                'solo con armi e armature',
                '[[article:religion|la preghiera]]',
                'non fabbrica armi né armature',
              ],
            ],
            foot: 'A inizio mappa ogni barra è casuale, {{need.startMinPct}}-100%.',
          },
        },
        {
          h: 'Lavoro, cammino e combattimento',
        },
        {
          table: {
            head: ['Che cosa fa', 'Energia al minuto', 'Resistenza al minuto'],
            rows: [
              ['Sta fermo', '{{need.energyMinutePct}}%', '{{need.staminaMinutePct}}%'],
              ['Cammina', '{{walk.energyPct}}%', '{{need.staminaMinutePct}}%'],
              ['Lavora, uguale in ogni mestiere', '{{work.energyPct}}%', '{{work.staminaPct}}%'],
              [
                'Combatte: ogni colpo e tiro, anche il tiro del cacciatore',
                '{{combat.energyPct}}%',
                '{{combat.staminaPct}}%',
              ],
            ],
            num: [1, 2],
            foot: 'Questi numeri comprendono già il calo col tempo.',
          },
        },
        {
          list: [
            'Con le [[good:shoes|Scarpe]] il colono non perde nulla in più per il carico.',
            'Scalzo perde più energia al minuto: il {{barefoot.roadPct}}% su strada, il {{barefoot.landPct}}% su terreno normale e il {{barefoot.roughPct}}% su sabbia, montagne e neve. Sotto carico sono il {{barefoot.roadLadenPct}}%, il {{barefoot.landLadenPct}}% e il {{barefoot.roughLadenPct}}%.',
            'Le donne non portano scarpe, ma camminando perdono quanta energia perdono da ferme: il {{need.energyMinutePct}}% al minuto.',
          ],
        },
        {
          p: 'I [[tribe:1|Vichinghi]] in combattimento perdono meno degli altri: il {{nation.viking.combatPct}}% di energia e il {{nation.viking.combatStaminaPct}}% di resistenza al minuto. Il tiro del cacciatore costa loro quanto agli altri.',
          when: 'nation.viking.combatPct',
        },
        {
          h: 'Soglie',
        },
        {
          figure: {
            id: 'need-bar',
            caption: 'Cosa succede su una barra',
          },
        },
        {
          table: {
            head: ['Livello', 'Cosa succede'],
            rows: [
              [
                '{{need.criticalPct}}%',
                'Avviso per energia, resistenza o religione. Con energia o resistenza a questo livello il carico non aspetta più: finisce a terra o resta nel carretto parcheggiato.',
              ],
              [
                '{{need.drivePct}}%',
                "Finisce il compito, consegna il carico che porta e lascia il lavoro. Con l'energia bassa interrompe anche un tragitto a mani vuote e mangia sul posto il cibo che porta. Con la resistenza bassa, ogni passo dura {{step.tiredExtra}} s in più, gli attacchi sono più lenti del {{fatigue.tiredAttackPct}}% e la probabilità di un tiro preciso scende di {{fatigue.tiredAimPct}} punti percentuali.",
              ],
              [
                '{{need.satedPct}}%',
                'A casa ricarica resistenza, poi energia, fino a questo livello, ed esce.',
              ],
              [
                '{{need.overfillPct}}%',
                'Il massimo di una barra. Un pasto o un sonno a casa possono accumulare una riserva oltre il 100%.',
              ],
            ],
          },
        },
        {
          h: 'Sonno',
        },
        {
          table: {
            head: ['Chi', 'Durata del sonno', 'Resistenza per sonno: fuori casa', 'a casa'],
            rows: [
              ['Uomo', '{{sleep.manSeconds}} s', '+{{sleep.manAwayPct}}%', '+{{sleep.manHomePct}}%'],
              [
                '[[job:woman|Donna]]',
                '{{sleep.womanSeconds}} s',
                '+{{sleep.womanAwayPct}}%',
                '+{{sleep.womanHomePct}}%',
              ],
              [
                'Mercante, esploratore (sempre come a casa)',
                '{{sleep.manSeconds}} s',
                '+{{sleep.manHomePct}}%',
                '-',
              ],
              ['Soldato (ovunque dorma)', '{{sleep.soldierSeconds}} s', '+{{sleep.soldierPct}}%', '-'],
            ],
            num: [1, 2, 3],
          },
        },
        {
          h: 'Eccezioni',
        },
        {
          table: {
            head: ['Chi', 'Barre'],
            rows: [
              ['Neonato, bambino', 'Nessuna. Un adulto parte dal 100% su ogni barra.'],
              ['[[article:heroes|Eroe]]', 'Nessuna.'],
              ['Mostri, animali', 'Nessuna.'],
              ['Soldato', 'Niente socialità.'],
              [
                "Chi porta l'[[good:amulet_wanderer|Amuleto del viandante]]",
                'Energia e resistenza non calano né col tempo, né al lavoro, né camminando, né a piedi nudi. Pasti e sonno le ricaricano ancora, socialità e religione funzionano come sempre.',
              ],
              ['Passeggero di un carro', 'Le barre non calano, la salute non cambia.'],
              [
                'Passeggero di una nave',
                'Prima beve ciò che porta con sé. Con la nave attraccata scende a terra a mangiare, in mare mangia dalla stiva. Dorme come fuori casa, conversa. Prega solo una volta a terra.',
              ],
            ],
          },
        },
        {
          h: 'Religione e socialità',
        },
        {
          p: 'Un colono prega finché la religione arriva al 100% o finché energia o resistenza scendono al {{need.drivePct}}%. Chi prega, dove e cosa ottiene: [[article:religion|Religione e tempio]].',
        },
        {
          table: {
            head: ['Attività', 'Tempo', 'Effetto'],
            rows: [
              [
                'Conversare',
                '{{talk.shortSeconds}}-{{talk.longSeconds}} s',
                'Fino a +{{talk.pct}}% di socialità.',
              ],
              ['Avere un figlio, ciascun genitore', '-', '+{{family.coupleCompanyPct}}% di socialità.'],
              ['Un sorso di [[good:beer|Birra]]', '-', 'La socialità non scende per {{draught.beerHold}}.'],
            ],
            num: [1],
          },
        },
        {
          list: [
            'Un colono cerca di parlare con qualcuno vicino che sta in ozio o che ne ha voglia anche lui. Più bassa è la sua socialità, più lontano va e più facilmente distoglie qualcuno dal lavoro.',
            'Quando la socialità scende sotto il {{need.passingChatPct}}%, scambia due parole con un vicino del genere anche tra un compito e il successivo, al massimo a pochi passi dal lavoro.',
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
      name: 'Cibo',
      lead: 'Il cibo è pane, carne e pesce. Un pasto consumato a casa dà {{home.factor}} volte più energia.',
      blocks: [
        {
          h: 'Cosa dà un pasto',
        },
        {
          table: {
            head: ['Pasto', 'Energia fuori casa', 'Energia a casa', 'Socialità'],
            rows: [
              ['[[good:bread|Cibo]]', '+{{meal.plainPct}}%', '+{{meal.plainHomePct}}%', '-'],
              [
                '[[good:candy|Torta]]',
                '+{{meal.candyPct}}%',
                '+{{meal.candyHomePct}}%',
                '+{{meal.candyCompanyPct}}%',
              ],
              ['Cespuglio maturo', '+{{meal.plainPct}}%', '-', '-'],
            ],
            num: [1, 2, 3],
            foot: 'Un pasto dura {{meal.seconds}} s e consuma 1 unità. I soldati non mangiano a casa, e la torta dà loro quanto il cibo: +{{meal.plainPct}}%.',
          },
        },
        {
          p: "Un colono con le [[good:spice|Spezie]] nella bisaccia usa un pizzico a ogni pasto, a casa e fuori, anche al cespuglio, e riceve in più +{{spice.energyPct}}% di energia e +{{spice.staminaPct}}% di resistenza. Tiene il pizzico per un pasto successivo quando nella barra dell'energia non c'è più posto per tutto il bonus: una barra arriva al massimo al {{need.overfillPct}}%.",
        },
        {
          p: 'Un colono va a mangiare dove è più vicino, anche in una bottega che ha cibo nelle scorte. Dove torta e cibo stanno nello stesso posto, prende la torta.',
        },
        {
          h: 'Dove mangia un colono',
        },
        {
          steps: [
            "Nella dispensa di casa sua, se la porta dell'abitazione è al massimo a {{reach.walk}} esagoni.",
            'Nel magazzino, nella bottega o nel mucchio a terra più vicino entro {{reach.goods}} esagoni, oppure a un cespuglio maturo a meno di {{reach.bushAtHand}} esagoni.',
            'Al cespuglio maturo più vicino entro {{reach.goods}} esagoni.',
            'Al cibo più vicino ovunque possa arrivare a piedi, anche nella sua abitazione se è più lontana.',
          ],
        },
        {
          p: 'Le dispense delle altre famiglie e le scorte degli altri giocatori sono chiuse. Un cespuglio non è di nessuno. I [[article:roads|cartelli indicatori]] estendono queste distanze. Nessuno mangia o porta a casa scorte al di sotto della [[article:hauling|scorta minima]].',
        },
        {
          p: 'Un soldato può anche portare cibo nella bisaccia e mangiarlo sul posto: [[article:draughts|Pozioni e amuleti]].',
        },
        {
          h: 'Rifornimento della dispensa',
        },
        {
          steps: [
            "Una [[job:woman|Donna]] con un'abitazione finita prende prima la [[good:meat|Carne]] dall'[[building:work_animal_farm|Allevamento]] più vicino, altrimenti il cibo più vicino fuori dalle abitazioni.",
            'Porta a casa {{haul.carry}} unità.',
            "Con il [[good:crockery|Vasellame]] nell'abitazione, ogni consegna mette {{haul.crockeryDelivery}} unità nella dispensa.",
          ],
        },
        {
          p: 'Una donna porta cibo finché la dispensa è piena. Limiti: [[article:family|Famiglia e casa]].',
        },
      ],
      see: ['article:needs', 'article:family', 'article:gathering', 'good:bread', 'good:candy'],
    },
    {
      id: 'health',
      name: 'Salute e guarigione',
      lead: 'Una persona ha {{health.human}} punti salute, e la salute piena torna da sola in {{health.regenMinutes}} minuti.',
      blocks: [
        {
          h: 'Cosa cambia la salute',
        },
        {
          table: {
            head: ['Fonte', 'Variazione', 'Condizione', 'Tempo per {{health.human}} di salute'],
            rows: [
              [
                'Rigenerazione',
                '+{{health.regenPerSecond}}/s',
                'Energia sopra lo 0%, anche in combattimento',
                '{{health.regenTime}}',
              ],
              [
                '[[article:religion|Benedizione di un sacerdote]]',
                '+{{blessing.health}}/s',
                'Un sacerdote in ginocchio vicino',
                '{{blessing.healTime}}',
              ],
              ['Fame', '-{{health.starvePerSecond}}/s', 'Energia 0%', '{{health.starveTime}}'],
            ],
            num: [1, 3],
            foot: 'La rigenerazione si ferma a {{health.human}}, ma la benedizione cura oltre il normale, fino a {{blessing.ceiling}}.',
          },
        },
        {
          p: 'A {{health.nearDeath}} di salute il gioco avvisa che il colono sta morendo, a meno che una pozione curativa non lo stia curando.',
        },
        {
          h: 'Pozioni di guarigione',
        },
        {
          list: [
            "La [[good:potion_heal_big|Pozione di guarigione]] ha {{draught.healUses}} sorsi; è l'unica che il druido prepara. La [[good:potion_heal_small|Pozione di guarigione piccola]] ha {{draught.healSmallUses}} sorsi, agisce allo stesso modo e non si produce più: si trova sulle mappe o si ottiene con il commercio o come tributo.",
            'Quando una ferita lo lascia sotto {{draught.healBelow}} di salute, il colono beve un sorso che restituisce {{draught.healSip}} di salute in {{draught.healSeconds}} s. Beve il successivo solo quando il primo è finito ed è ancora sotto.',
            "Un colpo mortale uccide nonostante la pozione, e la bottiglia non finita resta accanto al caduto. Perciò la pozione rende di più con un'armatura adatta all'arma del nemico, e di meno sotto colpi pesanti e contro più nemici insieme.",
            'Un colono beve anche quando la fame porta la sua salute sotto {{draught.healBelow}}.',
          ],
        },
        {
          h: 'Balsamo curativo',
        },
        {
          list: [
            'Il [[good:balm_heal|Balsamo curativo]] si porta nella borsa e basta per {{balm.uses}} usi. Un uso agisce per {{balm.seconds}} s e restituisce {{balm.perSecond}} di salute al secondo, oltre alla rigenerazione.',
            'Un colono inizia un uso quando una ferita lo lascia sotto {{balm.below}} di salute, e il successivo quando il primo è finito ed è ancora sotto. La salute che il balsamo darebbe oltre il pieno va persa. Non lo salva da un colpo mortale.',
            'Il balsamo e la pozione agiscono ognuno per conto suo e possono curare insieme. Mentre uno dei due agisce, sotto i piedi del colono si vede una debole luce calda, la barra della salute diventa turchese e, passandoci sopra, mostra quanto danno in tutto.',
            "Lo prepara solo il [[job:druid|Druido]] egizio, con [[good:water|Acqua]] ed [[good:herb|Erbe]], nella [[building:work_druid_01|Capanna dell'alchimista 2]] o [[building:work_druid_02|3]]. Ogni nazione può portare il Balsamo che si è procurata.",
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
      name: 'Stati del colono',
      lead: 'Le icone accanto all’equipaggiamento nel pannello di un colono mostrano cosa agisce ora su di lui. Passa il puntatore su un’icona per vedere quando finisce.',
      blocks: [
        { h: 'Dannosi' },
        {
          table: {
            head: ['Stato', 'Cosa fa', 'Da dove viene'],
            rows: [
              [
                '[[state:frozen|Congelato]]',
                'Non si muove, non combatte e non lavora.',
                'Colpi gelidi ripetuti: l’[[good:amulet_frost|Amuleto del gelo]] o un nemico impostato dalla mappa',
              ],
              [
                '[[state:shocked|Folgorato]]',
                'Non si muove e non combatte.',
                'Un fulmine dell’[[good:amulet_thunder|Amuleto del tuono]], per {{thunder.holdSeconds}} s',
              ],
              [
                '[[state:stunned|Stordito]]',
                'Non si muove e non combatte.',
                'Un’[[good:throwing_axe|Ascia da lancio]] per {{throwingAxe.stun}} s, un colpo critico con l’[[good:amulet_crithit|Amuleto della precisione]] per {{amulet.stunSeconds}} s',
              ],
              [
                '[[state:poisoned|Avvelenato]]',
                'In {{poison.seconds}} s perde un altro {{poison.pct}}% del danno del colpo, e pozioni e balsamo lo curano il {{poison.healingLostPct}}% in meno.',
                '[[good:poison|Veleno]] degli Egizi',
              ],
              [
                '[[state:ablaze|Brucia appena o forte]]',
                'Un fuoco piccolo toglie {{fire.small}} di salute in {{fire.smallSeconds}} s, uno grande {{fire.big}} in {{fire.bigSeconds}} s. Di più: [[article:draughts|Incendiare]].',
                '[[good:amulet_fire|Amuleto del fuoco]], [[good:greek_fire|Fuoco greco]], [[building:catapult_byzantine|Catapulta bizantina]]',
              ],
              [
                '[[state:burning|Tra le fiamme]]',
                'Perde fino a {{groundFire.perSecond}} di salute al secondo finché non esce dal fuoco.',
                'Una pietra della [[building:catapult_byzantine|Catapulta bizantina]]: il terreno brucia per {{groundFire.seconds}} s',
              ],
              [
                '[[state:starving|Muore di fame]]',
                'Perde {{health.starvePerSecond}} di salute al secondo finché non mangia.',
                'Energia allo 0%: [[article:health|Salute e guarigione]]',
              ],
              [
                '[[state:spent|Esausto]]',
                'Attacca il {{fatigue.spentAttackPct}}% più lentamente, la precisione cala di {{fatigue.spentAimPct}} punti percentuali e cammina più lentamente.',
                'Resistenza allo 0%: [[article:needs|Bisogni]]',
              ],
              [
                '[[state:weakened|Indebolito]]',
                'Attacca il {{brew.spentAttackPct}}% e marcia il {{brew.spentWalkPct}}% più lentamente.',
                '[[good:potion_berserker|Infuso del berserker]]: per {{brew.spentSeconds}} s dopo la furia',
              ],
              [
                '[[state:tired|Stanco]]',
                'Attacca il {{fatigue.tiredAttackPct}}% più lentamente, la precisione cala di {{fatigue.tiredAimPct}} punti percentuali e cammina più lentamente.',
                'Resistenza al {{need.drivePct}}% o meno: [[article:needs|Bisogni]]',
              ],
              [
                '[[state:chilled|Infreddolito]]',
                'Cammina, combatte e lavora più lentamente.',
                'Colpi gelidi, come per il congelamento',
              ],
              [
                '[[state:sandBlown|In una tempesta di sabbia]]',
                'Cammina fino al {{storm.walk}}% e attacca fino al {{storm.attack}}% più lentamente, e le frecce mancano il bersaglio.',
                '[[article:pyramid|Piramide di Seth]]',
              ],
              [
                '[[state:faithless|Senza Religione]]',
                'Non produce armi né armature.',
                'Religione allo 0%: [[article:religion|Religione e tempio]]',
              ],
            ],
          },
        },
        { h: 'Utili' },
        {
          table: {
            head: ['Stato', 'Cosa fa', 'Da dove viene'],
            rows: [
              [
                '[[state:hidden|Nascosto]]',
                'I nemici non lo vedono e non lo attaccano.',
                '[[good:desert_cloak|Mantello del deserto]], dopo {{cloak.seconds}} s senza muoversi',
              ],
              [
                '[[state:ambush|Colpo dal nascondiglio]]',
                'Il suo prossimo colpo in mischia o lancio infligge danni ×{{cloak.ambushFactor}}. Con un’arma da mischia fino ad allora cammina più veloce del {{cloak.rushPct}}%.',
                '[[good:desert_cloak|Mantello del deserto]], fino a {{cloak.ambushSeconds}} s dopo il nascondiglio',
              ],
              [
                '[[state:blessed|Benedetto]]',
                'Guadagna {{blessing.health}}-{{blessing.healthFull}} di salute al secondo, fino a {{blessing.ceiling}}.',
                'Un sacerdote è in ginocchio lì vicino: [[article:religion|Religione e tempio]]',
              ],
              [
                '[[state:cared|Sotto la Cura Divina]]',
                'Sopravvive a un colpo mortale.',
                '[[article:rites|Riti dei Bizantini]]',
              ],
              [
                '[[state:raging|Infuriato]]',
                'Attacca il {{brew.attackPct}}% e marcia il {{brew.walkPct}}% più velocemente. I colpi lo feriscono il {{brew.takenPct}}% in meno.',
                '[[good:potion_berserker|Infuso del berserker]] per {{brew.rageSeconds}} s',
              ],
              [
                '[[state:agile|Sfocato]]',
                'Il {{agility.dodgePct}}% di frecce e dardi si pianta nel terreno accanto a lui.',
                '[[good:potion_agility|Pozione della sfocatura]] per {{agility.seconds}} s',
              ],
              [
                '[[state:hastened|Accelerato]]',
                'Cammina fino al {{agility.walkPct}}% più velocemente.',
                '[[good:potion_agility|Pozione della sfocatura]], i primi {{agility.hasteSeconds}} s',
              ],
              [
                '[[state:potionMending|Curato dalla pozione]]',
                'Guadagna {{draught.healPerSecond}} di salute al secondo oltre al normale recupero.',
                '[[good:potion_heal_big|Pozione di guarigione]] per {{draught.healSeconds}} s',
              ],
              [
                '[[state:mending|Curato dal balsamo]]',
                'Guadagna {{balm.perSecond}} di salute al secondo oltre al normale recupero.',
                '[[good:balm_heal|Balsamo curativo]] per {{balm.seconds}} s',
              ],
              [
                '[[state:relief|Rinvigorito]]',
                'Energia e resistenza calano il {{draught.meadReliefPct}}% più lentamente.',
                '[[good:mead|Idromele]]',
              ],
              [
                '[[state:merry|Allegro]]',
                'La socialità non cala.',
                '[[good:beer|Birra]] per {{draught.beerHold}}',
              ],
              [
                '[[state:practised|Corso da maestro]]',
                'Impara la professione attuale ×{{practice.factor}}.',
                '[[building:school|Scuola]] dei Bizantini, per sempre',
              ],
            ],
          },
        },
        { h: 'Impostati dalla mappa' },
        {
          table: {
            head: ['Stato', 'Cosa fa'],
            rows: [
              [
                '[[state:frostBlows|Colpi gelidi]]',
                'I suoi colpi e tiri raffreddano, e se ripetuti congelano.',
              ],
              ['[[state:needsNothing|Senza bisogni]]', 'Le barre dei suoi bisogni restano ferme.'],
              ['[[state:unharmable|Invulnerabile]]', 'Non perde salute.'],
              ['[[state:slow|Rallentato]]', 'Cammina più lentamente.'],
              ['[[state:fast|Accelerato]]', 'Cammina più velocemente.'],
              ['[[state:noExperience|Nessuna esperienza]]', 'Non ne guadagna né lavorando né combattendo.'],
              ['[[state:shoesLast|Scarpe indistruttibili]]', 'Le sue scarpe non si consumano.'],
              ['[[state:ageless|Non cresce]]', 'Resta bambino.'],
            ],
          },
        },
      ],
      see: ['article:needs', 'article:health', 'article:draughts', 'article:aim'],
    },
    {
      id: 'family',
      name: 'Famiglia e casa',
      lead: 'Per nascere, un bambino ha bisogno di cibo in dispensa. Più persone hai, più ne serve.',
      blocks: [
        {
          table: {
            head: ['Le tue persone', 'Cibo per figlio', "Con vasellame nell'abitazione"],
            rows: [
              [
                'fino a {{childFood.tier1.to}}',
                '{{childFood.tier1.food}}',
                '{{childFood.tier1.withCrockery}}',
              ],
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
              ['da {{childFood.tier5.from}}', '{{childFood.tier5.food}}', '{{childFood.tier5.withCrockery}}'],
            ],
            num: [1, 2],
            foot: "Contano tutti, anche bambini e soldati. Con il [[good:crockery|vasellame]] nell'abitazione, ogni figlio ne consuma anche un uso.",
          },
        },
        {
          p: 'Poi i genitori restano insieme in casa per {{family.coupleTime}}. Intanto il padre non lavora. Alla nascita ciascuno guadagna +{{family.coupleCompanyPct}}% di [[article:needs|socialità]]. Nella stessa abitazione più coppie possono fare un figlio nello stesso momento.',
        },
        {
          h: "Assegnare un'abitazione",
        },
        {
          list: [
            "Solo l'ordine «Assegna casa» dà un'abitazione. Nessuno ci si trasferisce da solo, e un matrimonio sposta solo il coniuge.",
            "Un'abitazione ospita tante famiglie quante ne indica la colonna Famiglie della tabella dei livelli, di più con il [[good:furniture|mobilio]]. Su un'abitazione piena l'ordine fallisce.",
            'Una nuova assegnazione sposta tutta la famiglia: il colono, il coniuge e il figlio che cresce.',
          ],
        },
        {
          h: 'Matrimonio',
        },
        {
          list: [
            "Per un matrimonio serve l'ordine «Sposa».",
            "L'ordine unisce il colono all'adulto di sesso opposto più vicino, della stessa nazione e dello stesso giocatore. Una donna prende un uomo con un mestiere prima di un civile.",
            "Il candidato deve trovarsi nel raggio dei [[article:roads|cartelli indicatori]] del colono. Senza candidati l'ordine va perso e il gioco mostra «Nessun partner».",
            'Soldati, eroi, esploratori e chiunque sia mandato in [[building:barracks|Caserma]] o a [[building:school|Scuola]] non si sposano.',
            "Una coppia vive nell'abitazione della moglie, o in quella del marito se lei non ne ha una.",
          ],
        },
        {
          h: 'Crescita',
        },
        {
          table: {
            head: ['Fase', 'Età', 'Dalla nascita'],
            rows: [
              ['Neonato', 'sotto i {{age.childYears}} anni', '0-{{age.childTime}}'],
              [
                'Bambino',
                '{{age.childYears}}-{{age.adultYears}} anni',
                '{{age.childTime}}-{{age.adultTime}}',
              ],
              ['Adulto', 'dai {{age.adultYears}} anni', 'da {{age.adultTime}}'],
            ],
            foot: "Un anno di vita dura {{age.yearSeconds}} s, e il pannello del colono mostra l'età in anni interi. Un bambino gira intorno all'abitazione. Da grande, un maschio diventa un [[job:civilian|Civile]] e una femmina una [[job:woman|Donna]]. Nessuno muore di vecchiaia.",
          },
        },
        {
          h: 'Livelli delle abitazioni',
        },
        {
          figure: {
            id: 'home-levels',
            caption: 'Livelli delle abitazioni',
          },
        },
        {
          data: 'homes',
        },
        {
          p: "La dispensa ha limiti separati per cibo e torta: l'Abitazione 1 contiene {{home.larder}} + {{home.candyLarder}} unità. Un colono può vivere in un'abitazione di un'altra nazione dello stesso giocatore.",
        },
        {
          h: "Arredi dell'abitazione",
        },
        {
          table: {
            head: ['Merce', 'Da', 'Effetto', '1 unità dura', 'La donna rifornisce sotto'],
            rows: [
              [
                '[[good:crockery|Vasellame]]',
                'Abitazione 1',
                'Una consegna di cibo dà {{haul.crockeryDelivery}} unità, e un figlio richiede {{childFood.crockerySaving}} cibo in meno',
                '{{home.crockeryUses}} consegne o figli',
                '{{home.crockeryFetchBelow}}',
              ],
              [
                '[[good:furniture|Mobilio]]',
                'Abitazione 1',
                'Posto per altre famiglie',
                '{{home.furnitureChildren}} figli, {{home.furnitureSleeps}} sonni o {{home.furnitureMeals}} pasti',
                'quando manca un pezzo di scorta',
              ],
              [
                '[[good:holy_oil|Olio]]',
                'Abitazione 3',
                "[[article:religion|Fuoco sacro]]: religione piena entrando nell'abitazione",
                '{{oil.burnTime}}',
                '{{home.oilFetchBelow}}',
              ],
            ],
            num: [4],
            foot: "Un'abitazione contiene fino a {{home.wareUnits}} unità di vasellame e di olio. Di mobilio tiene un pezzo di scorta per ogni famiglia in più che può ospitare. L'olio brucia senza sosta, anche quando nessuno torna a casa.",
          },
        },
        {
          list: [
            'Ogni pezzo di mobilio dà posto a una famiglia in più. Quante ce ne stanno lo indica la colonna Con il Mobilio della tabella dei livelli. Le famiglie in più sono quelle arrivate per ultime.',
            "Ogni famiglia in più consuma il proprio pezzo: concependo un figlio, dormendo nell'abitazione e mangiando dalla sua dispensa. Le altre famiglie non ne consumano. Finito un pezzo, la famiglia prende il successivo dalla scorta dell'abitazione.",
          ],
        },
        {
          p: "Nel pannello dell'abitazione puoi disattivare per tutto l'insediamento l'uso di vasellame e mobilio e le consegne di olio. L'olio già immagazzinato continua a bruciare.",
        },
        {
          h: "Chi perde l'abitazione",
        },
        {
          table: {
            head: ['Chi', 'Cosa succede'],
            rows: [
              ['Vedovo', 'La perde quando il figlio è cresciuto o è morto.'],
              ['Vedova', "Resta nell'abitazione."],
              ['Figlio cresciuto', 'La perde quando diventa adulto.'],
              [
                'Famiglia oltre il numero di base',
                "Trasloca quando il suo mobilio è consumato e l'abitazione non ha scorta, o quando il giocatore vieta il mobilio, e il gioco mostra «Trasloco». Con «Fonda famiglie» attivo, l'[[article:assistant|Assistente]] la trasferisce in un posto libero.",
              ],
              [
                'Mercante, esploratore, soldato',
                "La famiglia tiene l'abitazione, ma lui non ci mangia né ci dorme.",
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
      name: 'Assistente',
      lead: "Con i contatori ordini quanti altri figli devono nascere e quante reclute addestrare. Un contatore scende man mano che l'ordine viene eseguito. Gli interruttori distribuiscono l'equipaggiamento dai magazzini.",
      blocks: [
        {
          h: 'Contatori',
        },
        {
          table: {
            head: ['Contatore', 'Dà', 'Chi lo esegue', 'Scende', 'Può valere ∞'],
            rows: [
              ['Figlie', 'una bambina', "donna sposata con un'abitazione", 'alla nascita', 'no'],
              ['Figli', 'un bambino', "donna sposata con un'abitazione", 'alla nascita', 'sì'],
              ['Soldati senza armi', 'una recluta', '[[job:civilian|Civile]]', "dopo l'addestramento", 'sì'],
              [
                'Spadaccini, lancieri, arcieri',
                "un'arma, poi una recluta",
                'soldato disarmato, poi un civile',
                "quando prende un'arma",
                'sì',
              ],
            ],
            foot: "Un contatore va da 0 a {{assistant.counterMax}}. Un ordine dato a una singola persona prevale sull'assistente. Ordine di armi e armature: [[article:equip|Equipaggiare i soldati]].",
          },
        },
        {
          h: 'Interruttori',
        },
        {
          table: {
            head: ['Interruttore', 'Chi lo riceve'],
            rows: [
              ['[[good:shoes|Scarpe]]', 'uomo adulto'],
              [
                'Attrezzi di ferro, Attrezzi di legno',

                'chiunque abbia un mestiere, tranne soldati, sacerdoti ed [[job:scout|esploratori]]',
              ],
              [
                'Attrezzi di ferro: Sostituisci quelli di legno',

                'un lavoratore con un attrezzo di legno, se «Attrezzi di ferro» è acceso',
              ],
              [
                '[[good:javelin|Giavellotto]]',

                'Soldati con spada o lancia, arcieri e balestrieri se la loro arma è attivata',
              ],
              [
                '[[good:throwing_axe|Ascia da lancio]]',

                'Soldati con spada o lancia, arcieri e balestrieri se la loro arma è attivata',
              ],
              ['[[good:food_simple|Cibo]]', 'Soldati'],
              ['[[good:mead|Idromele]]', 'civili, lavoratori, soldati'],
              ['[[good:spice|Spezie]]', 'civili, lavoratori, soldati'],
              ['Pozioni di guarigione', 'civili, lavoratori, soldati'],
              ['[[good:beer|Birra]]', 'civili, lavoratori (mai i soldati)'],
              ['[[good:balm_heal|Balsamo curativo]]', 'civili, lavoratori, soldati'],
              [
                '[[good:parchment|Pergamena]]',

                'civili, lavoratori (non esploratori), soldati; per lavoratori e soldati puoi impostare un limite di esperienza',
              ],
              [
                '[[good:potion_berserker|Infuso del berserker]]',

                'Soldati che combattono corpo a corpo',
              ],
              [
                '[[good:potion_agility|Pozione della sfocatura]]',

                'Soldati che combattono corpo a corpo',
              ],
              ['[[good:greek_fire|Fuoco greco]]', 'Arcieri e balestrieri'],
              ['[[good:poison|Veleno]]', 'Soldati'],
              ['[[good:desert_cloak|Mantello del deserto]]', 'Soldati'],
              [
                'Amuleto: viandante, forza, difesa, precisione, vento',

                'civili, lavoratori, soldati',
              ],
              [
                'Diplomati della scuola assegnati automaticamente alle botteghe',

                'diplomato della [[building:school|Scuola]]',
              ],
              [
                'Corso da maestro a scuola (Bizantini)',

                'lavoratore con poca esperienza: [[article:trades|Professioni e scuola]]',
              ],
              [
                'Gli estrattori spostano la bandierina in automatico',

                '[[job:collector|Estrattore]] con bandierina',
              ],
              ['Fonda famiglie', 'donna senza casa, donna con una casa, famiglia trasferita'],
            ],
          },
        },
        {
          list: [
            "All'inizio della partita è acceso solo «Sostituisci quelli di legno».",
            "Dove la tabella nomina Civili, Lavoratori e Soldati, con i pulsanti dallo stesso nome scegli chi riceve il bene. I civili sono gli uomini senza mestiere. Con tutti e tre spenti, l'interruttore è spento.",
            'Quando spegni un interruttore, i coloni tengono quello che hanno già.',
            'Se un interruttore è spento mentre il suo bene è in magazzino e a qualcuno manca, un avviso te lo ricorda. Quello della bandierina lo ricorda quando un estrattore esaurisce le risorse vicino alla sua bandierina.',
            "Un bene che la tua nazione non produce non è nell'elenco finché non ne hai in magazzino.",
            "«Ricorda» in cima alla finestra conserva queste impostazioni per le prossime partite. Dei contatori resta solo ∞, e un bene che la finestra non mostra resta com'era ricordato.",
          ],
        },
        {
          h: 'Nascite',
        },
        {
          list: [
            'Nascono prima le figlie, poi i figli. Per questo il contatore delle figlie non ha ∞, altrimenti i figli non nascerebbero mai.',
            'Con un contatore a 3, al massimo 3 coppie aspettano un figlio contemporaneamente.',
          ],
        },
        {
          h: 'Famiglie',
        },
        {
          list: [
            'Con «Fonda famiglie» acceso, una [[job:woman|Donna]] adulta senza casa si trasferisce nella casa più vicina con un posto libero che può raggiungere.',
            "Una donna con una casa riceve l'ordine «Sposa» appena c'è un uomo libero. L'assistente non fa sposare una donna senza casa.",
            'Anche una famiglia che ha dovuto traslocare per mancanza di [[good:furniture|Mobilio]] va in un posto libero, pure ammobiliato: [[article:family|Famiglia e casa]].',
          ],
        },
        {
          h: 'Reclutamento in caserma',
        },
        {
          list: [
            "In caserma va solo un civile adulto non sposato, senza lavoro e senza nulla da fare. L'assistente non toglie mai nessuno dal lavoro.",
            "Il contatore di spadaccini, lancieri o arcieri arma prima un soldato disarmato, se c'è un'arma alla sua portata. Poi il soldato si raduna alla caserma più vicina.",
            "Un contatore di questo tipo arruola una nuova recluta solo finché un magazzino alla portata della caserma ha per lei un'arma di quel tipo. Una recluta la cui arma è finita passa a un altro contatore di cui può andare a prendere l'arma.",
          ],
        },
        {
          table: {
            head: ['Cosa blocca il reclutamento', 'Cosa fare'],
            rows: [
              ['Nessuna [[building:barracks|Caserma]] finita', 'Finisci la caserma.'],
              ['Nessun civile libero', 'Manda qualcuno in caserma a mano.'],
              [
                "Un soldato disarmato aspetta un'arma di questo tipo",
                "Consegna l'arma. Fino ad allora occupa il posto della nuova recluta.",
              ],
              [
                'Nessuna arma di questo tipo in un magazzino alla portata della caserma',
                "Produci l'arma o portala più vicino.",
              ],
            ],
            foot: 'Una recluta in cammino verso la caserma conta già per il contatore.',
          },
        },
        {
          h: 'Distribuzione',
        },
        {
          list: [
            "L'assistente non equipaggia donne, bambini o [[article:heroes|eroi]]. Alla guarnigione di una torre dà solo l'[[good:mead|Idromele]], le [[good:spice|Spezie]] e il [[good:greek_fire|Fuoco greco]].",
            "L'assistente non distribuisce scorte al di sotto della [[article:hauling|scorta minima]].",
            "Con Cibo acceso un soldato ne porta un pezzo, e due se sotto è acceso «Un secondo pezzo». Prende il [[good:food_simple|cibo]] prima dell'idromele e delle spezie, e più tardi sostituisce quello che ha mangiato.",
            'Chi porta un Amuleto del viandante non riceve cibo, idromele né spezie, e chi porta una pozione nutriente non riceve cibo. Chi ha già una [[good:potion_heal_small|Pozione di guarigione piccola]] non va a prenderne una [[good:potion_heal_big|grande]].',
            "L'assistente riempie solo gli spazi vuoti e non sostituisce nulla con qualcosa di meglio. Fanno eccezione gli [[article:tools|attrezzi]]: con «Sostituisci quelli di legno» manda un lavoratore con un attrezzo di legno a prenderne uno di ferro. Inoltre distribuisce quelli di ferro prima di quelli di legno.",
            "Solo i soldati ricevono [[good:potion_berserker|l'Infuso del berserker]], la [[good:potion_agility|Pozione della sfocatura]], il [[good:greek_fire|Fuoco greco]], il [[good:poison|Veleno]], i [[good:javelin|Giavellotti]], le [[good:throwing_axe|Asce da lancio]] e il [[good:desert_cloak|Mantello del deserto]]. Sotto l'interruttore imposti l'ordine delle loro armi: quando le scorte sono poche vanno prima quelli con un'arma che viene prima, e chi porta un'arma barrata non riceve nulla.",
            "Un'arma che la tua nazione non produce, come una [[good:crossbow|Balestra]] presa in bottino, compare nelle file delle armi solo quando ne hai una, e sta per ultima.",
          ],
        },
        {
          h: 'Diplomati',
        },
        {
          list: [
            'Un diplomato va a un posto libero della sua professione. Sceglie prima una bottega finita e solo dopo una ancora in costruzione. Tra queste preferisce quella dove nessuno della sua professione lavora ancora, poi quella che produce ciò che ha studiato, infine la più vicina.',
            "Senza posti liberi aspetta alla scuola. L'assistente non assegna [[job:collector|estrattori]], [[job:hunter|cacciatori]], [[job:fisher|pescatori]] o soldati.",
          ],
        },
        {
          p: 'Come gli estrattori spostano da soli la bandierina: [[article:work-flag|Bandierina di lavoro]].',
        },
        {
          p: "La finestra «Cittadini» mostra quanti coloni non hanno abitazione, lavoro, attrezzi, scarpe, pergamena, partner, figli o armi. Scegli una cosa nell'elenco «Scegli un oggetto» per vedere a chi servirebbe e manca («Senza») o chi la porta con sé («Con»).",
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
      name: 'Pozioni e amuleti',
      lead: "Le pozioni il colono le beve sul posto senza interrompere ciò che sta facendo. Per l'idromele si ferma lungo la strada, come per mangiare. L'idromele non ripristina nulla: rallenta il calo di energia e resistenza, quindi il colono deve comunque mangiare e dormire. Gli amuleti non si consumano mai.",
      blocks: [
        {
          h: 'Pozioni',
        },
        {
          table: {
            head: ['Pozione', 'Sorsi', 'Per sorso', 'Beve quando'],
            rows: [
              [
                '[[good:mead|Idromele]]',
                '{{draught.meadUses}}',
                'energia e resistenza calano il {{draught.meadReliefPct}}% più lentamente per {{draught.meadReliefTime}}',
                'energia o resistenza scendono al {{draught.meadDrinkPct}}% e nessun sorso precedente fa ancora effetto',
              ],
              [
                '[[good:beer|Birra]]',
                '{{draught.beerUses}}',
                'la socialità non scende per {{draught.beerHold}}',
                'la socialità scende al {{need.companyDrinkPct}}%',
              ],
              [
                '[[good:potion_food_small|Pozione nutriente piccola]] / [[good:potion_food_big|grande]]',
                '{{draught.foodPotionUses}} / {{draught.foodPotionBigUses}}',
                '+{{draught.foodPotionPct}}% di energia',
                "l'energia scende al {{need.drivePct}}%",
              ],
              [
                '[[good:potion_stamina_small|Pozione di resistenza piccola]] / [[good:potion_stamina_big|grande]]',
                '{{draught.staminaPotionUses}} / {{draught.staminaPotionBigUses}}',
                '+{{draught.staminaPotionPct}}% di resistenza',
                'la resistenza scende al {{need.drivePct}}%',
              ],
            ],
            num: [1],
            foot: 'Nessuno prepara più pozioni nutrienti o di resistenza: si trovano sulle mappe o si ottengono con il commercio o come tributo. Pozioni di guarigione: [[article:health|Salute e guarigione]].',
          },
        },
        {
          p: "La [[good:beer|Birra]] la producono solo i Franchi, nella [[building:work_brewery|Distilleria]] o nella [[building:work_brewery_01|Distilleria 2]], con [[good:wheat|Grano]] e [[good:water|Acqua]]. Si porta come l'idromele. Un sorso non alza la socialità, ne ferma solo il calo per un po'. I soldati non bevono birra, perché la loro socialità non scende.",
        },
        {
          p: "Saraceni ed Egizi hanno le [[good:spice|Spezie]] al posto dell'idromele. Il loro [[job:dryer|Essiccatore]] le prepara nell'[[building:work_drying_house|Essiccatoio]] con [[good:honey|Miele]] ed [[good:herb|Erbe]]. Un'unità ha {{spice.uses}} pizzichi, uno per pasto: [[article:food|Cibo]]. Ogni nazione può portare le spezie che ottiene.",
        },
        {
          h: 'Il cibo del soldato',
        },
        {
          list: [
            "Un soldato può portare cibo nella bisaccia. Lo preleva da un magazzino come l'idromele: dai l'ordine nel suo pannello o accendi Cibo nella finestra [[article:assistant|Assistente]]. Quando la sua energia scende al {{need.drivePct}}% si ferma e ne mangia un pezzo sul posto: +{{draught.foodPct}}% di energia, quanto un [[article:food|pasto fuori casa]].",
            'Cibo, idromele e [[good:spice|Spezie]] nella bisaccia di un soldato sono le sue [[good:provisions|Provviste]]: insieme occupano uno spazio, e anche una sola di queste cose appare già come Provviste. Contengono {{draught.provisionsMeals}} pezzi di cibo, un idromele e una dose di spezie. Un soldato porta al massimo una dose di provviste; ciò che non ci sta occupa gli spazi normali.',
            'Ogni cosa nelle provviste agisce e si consuma per conto suo, come se fosse portata sciolta. Il soldato sostituisce ciò che è finito anche con la bisaccia piena. Le provviste spariscono solo quando non contengono più nulla. Passaci sopra il cursore nel suo pannello per vedere che cosa resta. Tenendo premuto Alt la scheda non sparisce e puoi passare il cursore su ogni cosa.',
            'Un soldato affamato risparmia il cibo nella bisaccia quando una [[good:candy|Torta]] si trova a non più di {{draught.cakeWalk}} esagoni: va a mangiarla e tiene il cibo per la marcia. La guarnigione di una torre e un soldato con un nemico vicino mangiano dalla bisaccia.',
            "Solo i soldati portano cibo e provviste. Quando un soldato posa provviste fatte di più cose o muore, ogni cosa che contenevano resta a terra per conto suo. Una cosa sola, se la posa, torna in magazzino. Quando cambia professione, lascia il cibo a terra e tiene l'idromele e le spezie per cui ha posto. Ciò che era iniziato resta iniziato, ciò che è quasi vuoto va perso.",
          ],
        },
        {
          h: 'Amuleti',
        },
        {
          table: {
            head: ['Amuleto', 'Effetto', 'Quando'],
            rows: [
              [
                '[[good:amulet_food|Amuleto del nutrimento]]',
                '+{{amulet.needPct}}% di energia',
                "ogni volta che l'energia scende al {{need.drivePct}}%",
              ],
              [
                '[[good:amulet_stamina|Amuleto della resistenza]]',
                '+{{amulet.needPct}}% di resistenza',
                'ogni volta che la resistenza scende al {{need.drivePct}}%',
              ],
              [
                '[[good:amulet_wanderer|Amuleto del viandante]]',
                'energia e resistenza non calano, neanche al lavoro, camminando e a piedi nudi',
                'sempre',
              ],
              [
                '[[good:amulet_strength|Amuleto della forza]]',
                'danni inflitti ×{{amulet.strengthFactor}}',
                'ogni colpo',
              ],
              [
                '[[good:amulet_crithit|Amuleto della precisione]]',
                '{{amulet.critChancePct}}% di probabilità di danni ×{{amulet.critFactor}}',
                'ogni colpo',
              ],
              [
                '[[good:amulet_fire|Amuleto del fuoco]]',
                'danni aggiuntivi, e chi è colpito può prendere fuoco',
                'ogni colpo',
              ],
              [
                '[[good:amulet_frost|Amuleto del gelo]]',
                'rallenta chi è colpito, e altri colpi lo congelano',
                'ogni colpo',
              ],
              [
                '[[good:amulet_thunder|Amuleto del tuono]]',
                'danni aggiuntivi e una probabilità di un fulmine che blocca chi è colpito per {{thunder.holdSeconds}} s',
                'ogni colpo',
              ],
              [
                '[[good:amulet_defense|Amuleto della difesa]]',
                'danni subiti ×{{amulet.defenseFactor}}',
                'ogni colpo subito',
              ],
              [
                '[[good:amulet_speed|Amuleto del vento]]',
                'passo più breve di {{step.amuletSaved}} s, penalità del passo solo al {{step.amuletPenaltyPct}}%',
                'ogni passo',
              ],
            ],
            foot: "La zecca non conia gli Amuleti del fuoco, del gelo e del tuono, e non conia più l'Amuleto del nutrimento né l'Amuleto della resistenza: si trovano sulle mappe o si ottengono con il commercio o come tributo.",
          },
        },
        {
          h: 'Più amuleti insieme',
        },
        {
          list: [
            'Una seconda copia dello stesso amuleto non fa nulla.',
            'Amuleti diversi agiscono insieme: forza e precisione danno ×{{amulet.comboFactor}} con un colpo fortunato.',
            'Un colpo critico può stordire il colpito per {{amulet.stunSeconds}} s e allora interrompe ciò che stava facendo, anche un attacco. La probabilità è {{amulet.stunBasePct}}% più la percentuale di salute tolta dal colpo. I veicoli non ne risentono.',
            'Con un amuleto del nutrimento un colono non va mai a mangiare, e con un amuleto della resistenza non va mai a dormire.',
            "Con l'Amuleto del viandante un colono non beve idromele.",
          ],
        },
        {
          h: 'Mantello del deserto',
        },
        {
          list: [
            'Il [[good:desert_cloak|Mantello del deserto]] occupa un posto nella borsa come un amuleto. Chi lo indossa e resta fermo per {{cloak.seconds}} s, senza camminare, lavorare o combattere, è nascosto: i nemici non lo vedono e non lo attaccano, e nemmeno gli animali selvatici.',
            'Lo vede chi si trova sull’esagono accanto, e con lui tutta la sua parte. Quando si allontana, il mantello nasconde di nuovo.',
            'Un giocatore attento può scovarlo lo stesso: dove si trova l’aria tremola appena. I soldati non se ne accorgono e la minimappa non lo mostra.',
            'Un passo, il lavoro, un colpo dato e ogni colpo ricevuto lo tradiscono subito, e i {{cloak.seconds}} s ripartono da capo. Mangiare e dormire non contano.',
            'I suoi e gli alleati lo vedono sempre, solo più sbiadito.',
            'Il primo colpo, tiro o lancio dal nascondiglio infligge danni ×{{cloak.ambushFactor}}. L’arco va teso quando è ancora nascosto. Con spada, lancia, [[good:javelin|Giavellotto]] o [[good:throwing_axe|Ascia da lancio]] può colpire fino a {{cloak.ambushSeconds}} s dopo esserne uscito. In quel tempo chi ha un’arma da mischia cammina anche più veloce del {{cloak.rushPct}}%. Il prossimo colpo del genere arriva solo dopo essersi nascosto di nuovo. Il critico dell’[[good:amulet_crithit|Amuleto della precisione]] non lo aumenta oltre. Il mantello da solo non stordisce nessuno, l’amuleto e l’ascia possono ancora farlo.',
            'Chi è nascosto in difesa o in attacco non corre incontro al nemico da lontano. Con la spada o la lancia aspetta che qualcuno arrivi a {{cloak.springs}} esagoni, con l’arco che sia a tiro. Un colpo a uno dei suoi lì vicino lo fa uscire subito.',
            'Lo cuce solo il [[job:sewer|Sarto]] saraceno con {{cloak.wool}} [[good:wool|Lana]] nella [[building:work_tailor_02|Bottega del sarto 3]]. Chiede tanta esperienza quanto costruire quella bottega: {{cloak.works}} lavori nel mestiere.',
            'Si compra anche al [[article:bazaar|Bazar]]. Ogni nazione può indossare un mantello che ha ottenuto.',
            "L'[[article:assistant|Assistente]] manda a prenderlo solo i soldati, prima gli arcieri. L'ordine delle armi si imposta sotto l'interruttore.",
          ],
        },
        {
          h: 'Veleno',
        },
        {
          p: "Il [[good:poison|Veleno]] occupa uno spazio nella borsa come le pozioni e gli amuleti e basta per {{poison.uses}} colpi avvelenati. Lo prepara solo il [[job:druid|Druido]] egizio, nella [[building:work_druid_01|Capanna dell'alchimista 2]] o [[building:work_druid_02|3]], con [[good:water|Acqua]], [[good:mushroom|Funghi]], [[good:herb|Erbe]] e [[good:crockery|Vasellame]]. Ogni nazione può portare il Veleno che si è procurata.",
        },
        {
          list: [
            'Un colpo o una freccia che ferisce una persona o un animale lo avvelena: in {{poison.seconds}} s perde di nuovo il {{poison.pct}}% del danno di quel colpo. Di questo può morire.',
            'Ogni colpo successivo aggiunge il suo veleno, e tutto agisce di nuovo per {{poison.seconds}} s.',
            'Finché il veleno agisce, la [[good:potion_heal_big|Pozione di guarigione]] e il [[good:balm_heal|Balsamo curativo]] curano la vittima il {{poison.healingLostPct}}% in meno.',
            "Il veleno aggiunge meno danni dell'[[good:amulet_strength|Amuleto della forza]] e arriva in ritardo. Se il nemico muore subito, il resto va perso.",
            'Una freccia consuma il veleno già quando viene scoccata, quindi un colpo mancato lo spreca.',
            'Il veleno non fa nulla a edifici, palizzate e veicoli.',
          ],
        },
        {
          h: 'Infuso del berserker',
        },
        {
          p: "L'[[good:potion_berserker|Infuso del berserker]] occupa uno spazio nella borsa come le pozioni e gli amuleti. Sorsi: {{brew.uses}}. Lo preparano solo i Vichinghi, nella [[building:work_druid_01|Capanna dell'alchimista 2]].",
        },
        {
          list: [
            'Lo beve solo chi combatte corpo a corpo. Un arciere non lo beve mai. Un eroe può portarlo.',
            'Beve un sorso da solo, sul posto, nel momento in cui un suo colpo infligge danni o un colpo lo raggiunge.',
            'Un sorso scatena una furia di {{brew.rageSeconds}} s: colpi più veloci del {{brew.attackPct}}%, marcia più veloce del {{brew.walkPct}}%, {{brew.takenPct}}% di danni in meno da ogni colpo.',
            'Finita la furia resta indebolito per {{brew.spentSeconds}} s: colpi più lenti del {{brew.spentAttackPct}}% e marcia più lenta del {{brew.spentWalkPct}}% rispetto al normale. Chi è indebolito non beve. Se impugna un arco o una balestra, la furia finisce subito.',
            'Se un colpo, inferto o subito, arriva negli ultimi {{brew.renewSeconds}} s della furia e resta un sorso, lo beve: la furia dura {{brew.rageSeconds}} s interi in più, senza indebolimento in mezzo.',
            'Chi è in preda alla furia brilla di rosso, chi è indebolito appare spento.',
          ],
        },
        {
          h: 'Pozione della sfocatura',
        },
        {
          p: "La [[good:potion_agility|Pozione della sfocatura]] occupa un posto nella borsa come pozioni e amuleti. Sorsi: {{agility.uses}}. La preparano i druidi di ogni popolo nella [[building:work_druid_01|Capanna dell'alchimista 2]], quelli egizi anche nella [[building:work_druid_02|3]], con gli stessi ingredienti di una pozione di guarigione.",
        },
        {
          list: [
            'Chi la porta ne beve un sorso da solo, sul posto, quando una freccia sta per ferirlo. Può già schivare quella freccia, anche se lo ucciderebbe. Arcieri e balestrieri non la bevono mai. Un eroe può portarla.',
            'Per {{agility.seconds}} s dopo il sorso ogni freccia che lo colpirebbe, da qualsiasi lato, ha il {{agility.dodgePct}}% di probabilità di piantarsi nel terreno ai suoi piedi invece di ferirlo. Lo scudo della spada corta agisce a parte e viene provato per primo.',
            'Per i primi {{agility.hasteSeconds}} s dopo il sorso cammina fino al {{agility.walkPct}}% più velocemente.',
            'Schiva solo frecce e dardi. I colpi nel corpo a corpo, i giavellotti e le asce lanciati e le pietre delle catapulte arrivano come sempre.',
            "Quando l'effetto finisce, la prossima freccia che sta per ferirlo gli fa bere il sorso successivo.",
          ],
        },
        {
          h: 'Fuoco greco',
        },
        {
          p: "Il [[good:greek_fire|Fuoco greco]] occupa uno spazio nella borsa come le pozioni e gli amuleti e basta per {{greekFire.uses}} tiri. Lo producono solo i Bizantini, nella [[building:work_druid_01|Capanna dell'alchimista 2]], con [[good:mushroom|Funghi]], [[good:crockery|Vasellame]] e [[good:wood|Legno]]. Ogni nazione può portare quello che si è procurata.",
        },
        {
          list: [
            'Un arciere o un balestriere che lo porta scocca frecce infuocate. Infliggono il {{greekFire.bodyPct}}% di danni in più alle persone e il {{greekFire.structurePct}}% in più a edifici, palizzate e veicoli.',
            'Possono anche incendiare ciò che colpiscono.',
            'Se il bersaglio muore prima che la freccia parta, il tiro non conta.',
            'I Bizantini costruiscono la [[building:catapult_byzantine|Catapulta bizantina]] al posto di quella comune. Costa {{catapultByzantine.greekFire}} Fuoco greco in più, tira pietre infuocate e si muove più veloce.',
          ],
        },
        {
          h: 'Incendiare',
        },
        {
          table: {
            head: [
              'Probabilità di incendiare',
              '[[good:amulet_fire|Amuleto del fuoco]]',
              '[[good:greek_fire|Fuoco greco]]',
              '[[building:catapult_byzantine|Catapulta bizantina]]',
            ],
            rows: [
              [
                'Senza armatura, tunica, cuoio, animali',
                '{{fire.amuletBare}}%',
                '{{fire.jarBare}}%',
                '{{fire.stoneBare}}%',
              ],
              ['Maglia e piastre', '{{fire.amuletMetal}}%', '{{fire.jarMetal}}%', '{{fire.stoneMetal}}%'],
              [
                'Edificio e veicolo',
                '{{fire.amuletStructure}}%',
                '{{fire.jarStructure}}%',
                '{{fire.stoneStructure}}%',
              ],
            ],
          },
        },
        {
          table: {
            head: ['Salute che toglie', 'Fuoco piccolo', 'Fuoco grande'],
            rows: [
              [
                'Persona e animale',
                '{{fire.small}} in {{fire.smallSeconds}} s',
                '{{fire.big}} in {{fire.bigSeconds}} s',
              ],
              [
                'Veicolo',
                '{{fire.vehicleSmall}} in {{fire.vehicleSmallSeconds}} s',
                '{{fire.vehicleBig}} in {{fire.vehicleBigSeconds}} s',
              ],
              [
                'Edificio',
                '{{fire.houseSmall}} in {{fire.houseSmallSeconds}} s',
                '{{fire.houseBig}} in {{fire.houseBigSeconds}} s',
              ],
            ],
          },
        },
        {
          list: [
            'Un colpo forte incendia più spesso. Se toglie il {{fire.doublesPct}}% della salute, la probabilità raddoppia.',
            'Il fuoco grande avvolge persone e animali tanto più spesso quanta più salute ha tolto il colpo, edifici e veicoli quanto più sono danneggiati.',
            'Arde un solo fuoco alla volta. Palizzate e cancelli non bruciano.',
          ],
        },
        {
          h: 'Chi porta cosa',
        },
        {
          table: {
            head: ['Chi', 'Cosa porta'],
            rows: [
              ['Uomo adulto', '{{amulet.slots}} spazi per pozioni e amuleti, in qualsiasi professione.'],
              ['Soldato', 'In quegli spazi anche cibo e [[good:provisions|Provviste]].'],
              ['Donna, bambino', 'Niente.'],
            ],
            foot: 'Cosa porta un eroe: [[article:heroes|Eroi]].',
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

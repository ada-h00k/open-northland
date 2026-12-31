import type { ArticleGroup } from '../article.js';

export const EXPERIENCE: ArticleGroup = {
  group: 'Esperienza',
  items: [
    {
      id: 'exp-work',
      name: 'Esperienza di lavoro',
      lead: "L'esperienza cresce per l'intera professione: le spade di un fabbro contano anche per le sue cotte di maglia. Fa eccezione la raccolta, dove ogni materiale conta a parte: il 100% sul legno non serve a niente per la pietra grezza.",
      blocks: [
        {
          h: "Cosa ti dà l'esperienza",
        },
        {
          figure: {
            id: 'exp-curve',
            caption: 'I primi pezzi insegnano di più, poi sempre meno, fino al 100%',
          },
        },
        {
          data: 'experience',
        },
        {
          p: 'La tabella conta lavori normali, per esempio campi mietuti. Il primo lavoro insegna {{exp.firstWorkTimes}} volte più dell’ultimo. Quanti lavori valgono le altre attività lo mostra la tabella più sotto. Ogni percento conta: quello che avanza da un pezzo passa al successivo.',
        },
        {
          h: "Che cosa dà l'esperienza piena",
        },
        {
          table: {
            head: ['Mestiere', 'Al 100%'],
            rows: [
              [
                '[[job:collector|Estrattore]], [[job:builder|costruttore]]',
                'Lavora al doppio della velocità',
              ],
              ['[[good:mushroom|Funghi]]', 'Un secondo fungo a ogni raccolta'],
              [
                '[[job:fisher|Pescatore]]',
                'Pesca al doppio della velocità e una volta ogni {{exp.secondFishIn}} pescate tira su un secondo pesce',
              ],
              [
                '[[job:farmer|Contadino]], [[job:herb_mush_guy|erborista]]',
                'Un raccolto doppio da ogni campo',
              ],
              ['Botteghe, macellazione', '+{{exp.masteryBonusUnits}} pezzi da ogni ciclo'],
              ['[[job:hunter|Cacciatore]]', 'Il {{wild.skillCadaver}}% in più da ogni preda'],
              ['[[job:carrier|Trasportatore]]', '{{haul.pair}} pezzi alla volta a ogni viaggio'],
              [
                '[[job:trader|Mercante]]',
                '{{haul.pair}} pezzi alla volta tra il carretto e un tuo edificio, e al Bazar {{haul.pair}} affari in ogni conversazione',
              ],
              ['[[job:scout|Esploratore]]', 'Vede a {{vision.scoutFull}} esagoni invece di {{vision.scout}}'],
              [
                '[[job:priest|Sacerdote]]',
                'Benedice {{blessing.radiusFull}} esagoni intorno invece di {{blessing.radius}} e dà {{blessing.healthFull}} di salute al secondo invece di {{blessing.health}}',
              ],
            ],
            foot: "Metà dell'esperienza dà metà di questo, per esempio un raccolto doppio da un campo su due. Esperienza e attrezzi insieme: [[article:tools|Attrezzi]]. Costruzione: [[article:construction|Costruzione, miglioramenti e riparazioni]].",
          },
        },
        {
          p: "Il secondo [[good:mushroom|fungo]] cade a terra, e il secondo pesce resta sulla riva. L'[[job:collector|estrattore]] e il pescatore portano via il primo pezzo e tornano a prendere il secondo, se nessun altro lo ha già raccolto. Il banco perde un solo pesce.",
        },
        {
          p: 'Quando selezioni uno dei tuoi coloni, vedi la stella della sua professione. Compare quando la sua abilità migliore nella professione arriva al {{star.step}}% e cresce ogni {{star.step}}% fino al {{star.full}}%.',
        },
        {
          p: 'I [[tribe:2|Franchi]] imparano in bottega il {{nation.frank.workshopLessonPct}}% più in fretta. Lo stesso lavoro che porta gli altri al 100% porta loro al {{nation.frank.workshopMaxPct}}% e a un bonus di +{{nation.frank.workshopMaxBonusUnits}} unità per ciclo. L’esperienza per nuove professioni la guadagnano come tutti.',
          when: 'nation.frank.workshopMaxPct',
        },
        {
          h: 'Quanto lavoro serve',
        },
        {
          table: {
            head: ['Lavoro', 'Conta per', 'Fino a metà ({{exp.quotedPct}}%)', 'Fino al 100%'],
            rows: [
              ['Legno', 'minuto di lavoro', '{{exp.wood.minutesQuoted}}', '{{exp.wood.minutesFull}}'],
              [
                'Argilla, pietra grezza, ferro, oro',
                'minuto di lavoro',
                '{{exp.craft.minutesQuoted}}',
                '{{exp.craft.minutesFull}}',
              ],
              ['Pesca', 'minuto di lavoro', '{{exp.fish.minutesQuoted}}', '{{exp.fish.minutesFull}}'],
              [
                'Bottega',
                'prodotto da un ingrediente',
                '{{exp.workshop.repeatsQuoted}}',
                '{{exp.workshop.repeatsFull}}',
              ],
              [
                'Esplorazione, percorso del mercante',
                'minuto di cammino',
                '{{exp.walk.minutesQuoted}}',
                '{{exp.walk.minutesFull}}',
              ],
              [
                'Erbe, grano, caccia',
                'campo mietuto, pezzo da una carcassa',
                '{{exp.field.repeatsQuoted}}',
                '{{exp.field.repeatsFull}}',
              ],
              ['Funghi', 'fungo', '{{exp.pick.repeatsQuoted}}', '{{exp.pick.repeatsFull}}'],
              [
                'Costruzione, riparazioni',
                'colpo di martello',
                '{{exp.build.repeatsQuoted}}',
                '{{exp.build.repeatsFull}}',
              ],
              ['Trasporto', 'consegna', '{{exp.haul.repeatsQuoted}}', '{{exp.haul.repeatsFull}}'],
            ],
            num: [2, 3],
            foot: 'Un minuto di lavoro sono i colpi o i lanci, più {{exp.carrySeconds}} s per ogni pezzo portato a casa. Nel pannello del colono, nella scheda Esperienza, ogni abilità ha la sua riga: la percentuale, e nel suggerimento che cosa dà.',
          },
        },
        {
          p: 'In bottega ogni prodotto insegna quanto un lavoro normale, e ogni ingrediente oltre il primo aggiunge il {{exp.furtherInputPct}}% di un lavoro. [[good:water|Acqua]] e [[good:honey|miele]] aggiungono il {{exp.selfFilledPct}}% ciascuno. Una [[good:sword_long|Spada lunga]] da tre ingredienti insegna quindi il doppio della [[good:flour|farina]] da uno. Il [[job:baker|Fornaio]] impara più lentamente: per lui un prodotto conta per il {{exp.bakerPct}}%, per il [[job:brewer|Birraio]] per il {{exp.brewerPct}}%. Anche l’[[job:breeder|Allevatore]] impara più lentamente, al {{exp.breederPct}}%: un animale macellato conta come un prodotto da un ingrediente, uno allevato secondo quello che è servito. Un veicolo insegna a ogni colpo di martello.',
        },
        {
          p: "Nella raccolta di legno, argilla, pietra grezza e minerali e nella pesca insegna la durata del lavoro. L'abilità e un attrezzo migliore accorciano il lavoro su un pezzo, che quindi insegna meno, ma un minuto di lavoro insegna lo stesso. Al [[job:builder|costruttore]] insegna ogni colpo, e un pezzo di strada o di palizzata quanto un lavoro di pari durata su un edificio.",
        },
        {
          p: "Una nuova professione si sblocca con l'esperienza in un'altra professione o, nella raccolta, in un singolo materiale: Agricoltura sblocca il [[job:miller|mugnaio]], Estrazione - Legno il [[job:joiner|carpentiere]]. Per un requisito ogni pezzo conta allo stesso modo, per quanto duri il suo lavoro. I requisiti sono in [[article:trades|Professioni e scuola]]. L'esperienza resta anche dopo un cambio di professione.",
        },
        {
          h: 'Pergamena',
        },
        {
          list: [
            "Con una [[good:parchment|Pergamena]] nella borsa ogni lavoro del mestiere di chi la porta e ogni combattimento contano ×{{parchment.factor}}. L'addestramento a monete e la [[building:school|Scuola]] restano come sono. Sui veicoli aumenta solo l'efficienza, i requisiti contano come al solito.",
            'Si consuma con quello che ha insegnato, non con il tempo: aggiunge quanto danno {{parchment.works}} lavori normali e di solito dura da mezz’ora a più di un’ora di lavoro. In combattimento aggiunge circa {{parchment.fight}} punti. A chi dal lavoro non può più avere esperienza la Pergamena serve da attrezzo, più debole di quello di legno e in aggiunta a quello che porta: +{{parchment.pieces}} pezzi da ogni ciclo in bottega, un pezzo di [[good:wheat|grano]] in più dal {{parchment.fieldPct}}% dei campi, e colpi, lanci e costruzione più veloci del {{parchment.pacePct}}% del ritmo a mani nude. Si consuma allora come quando insegna. Dove un attrezzo non dà nulla, come con i funghi o nel trasporto, non dà nulla neanche la Pergamena e non si consuma. Una seconda Pergamena nella stessa borsa aspetta che la prima si consumi.',
            "Il [[job:sewer|Sarto]] la fa con {{parchment.leather}} [[good:leather|Cuoio]] già nella [[building:work_tailor_00|Bottega del sarto 1]], senza esperienza, proprio come le [[good:shoes|Scarpe]]. Ogni nazione la fa. Il comando Pergamena dell'Assistente la dà a civili, soldati e lavoratori, tranne gli [[job:scout|Esploratori]]. Il limite di esperienza sotto il comando è all'inizio {{assistant.experienceLimit}}%, quindi la riceve chiunque ne ricavi ancora qualcosa. Un limite più basso salta i lavoratori e i soldati che l'hanno raggiunto.",
          ],
        },
        {
          h: 'Come imparano gli altri mestieri',
        },
        {
          list: [
            'Ai [[job:carrier|trasportatori]] insegna ogni consegna, e {{exp.carrierTrader}} consegne sbloccano il [[job:trader|mercante]].',
            'Agli esploratori insegnano il cammino e i cartelli indicatori che piantano, al massimo uno per minuto di cammino. Al mercante insegna la strada del suo percorso, qualunque cosa vi commerci, e al Bazar ogni affare.',
            "Al [[job:priest|sacerdote]] insegnano la benedizione, l'Olio che porta al suo Tempio e le offerte. Uno esperto ricava più grazia da un'offerta, e nella [[building:work_pyramid|Piramide di Seth]] più [[good:wrath_of_set|Ira di Seth]] dallo stesso Olio.",
            'Le [[job:woman|donne]] e i bambini non guadagnano esperienza.',
            "Piantare, annaffiare, la [[building:school|scuola]] e l'addestramento in [[building:barracks|caserma]] non danno esperienza. L'esercitazione a monete dà esperienza di combattimento: [[article:exp-combat|Esperienza di combattimento]]. Il Corso da maestro alla Scuola dei Bizantini fa imparare prima un mestiere: [[article:trades|Professioni e scuola]].",
          ],
        },
      ],
      see: ['article:tools', 'article:trades', 'article:exp-combat', 'article:construction'],
    },
    {
      id: 'exp-combat',
      name: 'Esperienza di combattimento',
      lead: "Ogni persona ha un'unica esperienza di combattimento, da 0 a {{combat.fightCapPoints}} punti, comune a ogni arma.",
      blocks: [
        {
          h: "Cosa dà l'esperienza",
        },
        {
          p: 'A {{combat.fightCapPoints}} punti un colpo in mischia infligge il {{combat.fightDealtPct}}% di danni in più, e ogni colpo o freccia che raggiunge il combattente ne infligge il {{combat.fightTakenPct}}% in meno. Entrambi crescono in modo uniforme con ogni punto.',
        },
        {
          table: {
            head: ['Punti', 'Inflitti in mischia', 'Un colpo da {{combat.sampleBlow}} diventa', 'Subiti'],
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
            foot: 'Oltre {{combat.fightCapPoints}} punti non cresce più nulla.',
          },
        },
        {
          p: "Il bonus ai danni inflitti vale per i colpi in mischia contro persone, animali ed edifici. Non vale contro [[article:walls|palizzate]] e [[article:vehicles|veicoli]], né per frecce e [[article:catapult|catapulta]]. A un arciere l'esperienza dà precisione e meno danni subiti, non frecce più forti.",
        },
        {
          h: 'Con gli amuleti',
        },
        {
          p: "L'[[good:amulet_strength|Amuleto della forza]] somma il suo bonus a quello dell'esperienza: con esperienza piena un colpo in mischia arriva a ×{{combat.fightStrengthFactor}}. L'[[good:amulet_defense|Amuleto della difesa]] si moltiplica con l'esperienza: con esperienza piena il combattente subisce ×{{combat.fightDefenseFactor}} danni. Amuleti: [[article:draughts|Pozioni e amuleti]].",
        },
        {
          p: 'Senza esperienza un arciere va a segno con il {{aim.basePct}}% dei tiri, e da {{aim.noSpreadPoints}} punti ogni tiro arriva sul bersaglio. La [[article:catapult|Catapulta]] conta i propri colpi a parte. Dettagli: [[article:aim|Colpire e tirare]].',
        },
        {
          h: 'Come guadagnarla',
        },
        {
          list: [
            'Combattimento: un colpo in mischia che infligge danni dà {{combat.fightMeleePerSecond}} punti per ogni secondo del fendente, un tiro {{combat.fightShotPerSecond}} punti per ogni secondo della tensione dell’arco. Un’arma lenta guadagna veloce quanto una rapida e un arco dà meno al secondo. La spada corta dei Vichinghi e le lance degli Egizi colpiscono più in fretta, ma ogni loro colpo vale un fendente intero, quindi guadagnano più in fretta.',
            'Colpi e tiri su edifici, [[article:walls|palizzate]] e [[article:vehicles|veicoli]] danno il {{combat.fightStructurePct}}% di questo.',
            'Gli animali insegnano solo fino a {{exp.animalFightPoints}} punti: i colpi e i tiri contro di loro e le ferite che infliggono. Oltre conta solo la lotta con le persone.',
            'Colpi subiti: chi viene ferito da chiunque, uomo, animale, torre o catapulta, riceve {{combat.fightTakenPerSecond}} punti per ogni secondo del colpo dell’attaccante.',
            'Esercitazione: un soldato, armato o no, paga una [[good:coin|Moneta]] per {{coinDrill.termSeconds}} s nella tua [[building:barracks|caserma]] e alla fine riceve {{coinDrill.points}} punti. Seleziona i soldati e fai clic destro sulla tua caserma.',
          ],
        },
        {
          p: 'Più punti si hanno, più lentamente la battaglia ne aggiunge: a {{combat.fightGainSamplePoints}} punti colpi e tiri, inferti e subiti, danno il {{combat.fightGainSamplePct}}% dei loro punti, e poco prima del contatore pieno il {{combat.fightGainAtFullPct}}%. L’esercitazione dà sempre tutti i suoi {{coinDrill.points}} punti.',
        },
        {
          p: "Con una [[good:parchment|Pergamena]] nella borsa il combattimento dà ×{{parchment.factor}} punti finché non si consuma: ne aggiunge circa {{parchment.fight}}. L'addestramento a monete resta com'è.",
        },
        {
          p: 'I [[tribe:1|Vichinghi]] guadagnano punti di combattimento ×{{nation.viking.fightXpFactor}}.',
          when: 'nation.viking.fightXpFactor',
        },
        {
          p: 'I [[tribe:3|Bizantini]] guadagnano punti di combattimento solo ×{{nation.byzantine.fightXpFactor}}, ma si esercitano in caserma fino a {{nation.byzantine.drillLimit}} punti.',
          when: 'nation.byzantine.drillLimit',
        },
        {
          p: 'L’esercitazione dà a un soldato bizantino {{nation.byzantine.coinPoints}} punti per moneta.',
          when: 'nation.byzantine.coinPoints',
        },
        {
          p: 'Pugni e ogni arma contano allo stesso modo, anche i tiri del [[job:hunter|cacciatore]]. L’esperienza resta dopo un cambio d’arma o di professione. Chi ha {{coinDrill.limit}} punti o più non si esercita più e guadagna il resto in battaglia. Se una battaglia o un nuovo ordine interrompe l’esercitazione, la moneta torna indietro e non dà punti. Partono solo tanti soldati quante sono le monete libere della caserma, i più vicini per primi; gli altri restano dove sono.',
        },
        {
          p: "Nel pannello del colono è la riga Combattimento: la sua quota del contatore pieno in percentuale e, nel suggerimento, i bonus: più danni inflitti con un'arma da mischia o a mani nude, la precisione con un arco e quanti danni in meno subisce. Il combattimento non fa crescere l'esperienza di un eroe, a meno che la missione non lo consenta.",
        },
        {
          p: "Le armi migliori si sbloccano fabbricandole, non combattendo. La scheda dell'arma indica il requisito, per esempio [[good:sword_long|spada lunga]]. Chi porta quale arma: [[article:equip|Equipaggiare i soldati]].",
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
      name: 'Professioni e scuola',
      lead: "Una professione scoperta resta a disposizione di tutto l'insediamento, anche se il colono che l'ha scoperta muore.",
      blocks: [
        {
          p: "L'impostazione della lobby «Sviluppo delle professioni: Tutte sbloccate dall'inizio» toglie i requisiti per le professioni civili e i prodotti. I divieti della mappa restano. Un civile diventa soldato solo in [[building:barracks|caserma]], con qualsiasi impostazione; un soldato, o un colono che lo è stato, prende qualsiasi professione militare senza requisiti.",
        },
        {
          h: 'Cosa sblocca una professione',
        },
        {
          data: 'jobs',
        },
        {
          p: "Un requisito con due abilità conta la loro somma. [[job:builder|Costruttore]], estrattore, [[job:farmer|contadino]], [[job:hunter|cacciatore]], [[job:fisher|pescatore]], [[job:carrier|trasportatore]] ed [[job:scout|esploratore]] sono disponibili dall'inizio.",
        },
        {
          p: 'I prodotti si scoprono allo stesso modo, per esempio il [[good:furniture|mobilio]] richiede Falegnameria: {{exp.furnitureNeed}} volte.',
        },
        {
          p: 'Un colono che soddisfa il requisito può prendere subito la professione. Tutti gli altri devono seguire un corso alla [[building:school|scuola]] o raggiungere lo stesso requisito lavorando.',
        },
        {
          h: 'Scuola e caserma',
        },
        {
          table: {
            head: ['Caratteristica', 'Scuola', 'Caserma'],
            rows: [
              ['Posti', '{{school.seats}}', '{{barracks.seats}}'],
              ['Insegna', 'una professione civile o un prodotto', 'la professione di soldato'],
              ['Tempo', 'vedi la tabella più sotto', '{{barracks.drillSeconds}} s'],
              ['Chi', 'uomo adulto', 'uomo adulto'],
              [
                'Dopo il corso',
                'nuova professione, aspetta alla scuola un posto di lavoro',
                'soldato disarmato, la vecchia professione resta nota',
              ],
            ],
            foot: 'Quando i posti sono pieni, gli allievi successivi aspettano alla porta.',
          },
        },
        {
          list: [
            'Un allievo che esce per mangiare o dormire conserva i progressi. Se lo ritiri dal corso, li perde.',
            'Un allievo mandato a una scuola in costruzione porta i materiali e aspetta che sia finita.',
            'Un corso finito è permanente, anche dopo un cambio di professione.',
            "Un corso insegna anche quello che sta lungo la strada, se l'insediamento l'ha già scoperto: le professioni precedenti e le merci della stessa professione che non chiedono più lavoro. Dopo il corso per l'[[good:armor_plate|Armatura di piastre]] un Fabbro produce anche la [[good:sword_long|Spada lunga]], ma non viceversa. Più lavoro chiede una merce, più lungo è il corso. La Scuola non scopre nulla da sola e non dà esperienza.",
          ],
        },
        {
          h: 'La Scuola dei Bizantini',
        },
        {
          p: 'Chi segue il Corso da maestro impara la sua professione ×{{practice.factor}} da allora in poi. Lo tiene solo la Scuola dei Bizantini. Seleziona un lavoratore, fai clic destro sulla Scuola e scegli "Corso da maestro". Il corso è gratuito.',
        },
        {
          list: [
            'Il corso dura circa {{practice.courseSeconds}} s e si segue una volta in ogni professione. Il posto di lavoro aspetta il lavoratore.',
            "Solo l'esperienza cresce più in fretta. Per le scoperte conta ogni pezzo fatto, come senza il corso. Con una [[good:parchment|Pergamena]] nella borsa si impara ×{{practice.withParchment}}.",
            'Chi ha già il 100% in ogni abilità della sua professione in cui ha lavorato non guadagna nulla dal corso. Per i soldati non esiste.',
            'L\'interruttore dell\'Assistente "Corso da maestro a scuola" manda solo chi produce merci in un edificio, cioè in una bottega, in una Fattoria o in una Capanna delle erbe, e ha meno del {{practice.belowPct}}% di esperienza nella sua professione. Prima vanno quelli inattivi da {{practice.idleSeconds}} s, e di quelli al lavoro ne mancano al massimo {{practice.atOnce}} alla volta. {{practice.seatsKeptFree}} posto a Scuola resta libero per i tuoi ordini. Estrattori, trasportatori e altri puoi mandarli tu.',
            "Con l'interruttore acceso, chi ha appena imparato a Scuola una di queste professioni resta subito per il Corso da maestro, a meno che non lo aspettino i tuoi ordini.",
          ],
        },
        {
          h: 'Durata dei corsi',
        },
        {
          p: "Un corso insegna una professione insieme a uno dei suoi prodotti. Il tempo comprende entrambe le parti, anche se l'allievo conosce già la professione.",
        },
        {
          table: {
            head: ['Corsi', 'Tempo'],
            rows: [
              ['professione con un prodotto base', '{{course.tradeSeconds}} s'],
              [
                '[[job:collector|Estrattore]] con [[good:iron|ferro]] o [[good:gold|oro]]',
                '{{course.oreSeconds}} s',
              ],
              [
                '[[good:armor_leather|Armatura di cuoio]], [[good:spear_iron|Lancia di ferro]], [[good:sword_long|Spada lunga]], [[good:javelin|Giavellotto]], [[good:throwing_axe|Ascia da lancio]]',
                '{{course.shortSeconds}} s',
              ],
              ['professione con la maggior parte degli altri prodotti', '{{course.commonSeconds}} s'],
              [
                '[[good:potion_heal_big|Pozione di guarigione]], [[good:crockery|Vasellame]], [[good:armor_chain|Cotta di maglia]], [[good:armor_plate|Armatura di piastre]]',
                '{{course.healSeconds}} s',
              ],
              [
                '[[good:handcart|Carretto a mano]], [[good:crossbow|Balestra]], amuleti',
                '{{course.handcartSeconds}} s',
              ],
              ['[[good:oxcart|Carro di buoi]], [[good:caravan|Carovana]]', '{{course.oxcartSeconds}} s'],
              [
                '[[good:ship_small|Nave]], [[good:ship_big|grande nave]], [[good:catapult|catapulta]]',
                '{{course.shipSeconds}} s',
              ],
            ],
            num: [1],
          },
        },
        {
          h: 'Professione e luogo di lavoro',
        },
        {
          p: "Dopo «Cambia professione» un colono perde il suo luogo di lavoro e non ne trova uno nuovo da solo. Fanno eccezione i diplomati, se attivi la loro opzione nell'[[article:assistant|Assistente]].",
        },
        {
          table: {
            head: ['Professione', 'Edificio', 'Senza edificio'],
            rows: [
              ['[[job:builder|Costruttore]]', 'non serve', 'Va da solo nei cantieri.'],
              ['[[job:scout|Esploratore]]', 'non serve', 'Esegue gli ordini.'],
              [
                '[[job:trader|Mercante]]',
                'non serve',
                'Segue il suo [[article:trade|percorso commerciale]].',
              ],
              ['[[job:civilian|Civile]]', 'non serve', 'Non lavora, aspetta un posto di lavoro.'],
              [
                '[[job:collector|Estrattore]], [[job:hunter|cacciatore]], [[job:fisher|pescatore]]',
                'facoltativo',
                'Lavora da una [[article:work-flag|bandierina di lavoro]] piantata ai suoi piedi quando prende la professione.',
              ],
              [
                '[[job:farmer|Contadino]], [[job:herb_mush_guy|erborista]]',
                'necessario',
                'Non coltiva nessun campo.',
              ],
              ['[[job:carrier|Trasportatore]]', 'necessario', 'Non trasporta niente.'],
              ['Altre professioni civili', 'necessario', 'Resta inattivo.'],
            ],
          },
        },
        {
          list: [
            'Clicca con il tasto destro su un edificio («Lavora qui») per cambiare professione e ottenere subito il luogo di lavoro.',
            "Un colono la cui professione è impiegata dall'edificio la mantiene e prende quel posto, anche un estrattore, un cacciatore o un pescatore.",
            "Un estrattore, un cacciatore o un pescatore che soddisfa il requisito del mestiere dell'edificio ne diventa invece l'artigiano.",
            "Un colono che non soddisfa il requisito per quella professione prende un posto libero da trasportatore nell'edificio, se ce n'è uno.",
            'Un soldato prende solo un posto della sua professione.',
            "«Rimuovi dal lavoro» e la demolizione dell'edificio non tolgono la professione.",
            'Donne, bambini ed eroi non ricevono mai una professione.',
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

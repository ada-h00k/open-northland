import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Popoli',
  items: [
    {
      id: 'nations',
      name: 'Confronto tra i popoli',
      lead: 'Il riferimento sono i Vichinghi. I dettagli sono nella pagina di ogni popolo.',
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
      name: 'Capanna del cacciatore',
      lead: 'Un edificio che hanno solo i Franchi. Erano ottimi cacciatori, e la capanna dà loro selvaggina senza fine, quindi possono giocare senza Allevamento.',
      blocks: [
        { h: 'Come funziona' },
        {
          steps: [
            'Un [[job:hunter|cacciatore]] mette lacci e cerca orme a {{hut.near}}-{{hut.far}} esagoni dalla capanna.',
            'Dopo circa {{hut.signsNovice}} tentativi trova un animale, un maestro già dopo {{hut.signsMaster}}. Il progresso si vede nella sua finestra.',
            'Porta la preda alla capanna e ne ricava {{hut.meat}} [[good:meat|Carne]] e {{hut.leather}} [[good:leather|Cuoio]].',
          ],
        },
        { p: 'Se nei dintorni ci sono animali selvatici, caccia prima quelli.' },
        { h: 'Dove costruirla' },
        {
          list: [
            "Ai margini dell'insediamento. Un tentativo a {{hut.wild}} esagoni dagli edifici conta per intero, proprio accanto a un edificio solo il {{hut.townSign}}%.",
            "Quando l'insediamento cresce intorno alla capanna, i cacciatori vanno più lontano e cercano più a lungo.",
            'Una [[article:work-flag|bandierina di lavoro]] sposta la ricerca altrove, ma la preda finisce comunque nella capanna.',
            'Sui prati e sulla neve ci sono cervi, nel deserto capre, in montagna entrambi.',
          ],
        },
        { h: 'Quanti cacciatori' },
        {
          p: 'Nella capanna lavorano fino a {{hut.hunters}} cacciatori e un [[job:carrier|trasportatore]]. Tutte le capanne si dividono la stessa selvaggina: ogni cacciatore in più ne aggiunge meno, e dal {{hut.pastLast}}° nulla.',
        },
        {
          table: {
            head: ['Cacciatori in tutte le capanne', 'Ognuno trova', 'Insieme'],
            rows: [
              ['{{hut.countOne}}', '{{hut.eachOne}}%', '{{hut.togetherOne}}%'],
              ['{{hut.countTwo}}', '{{hut.eachTwo}}%', '{{hut.togetherTwo}}%'],
              ['{{hut.countFour}}', '{{hut.eachFour}}%', '{{hut.togetherFour}}%'],
              ['{{hut.countEight}}', '{{hut.eachEight}}%', '{{hut.togetherEight}}%'],
            ],
            num: [0, 1, 2],
          },
        },
        { h: 'Esperienza' },
        {
          p: 'Il tentativo di un maestro conta il {{hut.skill}}% in più. Esperienza e attrezzo danno anche più pezzi da una preda.',
        },
        { h: 'Capanna piena' },
        {
          p: "Quando manca posto per la Carne o per il Cuoio, i cacciatori li portano in un magazzino. Se nemmeno lì ce n'è per uno dei due, l'eccedenza va persa. Se non ce n'è per nessuno, la caccia si ferma.",
        },
      ],
      see: ['building:work_hunter_hut', 'job:hunter', 'article:wildlife', 'article:work-flag'],
    },
    {
      id: 'rites',
      name: 'Riti dei Bizantini',
      lead: 'I sacerdoti bizantini nel Tempio trasformano le Monete in grazia. Con la grazia paghi i riti, che proteggono l’esercito o aumentano la produzione.',
      blocks: [
        { h: 'Come funziona' },
        {
          steps: [
            "Nel [[building:work_temple|Tempio]] un [[job:priest|sacerdote]] offre una [[good:coin|Moneta]]. Ognuna dà {{nation.byzantine.graceCoin}} di grazia, {{nation.byzantine.graceCoinFull}} da un sacerdote con l'esperienza piena.",
            'La grazia di tutti i tuoi Templi va in un’unica riserva, che ne contiene al massimo {{nation.byzantine.graceMax}}.',
            'Quando basta per un rito, ricevi un messaggio. Il rito lo celebri quando vuoi, con un pulsante tra le Azioni.',
          ],
        },
        { h: 'Riti' },
        {
          table: {
            head: ['Rito', 'Effetto', 'Durata'],
            rows: [
              [
                'Cura Divina',
                'Ogni soldato ed eroe che hai al momento del rito può sopravvivere a un colpo mortale. Gli resta il {{nation.byzantine.carePct}}% di salute',
                '{{nation.byzantine.careTime}}',
              ],
              [
                'Età dell’Oro',
                'Ogni ciclo nelle botteghe dà il {{nation.byzantine.agePct}}% di un pezzo in più con gli stessi materiali. Le Monete sono escluse',
                '{{nation.byzantine.ageTime}}',
              ],
            ],
            foot: 'I due riti possono agire insieme. Lo stesso si celebra di nuovo solo quando finisce. Un bagliore avvolge le persone su cui agisce.',
          },
        },
        { h: 'Costo in grazia' },
        {
          table: {
            head: ['Persone nell’insediamento', 'Cura Divina', 'Età dell’Oro'],
            rows: [
              [20, '{{nation.byzantine.careCost20}}', '{{nation.byzantine.ageCost20}}'],
              [100, '{{nation.byzantine.careCost100}}', '{{nation.byzantine.ageCost100}}'],
              [300, '{{nation.byzantine.careCost300}}', '{{nation.byzantine.ageCost300}}'],
            ],
            num: [1, 2],
            foot: 'Il costo cresce ogni {{nation.byzantine.riteStep}} persone, sempre più lentamente.',
          },
        },
        { h: 'Sacerdoti' },
        {
          list: [
            'Per ogni sacerdote scegli nel suo pannello, in Produzione, se benedice i soldati o raccoglie grazia. Se deve fare entrambe le cose, prima benedice.',
            'Le Monete le portano i sacerdoti del Tempio e il suo [[job:carrier|trasportatore]].',
            'Come i sacerdoti guariscono i soldati: [[article:religion|Religione e tempio]].',
          ],
        },
      ],
      see: ['building:work_temple', 'job:priest', 'good:coin', 'article:religion'],
    },
    {
      id: 'bazaar',
      name: 'Bazar',
      lead: 'Un edificio che hanno solo i Saraceni, un popolo di mercanti. Trasforma le merci che hai in eccesso in quelle che ti mancano.',
      blocks: [
        { h: 'Come funziona il commercio' },
        {
          steps: [
            'Nel pannello del Bazar scegli Vendita o Acquisto per le merci.',
            'I [[job:trader|mercanti]] passeggiano lungo le bancarelle e la gente dei dintorni viene da sola a parlare con loro. Una chiacchierata dà {{market.talk}} di valore di scambio, anche se nessuna merce è scelta per la vendita o l’acquisto.',
            'Degli affari concordati si occupa il mercante più vicino alla porta. Entra nell’edificio, spesso per più affari insieme, e per ognuno impiega {{market.dealTime}}: vende un pezzo dallo scaffale e compra un pezzo di una merce scelta, se il valore di scambio basta. Gli altri continuano a parlare. Se a lungo non viene nessuno, gli affari arrivano anche senza chiacchierata, ma più di rado.',
            'Un [[job:carrier|trasportatore]] porta e ritira le merci, e i mercanti lo aiutano quando non resta nulla da vendere.',
          ],
        },
        {
          p: 'Il Bazar contiene {{market.purse}} di valore di scambio, più {{market.pursePerPerson}} per ogni tuo abitante. Quando è pieno, la vendita si ferma finché i mercanti non comprano qualcosa.',
        },
        { h: 'Prezzi' },
        { data: 'market' },
        {
          list: [
            'Un acquisto costa il {{market.buyPct}}% del prezzo di vendita, quindi rivendendo non guadagni nulla.',
            'Ogni pezzo venduto abbassa il prezzo della merce, ogni pezzo comprato lo alza. Quando smetti di commerciarla, il prezzo torna normale: dopo {{market.recovery}} resta circa un terzo della differenza.',
            'I mercanti non vendono sotto il {{market.floorPct}}% del prezzo normale e non comprano sopra il {{market.ceilingPct}}%. Aspettano che il prezzo migliori.',
            'Il [[good:desert_cloak|Mantello del deserto]] si compra qui prima che lo cucia la tua [[building:work_tailor_02|Bottega del sarto 3]]. È la merce più cara e nessuno la ricompra.',
          ],
        },
        { h: 'Bottino di guerra' },
        {
          p: 'Il Bazar guadagna anche dalla guerra. I nemici uccisi e gli edifici distrutti danno subito valore di scambio, ovunque combatta il tuo esercito.',
        },
        {
          list: [
            'Un soldato o un eroe: {{market.spoilsSoldier}}. Un colono adulto: {{market.spoilsCivilian}}. Un edificio: {{market.spoilsBuilding}} ogni {{market.spoilsHitpoints}} di salute, cioè da {{market.spoilsWeakest}} a {{market.spoilsStrongest}}. Bambini, mostri, palizzate e cantieri non finiti non danno nulla.',
            'Ogni bottino abbassa la resa del successivo. {{market.spoilsHalf}} soldati uccisi insieme la dimezzano. Dopo {{market.recovery}} di calma ne conta ancora solo circa un terzo, poi la resa torna piena.',
            'Più attacchi piccoli, con pause, rendono più di una sola enorme battaglia.',
            'Il bottino va solo a un Bazar finito, e ciò che non ci sta va perso. Costruiscilo prima della guerra e spendi via via il valore di scambio.',
          ],
        },
        { h: 'Come guadagnare di più' },
        {
          list: [
            'Vendi più merci insieme. Il prezzo di ognuna cala per conto suo.',
            'Costruisci il Bazar in un luogo frequentato, vicino a un magazzino. Se non c’è nessuno nei dintorni, un mercante vende da solo, ma molto più lentamente e senza punti per la chiacchierata.',
            'Lascia Vasellame, Mobilio, Scarpe e Pergamena agli artigiani esperti: dagli stessi materiali ricavano più pezzi da vendere.',
            'Tieni al Bazar sempre gli stessi mercanti. Uno esperto conclude {{haul.pair}} affari alla volta, al 50% di esperienza una volta su due.',
          ],
        },
        { h: 'Costruzione e lavoro' },
        {
          list: [
            'Puoi avere un solo Bazar. Per costruirlo servono un mercante, [[good:tile|tegole]] e [[good:ornament|marmo]]. Posti di lavoro: mercanti {{market.merchants}}, trasportatori {{market.carriers}}.',
            'Un mercante del Bazar non segue [[article:trade|percorsi commerciali]].',
            'Il Bazar non prende nulla sotto la [[article:hauling|scorta minima]] e nulla dai magazzini che un alleato condivide con te.',
            'Una chiacchierata con un mercante fa salire la [[article:needs|socialità]] della gente. La stessa persona viene al massimo una volta ogni {{market.idleRest}}, o ogni {{market.workRest}} se lascia il lavoro per farlo.',
            'Chi non ha nulla da fare viene da una distanza massima di {{market.idleReach}} esagoni dall’ingresso, chi lavora da {{market.workReach}}. Non vengono soldati, bambini né chi porta merci, abbatte o costruisce.',
          ],
        },
      ],
      see: ['building:work_bazaar', 'job:trader', 'article:trade', 'article:hauling'],
    },
    {
      id: 'pyramid',
      name: 'Piramide di Seth',
      lead: 'L’ultimo edificio degli Egizi. Evoca una tempesta di sabbia che rallenta lo scontro, così Veleno e Balsamo curativo hanno il tempo di agire.',
      blocks: [
        { h: 'Come funziona' },
        {
          steps: [
            'Un [[job:priest|sacerdote]] consuma per una preghiera {{storm.oil}} [[good:holy_oil|Olio]] e {{storm.coins}} [[good:coin|Moneta]] e aumenta l’[[good:wrath_of_set|Ira di Seth]] del {{storm.step}}%. Una preghiera dura {{storm.prayer}} s. Uno esperto ottiene di più allo stesso prezzo.',
            'Con la carica piena fai clic sulla tempesta tra le Azioni.',
            'Scegli un punto entro {{storm.near}} esagoni da un tuo combattente. La tempesta consuma tutta la carica.',
          ],
        },
        { h: 'Cosa fa la tempesta' },
        {
          table: {
            head: ['Agisce su', 'Egizi', 'Altri combattenti'],
            rows: [
              ['Passo', '{{storm.kinWalk}}% più lento', '{{storm.walk}}% più lento'],
              ['Attacchi', '{{storm.kinAttack}}% più lenti', '{{storm.attack}}% più lenti'],
              [
                'Frecce, Giavellotti e Asce da lancio',
                'il {{storm.shots}}% manca il bersaglio',
                'il {{storm.shots}}% manca il bersaglio',
              ],
            ],
          },
        },
        {
          table: {
            head: ['Proprietà', 'Valore'],
            rows: [
              [
                'Durata',
                'prende forza per {{storm.gather}} s, poi soffia al massimo per {{storm.seconds}} s',
              ],
              [
                'Raggio',
                'piena forza fino a {{storm.core}} esagoni dal centro, poi più debole, svanisce a {{storm.radius}} esagoni',
              ],
              ['Movimento', 'vaga a caso, al più a {{storm.wander}} esagoni dal punto scelto'],
            ],
          },
        },
        {
          list: [
            'Conta il popolo del combattente, non chi serve: gli Egizi di un nemico rallentano come i tuoi. I civili non rallentano.',
            'Il vento devia allo stesso modo le frecce di eroi e torri.',
            'Le pietre delle catapulte non le devia.',
            'Due tempeste nello stesso punto non sono più forti di una. Chi esce dalla tempesta riprende il suo passo.',
          ],
        },
        { h: 'Costruzione e lavoro' },
        {
          list: [
            'Puoi avere una sola Piramide. La scopre un [[job:druid|druido]] dopo {{storm.works}} lavori, e l’insediamento deve avere già il suo primo sacerdote.',
            'Ci lavorano {{storm.priests}} sacerdoti e un [[job:carrier|trasportatore]]. Quando la carica è piena, non pregano e non consumano merci.',
          ],
        },
      ],
      see: ['building:work_pyramid', 'job:priest', 'good:holy_oil', 'good:poison', 'good:balm_heal'],
    },
  ],
};

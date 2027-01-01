import type { ArticleGroup } from '../article.js';

export const NATIONS: ArticleGroup = {
  group: 'Nations',
  items: [
    {
      id: 'nations',
      name: 'Comparing the Nations',
      lead: 'The Vikings are the point of reference. Details are on each nation’s page.',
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
      name: "Hunter's Hut",
      lead: 'A building only the Franks have. They were excellent hunters, and it gives them endless game, so they can play without a Cattle Farm.',
      blocks: [
        { h: 'How it works' },
        {
          steps: [
            'A [[job:hunter|Hunter]] sets snares and looks for tracks {{hut.near}}-{{hut.far}} hexes from the hut.',
            'After about {{hut.signsNovice}} tries he comes upon an animal, a master after {{hut.signsMaster}}. His window shows the progress.',
            'He carries the kill to the hut and turns it into {{hut.meat}} [[good:meat|Meat]] and {{hut.leather}} [[good:leather|Leather]].',
          ],
        },
        { p: 'If there are wild animals around, he hunts them first.' },
        { h: 'Where to build it' },
        {
          list: [
            'At the edge of the settlement. A try {{hut.wild}} hexes from buildings counts in full, right beside one only {{hut.townSign}}%.',
            'Once the settlement grows round the hut, the Hunters walk farther and track longer.',
            'A [[article:work-flag|work flag]] moves the tracking elsewhere, but the kill still goes to the hut.',
            'Deer live on meadows and snow, goats in the desert, both in the mountains.',
          ],
        },
        { h: 'How many Hunters' },
        {
          p: 'Up to {{hut.hunters}} Hunters and a [[job:carrier|Carrier]] work in the hut. All huts share the same game: each further Hunter adds less, and from the {{hut.pastLast}}th on nothing.',
        },
        {
          table: {
            head: ['Hunters in all huts', 'Each of them tracks', 'Together'],
            rows: [
              ['{{hut.countOne}}', '{{hut.eachOne}}%', '{{hut.togetherOne}}%'],
              ['{{hut.countTwo}}', '{{hut.eachTwo}}%', '{{hut.togetherTwo}}%'],
              ['{{hut.countFour}}', '{{hut.eachFour}}%', '{{hut.togetherFour}}%'],
              ['{{hut.countEight}}', '{{hut.eachEight}}%', '{{hut.togetherEight}}%'],
            ],
            num: [0, 1, 2],
          },
        },
        { h: 'Experience' },
        {
          p: "A master's try counts {{hut.skill}}% more. Experience and a tool also give more pieces from one kill.",
        },
        { h: 'Full hut' },
        {
          p: 'When there is no room for Meat or Leather, the Hunters carry it to a store. If there is none for one of them there either, the surplus is lost. If there is none for both, the hunt stops.',
        },
      ],
      see: ['building:work_hunter_hut', 'job:hunter', 'article:wildlife', 'article:work-flag'],
    },
    {
      id: 'rites',
      name: 'Byzantine Rites',
      lead: 'Byzantine Priests turn Coins into grace in the Temple. Grace pays for rites, which protect your army or raise your output.',
      blocks: [
        { h: 'How it works' },
        {
          steps: [
            'In the [[building:work_temple|Temple]] a [[job:priest|Priest]] offers up a [[good:coin|Coin]]. Each gives {{nation.byzantine.graceCoin}} grace, and from a Priest of full experience {{nation.byzantine.graceCoinFull}}.',
            'The grace of all your Temples goes into one store of {{nation.byzantine.graceMax}} at most.',
            'Once it covers a rite, you get a notice. You hold the rite whenever you like, with a button under Actions.',
          ],
        },
        { h: 'Rites' },
        {
          table: {
            head: ['Rite', 'Effect', 'Time'],
            rows: [
              [
                'Divine Care',
                'Each soldier and hero you have at the moment of the rite can survive one deadly blow. It leaves him with {{nation.byzantine.carePct}}% health',
                '{{nation.byzantine.careTime}}',
              ],
              [
                'Golden Age',
                'Every cycle in the workshops gives {{nation.byzantine.agePct}}% of a piece more from the same materials. Coins are the exception',
                '{{nation.byzantine.ageTime}}',
              ],
            ],
            foot: 'Both rites can run at once. The same one can be held again only after it ends. A glow surrounds the people it works on.',
          },
        },
        { h: 'Cost in grace' },
        {
          table: {
            head: ['People in the settlement', 'Divine Care', 'Golden Age'],
            rows: [
              [20, '{{nation.byzantine.careCost20}}', '{{nation.byzantine.ageCost20}}'],
              [100, '{{nation.byzantine.careCost100}}', '{{nation.byzantine.ageCost100}}'],
              [300, '{{nation.byzantine.careCost300}}', '{{nation.byzantine.ageCost300}}'],
            ],
            num: [1, 2],
            foot: 'The cost grows with every {{nation.byzantine.riteStep}} people, ever more slowly.',
          },
        },
        { h: 'Priests' },
        {
          list: [
            'For each Priest you choose in his own panel, under Production, whether he blesses soldiers or gathers grace. Set to do both, he blesses first.',
            'The Coins are brought by the Temple’s own Priests and [[job:carrier|Carrier]].',
            'How Priests heal soldiers: [[article:religion|Religion and the Temple]].',
          ],
        },
      ],
      see: ['building:work_temple', 'job:priest', 'good:coin', 'article:religion'],
    },
    {
      id: 'bazaar',
      name: 'Bazaar',
      lead: 'A building only the Saracens have, a nation of merchants. It turns the goods you have too much of into the ones you lack.',
      blocks: [
        { h: 'How the trade works' },
        {
          steps: [
            'In the Bazaar’s panel you set goods to Sell or Buy.',
            '[[job:trader|Merchants]] stroll along the stalls, and people from around come to talk to them. A talk earns {{market.talk}} trade value, even when no good is set to sell or buy.',
            'The Merchant nearest to the door sees to the deals they agree on. He goes inside, often for a few at once, and spends {{market.dealTime}} on each: he sells one piece off the shelf and buys one piece of a chosen good if the trade value is enough. The others talk on. When nobody comes for long, deals come without a talk, but less often.',
            'A [[job:carrier|Carrier]] brings and takes the goods, and the Merchants help when there is nothing left to sell.',
          ],
        },
        {
          p: 'The Bazaar holds {{market.purse}} trade value and {{market.pursePerPerson}} more for each of your people. Once it is full, the sale stops until the Merchants buy something.',
        },
        { h: 'Prices' },
        { data: 'market' },
        {
          list: [
            'Buying costs {{market.buyPct}}% of the selling price, so you earn nothing by reselling.',
            'Every piece sold lowers the price of the good, and every piece bought raises it. Once you stop trading in it, the price returns to the usual one: after {{market.recovery}} the difference is about a third.',
            'The Merchants do not sell below {{market.floorPct}}% of the usual price or buy above {{market.ceilingPct}}%. They wait until the price improves.',
            "The [[good:desert_cloak|Desert Cloak]] can be bought here before your [[building:work_tailor_02|Tailor's Workshop 3]] makes it. It is the dearest good, and nobody buys it back.",
          ],
        },
        { h: 'Spoils of war' },
        {
          p: 'The Bazaar earns from war too. Enemies killed and buildings razed bring trade value at once, wherever your army fights.',
        },
        {
          list: [
            'A soldier or hero: {{market.spoilsSoldier}}. A grown settler: {{market.spoilsCivilian}}. A building: {{market.spoilsBuilding}} per {{market.spoilsHitpoints}} health, so from {{market.spoilsWeakest}} to {{market.spoilsStrongest}}. Children, monsters, palisades and unfinished sites bring nothing.',
            'All spoils lower the rate of the next ones. {{market.spoilsHalf}} soldiers killed at once halve it. After {{market.recovery}} of quiet only about a third of them still counts, and then the rate returns to the full one.',
            'Several smaller attacks with pauses bring more than one huge battle.',
            'Spoils go only to a finished Bazaar, and what it has no room for is lost. Build it before the war and keep spending the trade value.',
          ],
        },
        { h: 'How to earn the most' },
        {
          list: [
            'Sell several goods at once. Each one’s price falls on its own.',
            'Build the Bazaar in a busy place, close to a store. With nobody nearby a Merchant sells alone, but much more slowly and with nothing earned for the talk.',
            'Leave Crockery, Furniture, Shoes and Parchment to experienced craftsmen: they make more pieces to sell from the same materials.',
            'Keep the same Merchants at the Bazaar. An experienced one closes {{haul.pair}} deals at once, at 50% experience every other time.',
          ],
        },
        { h: 'Building and work' },
        {
          list: [
            'You can have only one Bazaar. To build it you need a Merchant, [[good:tile|roof tiles]] and [[good:ornament|marble]]. Posts: Merchants {{market.merchants}}, Carriers {{market.carriers}}.',
            'A Merchant of the Bazaar travels no [[article:trade|routes]].',
            'The Bazaar takes nothing below the [[article:hauling|storage minimum]] and nothing from a store an ally shares with you.',
            'A talk with a Merchant restores people’s [[article:needs|Social Motivation]]. The same person comes at most once in {{market.idleRest}}, or once in {{market.workRest}} when it leaves its work for it.',
            'Idle people come from up to {{market.idleReach}} hexes from the entrance, people at work from up to {{market.workReach}}. Soldiers, children and anyone who carries goods, chops or builds do not come.',
          ],
        },
      ],
      see: ['building:work_bazaar', 'job:trader', 'article:trade', 'article:hauling'],
    },
    {
      id: 'pyramid',
      name: 'Pyramid of Set',
      lead: 'The last building of the Egyptians. It calls a sandstorm that slows a fight down, so Poison and the Healing Balm have time to work.',
      blocks: [
        { h: 'How it works' },
        {
          steps: [
            'A [[job:priest|Priest]] spends {{storm.oil}} [[good:holy_oil|Oil]] and {{storm.coins}} [[good:coin|Coin]] on a prayer and raises the [[good:wrath_of_set|Wrath of Set]] by {{storm.step}}%. A prayer takes {{storm.prayer}} s. An experienced one gets more for the same price.',
            'With a full charge you click the storm under Actions.',
            'You pick a spot within {{storm.near}} hexes of one of your fighters. The storm spends the whole charge.',
          ],
        },
        { h: 'What the storm does' },
        {
          table: {
            head: ['Acts on', 'Egyptians', 'Other fighters'],
            rows: [
              ['Walk', '{{storm.kinWalk}}% slower', '{{storm.walk}}% slower'],
              ['Attacks', '{{storm.kinAttack}}% slower', '{{storm.attack}}% slower'],
              [
                'Arrows, Javelins and Throwing Axes',
                '{{storm.shots}}% fly past the target',
                '{{storm.shots}}% fly past the target',
              ],
            ],
          },
        },
        {
          table: {
            head: ['Property', 'Value'],
            rows: [
              ['Time', 'gathers strength for {{storm.gather}} s, then blows in full for {{storm.seconds}} s'],
              [
                'Reach',
                'in full up to {{storm.core}} hexes from the centre, weaker past that, gone at {{storm.radius}} hexes',
              ],
              ['Movement', 'wanders at random, at most {{storm.wander}} hexes from the chosen spot'],
            ],
          },
        },
        {
          list: [
            'The nation of a fighter counts, not whom he serves: an enemy’s Egyptians are slowed as yours are. Civilians are not slowed.',
            'The arrows of heroes and towers are blown off just the same.',
            'Catapult stones fly on.',
            'Two storms in one place are no stronger than one. Whoever leaves the storm regains his pace.',
          ],
        },
        { h: 'Building and work' },
        {
          list: [
            'You can have only one Pyramid. A [[job:druid|Druid]] discovers it after {{storm.works}} works, and the settlement must already have its first Priest.',
            '{{storm.priests}} Priests and a [[job:carrier|Carrier]] work there. Once the charge is full, they do not pray and spend no goods.',
          ],
        },
      ],
      see: ['building:work_pyramid', 'job:priest', 'good:holy_oil', 'good:poison', 'good:balm_heal'],
    },
  ],
};

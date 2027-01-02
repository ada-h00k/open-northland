import type { ArticleGroup } from '../article.js';

export const SETTLERS: ArticleGroup = {
  group: 'Settlers',
  items: [
    {
      id: 'needs',
      name: 'Needs',
      lead: 'At {{need.drivePct}}% on a bar, a settler drops his work and goes to refill it.',
      blocks: [
        {
          p: 'The lobby setting "Needs: Disabled" freezes the bars and removes hunger.',
        },
        {
          h: 'Bars',
        },
        {
          table: {
            head: ['Bar', 'Drains over time', 'Drains with work', 'Refilled by', 'At 0%'],
            rows: [
              [
                'Energy',
                '{{need.energyMinutePct}}% a minute',
                'yes',
                '[[article:food|a meal]]',
                '[[article:health|dies after {{health.starveTime}}]]',
              ],
              [
                'Stamina',
                '{{need.staminaMinutePct}}% a minute',
                'yes',
                'sleep',
                'attacks {{fatigue.spentAttackPct}}% slower and the chance of an accurate shot drops by {{fatigue.spentAimPct}} percentage points; the step already slows from {{need.drivePct}}%',
              ],
              ['Social Motivation', '{{need.companyMinutePct}}% a minute', 'no', 'talking', 'no penalty'],
              [
                'Religion',
                'no',
                'weapons and armour only',
                '[[article:religion|prayer]]',
                'makes no weapons or armour',
              ],
            ],
            foot: 'At map start each bar is random, {{need.startMinPct}}-100%.',
          },
        },
        {
          h: 'Work, walking and fighting',
        },
        {
          table: {
            head: ['What he does', 'Energy a minute', 'Stamina a minute'],
            rows: [
              ['Stands', '{{need.energyMinutePct}}%', '{{need.staminaMinutePct}}%'],
              ['Walks', '{{walk.energyPct}}%', '{{need.staminaMinutePct}}%'],
              ['Works, the same in every trade', '{{work.energyPct}}%', '{{work.staminaPct}}%'],
              [
                "Fights: every blow and shot, the hunter's shot too",
                '{{combat.energyPct}}%',
                '{{combat.staminaPct}}%',
              ],
            ],
            num: [1, 2],
            foot: 'These numbers already include the drain over time.',
          },
        },
        {
          list: [
            'In [[good:shoes|Shoes]] a settler loses nothing extra for carrying a load.',
            'Barefoot he loses more Energy a minute: {{barefoot.roadPct}}% on a road, {{barefoot.landPct}}% on plain ground and {{barefoot.roughPct}}% on sand, mountains and snow. Under load it is {{barefoot.roadLadenPct}}%, {{barefoot.landLadenPct}}% and {{barefoot.roughLadenPct}}%.',
            'Women wear no shoes, but lose as much Energy walking as standing: {{need.energyMinutePct}}% a minute.',
          ],
        },
        {
          p: "In a fight [[tribe:1|Vikings]] lose less than others: {{nation.viking.combatPct}}% Energy and {{nation.viking.combatStaminaPct}}% Stamina a minute. The Hunter's shot costs them as much as anyone else.",
          when: 'nation.viking.combatPct',
        },
        {
          h: 'Thresholds',
        },
        {
          figure: {
            id: 'need-bar',
            caption: 'What happens on a bar',
          },
        },
        {
          table: {
            head: ['Level', 'What happens'],
            rows: [
              [
                '{{need.criticalPct}}%',
                'Notice for Energy, Stamina or Religion. For Energy and Stamina a load no longer waits: it goes on the ground or stays in the parked cart.',
              ],
              [
                '{{need.drivePct}}%',
                'Finishes his task, delivers the load he carries and drops work. On Energy he breaks off a walk with empty hands too, and eats food he carries on the spot. On Stamina, each step takes {{step.tiredExtra}} s longer, attacks are {{fatigue.tiredAttackPct}}% slower and the chance of an accurate shot drops by {{fatigue.tiredAimPct}} percentage points.',
              ],
              ['{{need.satedPct}}%', 'At home he tops up Stamina, then Energy, to this level and leaves.'],
              [
                '{{need.overfillPct}}%',
                'The most a bar holds. A meal or a sleep at home can bank a reserve above 100%.',
              ],
            ],
          },
        },
        {
          h: 'Sleep',
        },
        {
          table: {
            head: ['Who', 'Sleep time', 'Stamina per sleep: away from home', 'at home'],
            rows: [
              ['Man', '{{sleep.manSeconds}} s', '+{{sleep.manAwayPct}}%', '+{{sleep.manHomePct}}%'],
              [
                '[[job:woman|Woman]]',
                '{{sleep.womanSeconds}} s',
                '+{{sleep.womanAwayPct}}%',
                '+{{sleep.womanHomePct}}%',
              ],
              [
                'Merchant, Scout (always as at home)',
                '{{sleep.manSeconds}} s',
                '+{{sleep.manHomePct}}%',
                '-',
              ],
              ['Soldier (wherever he sleeps)', '{{sleep.soldierSeconds}} s', '+{{sleep.soldierPct}}%', '-'],
            ],
            num: [1, 2, 3],
          },
        },
        {
          h: 'Exceptions',
        },
        {
          table: {
            head: ['Who', 'Bars'],
            rows: [
              ['Baby, child', 'None. An adult starts at 100% on every bar.'],
              ['[[article:heroes|Hero]]', 'None.'],
              ['Monsters, animals', 'None.'],
              ['Soldier', 'No Social Motivation.'],
              [
                "Bearer of a [[good:amulet_wanderer|Wanderer's Amulet]]",
                'Energy and Stamina drop neither with time, nor at work, nor walking, nor barefoot. A meal and sleep still fill them, and Social Motivation and Religion work as usual.',
              ],
              ['Cart passenger', 'Bars do not drain, health does not change.'],
              [
                'Ship passenger',
                'Drinks what he carries first. With the ship moored he goes ashore to eat, at sea he eats from the hold. Sleeps as away from home, talks. Prays only once ashore.',
              ],
            ],
          },
        },
        {
          h: 'Religion and Social Motivation',
        },
        {
          p: 'A settler prays until Religion reaches 100% or Energy or Stamina drops to {{need.drivePct}}%. Who prays, where, and what it gives: [[article:religion|Religion and the Temple]].',
        },
        {
          table: {
            head: ['Activity', 'Time', 'Gives'],
            rows: [
              [
                'Talking',
                '{{talk.shortSeconds}}-{{talk.longSeconds}} s',
                'Up to +{{talk.pct}}% Social Motivation.',
              ],
              ['Having a child, each parent', '-', '+{{family.coupleCompanyPct}}% Social Motivation.'],
              [
                'A sip of [[good:beer|Beer]]',
                '-',
                "Social Motivation doesn't fall for {{draught.beerHold}}.",
              ],
            ],
            num: [1],
          },
        },
        {
          list: [
            'A settler looks for a talk with someone close who stands idle or wants one too. The lower his Social Motivation, the further he walks and the more readily he pulls someone away from work.',
            'Once Social Motivation drops below {{need.passingChatPct}}%, he also has a short chat with such a neighbour between tasks, a few steps from his work at most.',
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
      name: 'Food',
      lead: 'Food means Bread, Meat and Fish. A meal eaten at home gives {{home.factor}} times the Energy.',
      blocks: [
        {
          h: 'What a meal gives',
        },
        {
          table: {
            head: ['Meal', 'Energy away from home', 'Energy at home', 'Social Motivation'],
            rows: [
              ['[[good:bread|Food]]', '+{{meal.plainPct}}%', '+{{meal.plainHomePct}}%', '-'],
              [
                '[[good:candy|Cake]]',
                '+{{meal.candyPct}}%',
                '+{{meal.candyHomePct}}%',
                '+{{meal.candyCompanyPct}}%',
              ],
              ['Ripe bush', '+{{meal.plainPct}}%', '-', '-'],
            ],
            num: [1, 2, 3],
            foot: "A meal takes {{meal.seconds}} s and uses 1 piece. Soldiers don't eat at home, and Cake gives them the same as Food: +{{meal.plainPct}}%.",
          },
        },
        {
          p: 'Whoever has [[good:spice|Spices]] in his bag adds a pinch to every meal, at home, away or at a bush, and gets +{{spice.energyPct}}% Energy and +{{spice.staminaPct}}% Stamina on top. While the Energy bar is too full to take the whole bonus, the pinch waits for a later meal. A bar holds at most {{need.overfillPct}}%.',
        },
        {
          p: 'A settler goes to eat where it is nearest, a workshop with food in stock included. Where Cake and Food lie at one place, he takes the Cake.',
        },
        {
          h: 'Where a settler eats',
        },
        {
          steps: [
            "His own larder, if the dwelling's door is at most {{reach.walk}} hexes away.",
            'The nearest store, workshop or ground pile within {{reach.goods}} hexes, or a ripe bush closer than {{reach.bushAtHand}} hexes.',
            'The nearest ripe bush within {{reach.goods}} hexes.',
            'The nearest food anywhere he can walk to, even his own dwelling if it is further away.',
          ],
        },
        {
          p: "Other families' larders and other players' stocks are closed. A bush belongs to nobody. [[article:roads|Signposts]] extend these reaches. Nobody eats or takes home stock below the [[article:hauling|storage minimum]].",
        },
        {
          p: 'A soldier can also carry Food in his bag and eat it where he stands: [[article:draughts|Potions and Amulets]].',
        },
        {
          h: 'Larder delivery',
        },
        {
          steps: [
            'A [[job:woman|Woman]] with a finished dwelling first fetches [[good:meat|Meat]] from the nearest [[building:work_animal_farm|Cattle Farm]], and otherwise the nearest food outside dwellings.',
            'She carries {{haul.carry}} piece home.',
            'With [[good:crockery|Crockery]] in the dwelling, each delivery puts {{haul.crockeryDelivery}} pieces in the larder.',
          ],
        },
        {
          p: 'A Woman brings food until the larder is full. Limits: [[article:family|Family and Home]].',
        },
      ],
      see: ['article:needs', 'article:family', 'article:gathering', 'good:bread', 'good:candy'],
    },
    {
      id: 'health',
      name: 'Health and Healing',
      lead: 'A person has {{health.human}} health, and full health comes back on its own in {{health.regenMinutes}} minutes.',
      blocks: [
        {
          h: 'What changes health',
        },
        {
          table: {
            head: ['Source', 'Change', 'Condition', 'Time for {{health.human}} health'],
            rows: [
              [
                'Regeneration',
                '+{{health.regenPerSecond}}/s',
                'Energy above 0%, in combat too',
                '{{health.regenTime}}',
              ],
              [
                "[[article:religion|A Priest's blessing]]",
                '+{{blessing.health}}/s',
                'A Priest kneeling nearby',
                '{{blessing.healTime}}',
              ],
              ['Hunger', '-{{health.starvePerSecond}}/s', 'Energy 0%', '{{health.starveTime}}'],
            ],
            num: [1, 3],
            foot: 'Regeneration stops at {{health.human}}, but the blessing heals past normal, up to {{blessing.ceiling}}.',
          },
        },
        {
          p: 'At {{health.nearDeath}} health the game shows a notice that the settler is dying, unless a healing potion is at work in him.',
        },
        {
          h: 'Healing Potions',
        },
        {
          list: [
            'The [[good:potion_heal_big|Healing Potion]] has {{draught.healUses}} sips and is brewed by the druid. The [[good:potion_heal_small|Small Healing Potion]] has {{draught.healSmallUses}} sips and works the same, but nobody brews it any more: it is found on maps or comes by trade or as tribute.',
            'When a wound leaves a settler below {{draught.healBelow}} health, he drinks a sip that gives back {{draught.healSip}} health over {{draught.healSeconds}} s. He drinks the next one only when the first has run out and he is still below it.',
            "A potion does not save him from a blow that kills outright. So it gives most in armour that suits the enemy's weapon, and least under heavy blows and against several enemies at once. The unfinished bottle stays with the fallen.",
            'A settler also drinks when hunger takes his health below {{draught.healBelow}}.',
          ],
        },
        {
          h: 'Healing Balm',
        },
        {
          list: [
            '[[good:balm_heal|Healing Balm]] is carried in the bag and is good for {{balm.uses}} uses. One use works for {{balm.seconds}} s and gives back {{balm.perSecond}} health a second, on top of regeneration.',
            'A settler uses it when a wound leaves him below {{balm.below}} health, and again only when the first use has run out and he is still below it. The balm does not heal above full health and does not save him from a killing blow.',
            'The balm and a potion can heal at the same time. A faint warm light then lies under the feet of the settler and his health bar turns turquoise. Point at the bar to see how much health they give together.',
            "Only the Egyptian [[job:druid|Druid]] makes it, from [[good:water|Water]] and [[good:herb|Herbs]], in the [[building:work_druid_01|Alchemist's Hut 2]] or [[building:work_druid_02|3]]. Every nation can carry a balm it has got hold of.",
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
      name: 'Settler States',
      lead: "The icons beside the gear in a settler's panel show what acts on him now. Point at an icon to see when it ends.",
      blocks: [
        { h: 'Harmful' },
        {
          table: {
            head: ['State', 'What it does', 'Where it comes from'],
            rows: [
              [
                '[[state:frozen|Frozen]]',
                'He does not move, fight or work.',
                'Repeated frosty blows: the [[good:amulet_frost|Amulet of Frost]] or an enemy set by the map',
              ],
              [
                '[[state:shocked|Shocked]]',
                'He does not move or fight.',
                'Lightning from the [[good:amulet_thunder|Amulet of Thunder]], for {{thunder.holdSeconds}} s',
              ],
              [
                '[[state:stunned|Stunned]]',
                'He does not move or fight.',
                'A [[good:throwing_axe|Throwing Axe]] for {{throwingAxe.stun}} s, a critical hit with the [[good:amulet_crithit|Amulet of Precision]] for {{amulet.stunSeconds}} s',
              ],
              [
                '[[state:poisoned|Poisoned]]',
                "Within {{poison.seconds}} s he loses another {{poison.pct}}% of the blow's damage, and potions and balms heal him {{poison.healingLostPct}}% less.",
                'Egyptian [[good:poison|Poison]]',
              ],
              [
                '[[state:ablaze|Burning lightly or fiercely]]',
                'A small fire takes {{fire.small}} health in {{fire.smallSeconds}} s, a big one {{fire.big}} in {{fire.bigSeconds}} s. More: [[article:draughts|Setting alight]].',
                '[[good:amulet_fire|Amulet of Fire]], [[good:greek_fire|Greek Fire]], [[building:catapult_byzantine|Byzantine Catapult]]',
              ],
              [
                '[[state:burning|On fire]]',
                'He loses up to {{groundFire.perSecond}} health a second until he leaves the fire.',
                'A stone of the [[building:catapult_byzantine|Byzantine Catapult]]: the ground burns for {{groundFire.seconds}} s',
              ],
              [
                '[[state:starving|Starving]]',
                'He loses {{health.starvePerSecond}} health a second until he eats.',
                'Energy at 0%: [[article:health|Health and Healing]]',
              ],
              [
                '[[state:spent|Exhausted]]',
                'His attacks are {{fatigue.spentAttackPct}}% slower, his aim is {{fatigue.spentAimPct}} percentage points lower, and he walks more slowly.',
                'Stamina at 0%: [[article:needs|Needs]]',
              ],
              [
                '[[state:weakened|Weakened]]',
                'His attacks are {{brew.spentAttackPct}}% and his march {{brew.spentWalkPct}}% slower.',
                "[[good:potion_berserker|Berserker's Brew]]: {{brew.spentSeconds}} s after the rage",
              ],
              [
                '[[state:tired|Tired]]',
                'His attacks are {{fatigue.tiredAttackPct}}% slower, his aim is {{fatigue.tiredAimPct}} percentage points lower, and he walks more slowly.',
                'Stamina at {{need.drivePct}}% or less: [[article:needs|Needs]]',
              ],
              [
                '[[state:chilled|Chilled]]',
                'He walks, fights and works more slowly.',
                'Frosty blows, as for freezing',
              ],
              [
                '[[state:sandBlown|In a sandstorm]]',
                'He walks up to {{storm.walk}}% and attacks up to {{storm.attack}}% slower, and arrows fly past the target.',
                '[[article:pyramid|Pyramid of Set]]',
              ],
              [
                '[[state:faithless|No Religion]]',
                'He makes no weapons or armour.',
                'Religion at 0%: [[article:religion|Religion and the Temple]]',
              ],
            ],
          },
        },
        { h: 'Helpful' },
        {
          table: {
            head: ['State', 'What it does', 'Where it comes from'],
            rows: [
              [
                '[[state:hidden|Hidden]]',
                'Enemies do not see or attack him.',
                '[[good:desert_cloak|Desert Cloak]], after {{cloak.seconds}} s of keeping still',
              ],
              [
                '[[state:ambush|Blow from hiding]]',
                'His next hand-to-hand blow or throw deals ×{{cloak.ambushFactor}} damage. With a hand-to-hand weapon he walks {{cloak.rushPct}}% faster until then.',
                '[[good:desert_cloak|Desert Cloak]], up to {{cloak.ambushSeconds}} s after he comes out of hiding',
              ],
              [
                '[[state:blessed|Blessed]]',
                'He gains {{blessing.health}}-{{blessing.healthFull}} health a second, up to {{blessing.ceiling}}.',
                'A Priest kneels nearby: [[article:religion|Religion and the Temple]]',
              ],
              [
                '[[state:cared|Under Divine Care]]',
                'He survives one deadly blow.',
                '[[article:rites|Byzantine Rites]]',
              ],
              [
                '[[state:raging|Raging]]',
                'His attacks are {{brew.attackPct}}% and his march {{brew.walkPct}}% faster. Blows hurt him {{brew.takenPct}}% less.',
                "[[good:potion_berserker|Berserker's Brew]] for {{brew.rageSeconds}} s",
              ],
              [
                '[[state:agile|Blurred]]',
                '{{agility.dodgePct}}% of arrows and bolts stick in the ground beside him.',
                '[[good:potion_agility|Blur Potion]] for {{agility.seconds}} s',
              ],
              [
                '[[state:hastened|Hastened]]',
                'He walks up to {{agility.walkPct}}% faster.',
                '[[good:potion_agility|Blur Potion]], the first {{agility.hasteSeconds}} s',
              ],
              [
                '[[state:potionMending|Healing by Potion]]',
                'He gains {{draught.healPerSecond}} health a second on top of the usual recovery.',
                '[[good:potion_heal_big|Healing Potion]] for {{draught.healSeconds}} s',
              ],
              [
                '[[state:mending|Healing by Balm]]',
                'He gains {{balm.perSecond}} health a second on top of the usual recovery.',
                '[[good:balm_heal|Healing Balm]] for {{balm.seconds}} s',
              ],
              [
                '[[state:relief|Refreshed]]',
                'Energy and Stamina drop {{draught.meadReliefPct}}% more slowly.',
                '[[good:mead|Mead]]',
              ],
              [
                '[[state:merry|Merry]]',
                'Social Motivation does not drop.',
                '[[good:beer|Beer]] for {{draught.beerHold}}',
              ],
              [
                '[[state:practised|Master course]]',
                'He learns his present profession ×{{practice.factor}}.',
                'The Byzantine [[building:school|School]], for good',
              ],
            ],
          },
        },
        { h: 'Set by the map' },
        {
          table: {
            head: ['State', 'What it does'],
            rows: [
              ['[[state:frostBlows|Frost blows]]', 'His blows and shots chill, and repeated ones freeze.'],
              ['[[state:needsNothing|No needs]]', 'His need bars stand still.'],
              ['[[state:unharmable|Invulnerable]]', 'He loses no health.'],
              ['[[state:slow|Slowed]]', 'He walks more slowly.'],
              ['[[state:fast|Hastened]]', 'He walks faster.'],
              ['[[state:noExperience|No experience]]', 'He gains none at work or in a fight.'],
              ['[[state:shoesLast|Everlasting shoes]]', 'His shoes do not wear out.'],
              ['[[state:ageless|Does not grow up]]', 'He stays a child.'],
            ],
          },
        },
      ],
      see: ['article:needs', 'article:health', 'article:draughts', 'article:aim'],
    },
    {
      id: 'family',
      name: 'Family and Home',
      lead: 'A child needs food in the larder to be born. The more people you have, the more it takes.',
      blocks: [
        {
          table: {
            head: ['Your people', 'Food per child', 'With Crockery in the dwelling'],
            rows: [
              [
                'up to {{childFood.tier1.to}}',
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
              [
                'from {{childFood.tier5.from}}',
                '{{childFood.tier5.food}}',
                '{{childFood.tier5.withCrockery}}',
              ],
            ],
            num: [1, 2],
            foot: 'Everyone counts, children and soldiers too. With [[good:crockery|Crockery]] in the dwelling, each child also takes one use of it.',
          },
        },
        {
          p: 'Then the parents stay at home together for {{family.coupleTime}}. The father does not work meanwhile. At the birth each of them gains +{{family.coupleCompanyPct}}% [[article:needs|Social Motivation]]. Several couples in one dwelling can make a child at once.',
        },
        {
          h: 'Assigning a dwelling',
        },
        {
          list: [
            'Only the "Assign home" order gives a dwelling. Nobody moves in on their own, and a wedding moves only the spouse.',
            'A dwelling holds as many families as the Families column of the level table says, more with [[good:furniture|Furniture]]. The order fails on a full one.',
            'Reassigning moves the whole family: settler, spouse and growing child.',
          ],
        },
        {
          h: 'Marriage',
        },
        {
          list: [
            'A wedding takes the "Marry" order.',
            'The order pairs the settler with the nearest adult of the opposite sex of the same nation and player. A Woman takes a man with a profession before a Civilian.',
            'The candidate must be within the settler\'s [[article:roads|signpost]] reach. With no candidate the order is lost and the game shows "No match".',
            'Soldiers, heroes, Scouts and anyone sent to the [[building:barracks|Barracks]] or [[building:school|School]] do not marry.',
            "A couple lives in the wife's dwelling, or the husband's if she has none.",
          ],
        },
        {
          h: 'Growing Up',
        },
        {
          table: {
            head: ['Stage', 'Age', 'Since birth'],
            rows: [
              ['Baby', 'under {{age.childYears}} years', '0-{{age.childTime}}'],
              ['Child', '{{age.childYears}}-{{age.adultYears}} years', '{{age.childTime}}-{{age.adultTime}}'],
              ['Adult', 'from {{age.adultYears}} years', 'from {{age.adultTime}}'],
            ],
            foot: 'A year of life lasts {{age.yearSeconds}} s, and the settler panel shows age in whole years. A child walks around the dwelling. Once grown, a boy becomes a [[job:civilian|Civilian]] and a girl a [[job:woman|Woman]]. Nobody dies of old age.',
          },
        },
        {
          h: 'Dwelling levels',
        },
        {
          figure: {
            id: 'home-levels',
            caption: 'Dwelling levels',
          },
        },
        {
          data: 'homes',
        },
        {
          p: 'The larder has separate limits for Food and Cake: Dwelling 1 holds {{home.larder}} + {{home.candyLarder}} pieces. A settler can live in a dwelling of another nation of the same player.',
        },
        {
          h: 'Dwelling furnishings',
        },
        {
          table: {
            head: ['Good', 'From', 'Gives', '1 piece lasts for', 'Woman restocks below'],
            rows: [
              [
                '[[good:crockery|Crockery]]',
                'Dwelling 1',
                'A food delivery gives {{haul.crockeryDelivery}} pieces, and a child takes {{childFood.crockerySaving}} food less',
                '{{home.crockeryUses}} deliveries or children',
                '{{home.crockeryFetchBelow}}',
              ],
              [
                '[[good:furniture|Furniture]]',
                'Dwelling 1',
                'Room for more families',
                '{{home.furnitureChildren}} children, {{home.furnitureSleeps}} sleeps or {{home.furnitureMeals}} meals',
                'when a spare piece is missing',
              ],
              [
                '[[good:holy_oil|Oil]]',
                'Dwelling 3',
                '[[article:religion|Holy fire]]: Religion fills on stepping in',
                '{{oil.burnTime}}',
                '{{home.oilFetchBelow}}',
              ],
            ],
            num: [4],
            foot: 'A dwelling holds up to {{home.wareUnits}} pieces of Crockery and of Oil. It keeps one spare piece of Furniture for each extra family it can take. Oil burns nonstop, even when nobody comes home.',
          },
        },
        {
          list: [
            'Every piece of Furniture makes room for one extra family. How many fit is in the With Furniture column of the level table. The extra families are those that moved in last.',
            'Each extra family wears its own piece: by conceiving a child, sleeping in the dwelling and eating from its larder. The other families wear none. When a piece is worn out, the family takes the next from the store of the dwelling.',
          ],
        },
        {
          p: 'In the dwelling panel the player can turn off Crockery and Furniture use and Oil deliveries for the whole settlement. Oil already stored keeps burning.',
        },
        {
          h: 'Who loses a dwelling',
        },
        {
          table: {
            head: ['Who', 'What happens'],
            rows: [
              ['Widower', 'Loses it once the child has grown up or died.'],
              ['Widow', 'Stays in the dwelling.'],
              ['Grown child', 'Loses it on reaching adulthood.'],
              [
                'Family above the base number',
                'Moves out when its Furniture is worn out and the dwelling has none in store, or when the player prohibits Furniture, and the game shows "Moved out". With "Found families" on, the [[article:assistant|Assistant]] moves it into a free place.',
              ],
              [
                'Merchant, Scout, soldier',
                'The family keeps the dwelling, but he neither eats nor sleeps there.',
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
      name: 'Assistant',
      lead: 'With counters you order how many more children should be born and how many recruits trained. A counter goes down as the order is filled. Switches hand out equipment from the stores.',
      blocks: [
        {
          h: 'Counters',
        },
        {
          table: {
            head: ['Counter', 'Gives', 'Who does it', 'Counts down', 'Can be set to ∞'],
            rows: [
              ['Daughters', 'a girl', 'married woman with a dwelling', 'at birth', 'no'],
              ['Sons', 'a boy', 'married woman with a dwelling', 'at birth', 'yes'],
              ['Soldiers without weapons', 'a recruit', '[[job:civilian|Civilian]]', 'after drill', 'yes'],
              [
                'Sword fighters, Spearmen, Archers',
                'arms, then a recruit',
                'unarmed soldier, then a Civilian',
                'when he takes a weapon',
                'yes',
              ],
            ],
            foot: 'A counter goes from 0 to {{assistant.counterMax}}. An order given to one person beats the Assistant. Weapon and armour order: [[article:equip|Equipping Soldiers]].',
          },
        },
        {
          h: 'Switches',
        },
        {
          table: {
            head: ['Switch', 'Who gets it'],
            rows: [
              ['[[good:shoes|Shoes]]', 'adult man'],
              [
                'Iron tools, Wooden tools',

                'anyone with a trade except soldiers, Priests and [[job:scout|Scouts]]',
              ],
              [
                'Iron tools: Replace wooden ones',

                'a worker with a Wooden Tool, while Iron tools is on',
              ],
              [
                '[[good:javelin|Javelin]]',

                'Soldiers with a sword or a spear, bowmen and crossbowmen once their weapon is turned on',
              ],
              [
                '[[good:throwing_axe|Throwing Axe]]',

                'Soldiers with a sword or a spear, bowmen and crossbowmen once their weapon is turned on',
              ],
              ['[[good:food_simple|Food]]', 'Soldiers'],
              ['[[good:mead|Mead]]', 'Civilians, Workers, Soldiers'],
              ['[[good:spice|Spices]]', 'Civilians, Workers, Soldiers'],
              ['Healing potions', 'Civilians, Workers, Soldiers'],
              ['[[good:balm_heal|Healing Balm]]', 'Civilians, Workers, Soldiers'],
              [
                '[[good:parchment|Parchment]]',

                'Civilians, Workers (not Scouts), Soldiers; you can set an experience limit for Workers and Soldiers',
              ],
              ["[[good:potion_berserker|Berserker's Brew]]", 'Soldiers who fight hand to hand'],
              ['[[good:potion_agility|Blur Potion]]', 'Soldiers who fight hand to hand'],
              ['[[good:greek_fire|Greek Fire]]', 'Archers and Crossbowmen'],
              ['[[good:poison|Poison]]', 'Soldiers'],
              ['[[good:desert_cloak|Desert Cloak]]', 'Soldiers'],
              ['[[good:beer|Beer]]', 'Civilians, Workers (never Soldiers)'],
              [
                "Amulet: Wanderer's, Strength, Defence, Precision, Wind",

                'Civilians, Workers, Soldiers',
              ],
              [
                'School graduates assigned to workshops automatically',

                '[[building:school|School]] graduate',
              ],
              [
                'Master course at school (Byzantines)',

                'worker with little experience: [[article:trades|Professions and School]]',
              ],
              ['Extractors move their flag automatically', '[[job:collector|Extractor]] with a flag'],
              ['Found families', 'homeless Woman, Woman with a dwelling, family that moved out'],
            ],
          },
        },
        {
          list: [
            'At the start of a game only "Replace wooden ones" is on.',
            'Where the table names Civilians, Workers and Soldiers, the buttons of those names choose who receives the good. Civilians are men with no trade. With all three off, the switch is off.',
            'When you turn a switch off, settlers keep what they already have.',
            'If a switch is off while its good lies in store and someone lacks it, a notice reminds you. It reminds you of the flag switch once an Extractor runs out by his flag.',
            'A good your nation does not make is not in the list until your stores hold some.',
            '"Remember" at the top of the window keeps these settings for your next games. Of the counters only ∞ stays, and a good the window does not show stays as it was remembered.',
          ],
        },
        {
          h: 'Births',
        },
        {
          list: [
            'Daughters are born first, then sons. That is why the daughters counter has no ∞, or sons would never be born.',
            'At a counter of 3, at most 3 couples wait for a child at once.',
          ],
        },
        {
          h: 'Families',
        },
        {
          list: [
            'With "Found families" on, a homeless adult [[job:woman|Woman]] moves into the nearest dwelling with a free place she can walk to.',
            'A Woman with a dwelling gets the "Marry" order once a man is free. The Assistant doesn\'t marry off a homeless Woman.',
            'A family that had to move out for lack of [[good:furniture|Furniture]] moves into a free place too, a furnished one included: [[article:family|Family and Home]].',
          ],
        },
        {
          h: 'The Barracks draft',
        },
        {
          list: [
            'Only an unmarried adult Civilian with no job and nothing to do goes to the Barracks. The Assistant never pulls anyone off work.',
            'The Sword fighters, Spearmen or Archers counter first arms an unarmed soldier, if a weapon is in his reach. He then gathers at the nearest Barracks.',
            "Such a counter drafts a new recruit only while a store in the Barracks' reach holds a weapon of that kind for him. A recruit whose weapon has run out goes over to another counter whose weapon he can fetch.",
          ],
        },
        {
          table: {
            head: ['What stops the draft', 'What to do'],
            rows: [
              ['No finished [[building:barracks|Barracks]]', 'Finish the Barracks.'],
              ['No free Civilian', 'Send someone to the Barracks by hand.'],
              [
                'An unarmed soldier is waiting for a weapon of this kind',
                "Deliver the weapon. Until then he holds the new recruit's place.",
              ],
              [
                "No weapon of this kind in a store in the Barracks' reach",
                'Make the weapon or bring it closer.',
              ],
            ],
            foot: 'A recruit on his way to the Barracks already counts toward the counter.',
          },
        },
        {
          h: 'Handing out',
        },
        {
          list: [
            "The Assistant doesn't equip women, children or [[article:heroes|heroes]]. A tower crew gets only [[good:mead|Mead]], [[good:spice|Spices]] and [[good:greek_fire|Greek Fire]] from it.",
            "The Assistant doesn't hand out stock below the [[article:hauling|storage minimum]].",
            'With Food on, a soldier carries one piece. Turn on "A second piece" under it and he carries two. He fetches [[good:food_simple|Food]] before Mead or Spices, and later replaces what he ate.',
            "Whoever carries a Wanderer's Amulet gets no Food, Mead or Spices, and one with a Nourishing potion gets no Food. A man who already has a [[good:potion_heal_small|Small Healing Potion]] is not sent for a [[good:potion_heal_big|big one]].",
            'The Assistant only fills empty slots and swaps nothing for something better. Tools are the exception: with "Replace wooden ones" it sends a worker holding a Wooden Tool for an Iron one. It also hands out iron [[article:tools|tools]] before wooden ones.',
            "Only soldiers get [[good:potion_berserker|Berserker's Brew]], the [[good:potion_agility|Blur Potion]], [[good:greek_fire|Greek Fire]], [[good:poison|Poison]], [[good:javelin|Javelins]], [[good:throwing_axe|Throwing Axes]] and the [[good:desert_cloak|Desert Cloak]]. Under the switch you set the order of their weapons: while the stock is short, those with an earlier weapon go first, and nobody with a crossed-out weapon gets one.",
            'A weapon your nation does not make, such as a looted [[good:crossbow|Crossbow]], shows in the weapon lines only once you have one, and stands last.',
          ],
        },
        {
          h: 'Graduates',
        },
        {
          list: [
            'A graduate goes to a free post in his profession. He takes a finished workshop before one still being built. Among them he prefers one where nobody of his profession works yet, then one making the product he studied, and then the nearest.',
            "With no free post he waits at the School. The Assistant doesn't place [[job:collector|Extractors]], [[job:hunter|Hunters]], [[job:fisher|Fishermen]] or soldiers.",
          ],
        },
        {
          p: 'How Extractors move their own flag: [[article:work-flag|Work flag]].',
        },
        {
          p: 'The "Subjects" window shows how many settlers lack a dwelling, a job, tools, shoes, parchment, a partner, children or weapons. Pick a thing in the "Choose an item" list to see who could use it but has none ("Without") or who carries it ("Has").',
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
      name: 'Potions and Amulets',
      lead: "A settler drinks potions on the spot without stopping what he's doing. For Mead he stops on his way, as he would to eat. Mead restores nothing: it slows the drop of Energy and Stamina, so he still has to eat and sleep. Amulets never wear out.",
      blocks: [
        {
          h: 'Potions',
        },
        {
          table: {
            head: ['Potion', 'Sips', 'Per sip', 'Drinks when'],
            rows: [
              [
                '[[good:mead|Mead]]',
                '{{draught.meadUses}}',
                'Energy and Stamina drop {{draught.meadReliefPct}}% slower for {{draught.meadReliefTime}}',
                'Energy or Stamina drops to {{draught.meadDrinkPct}}% and no earlier sip still works',
              ],
              [
                '[[good:beer|Beer]]',
                '{{draught.beerUses}}',
                "Social Motivation doesn't fall for {{draught.beerHold}}",
                'Social Motivation drops to {{need.companyDrinkPct}}%',
              ],
              [
                '[[good:potion_food_small|Small]] / [[good:potion_food_big|Large Nourishing Potion]]',
                '{{draught.foodPotionUses}} / {{draught.foodPotionBigUses}}',
                '+{{draught.foodPotionPct}}% Energy',
                'Energy drops to {{need.drivePct}}%',
              ],
              [
                '[[good:potion_stamina_small|Small]] / [[good:potion_stamina_big|Large Stamina Potion]]',
                '{{draught.staminaPotionUses}} / {{draught.staminaPotionBigUses}}',
                '+{{draught.staminaPotionPct}}% Stamina',
                'Stamina drops to {{need.drivePct}}%',
              ],
            ],
            num: [1],
            foot: 'Nobody brews Nourishing or Stamina Potions any more: they are found on maps or come by trade or as tribute. Healing Potions: [[article:health|Health and Healing]].',
          },
        },
        {
          p: 'Only the Franks brew [[good:beer|Beer]], in the [[building:work_brewery|Brewery]] or [[building:work_brewery_01|Brewery 2]], from [[good:wheat|Wheat]] and [[good:water|Water]]. It is carried like Mead. A sip does not raise Social Motivation, it only stops its fall for a time. Soldiers drink no Beer, as their Social Motivation never falls.',
        },
        {
          p: 'Saracens and Egyptians have [[good:spice|Spices]] instead of Mead. Their [[job:dryer|Dryer]] makes them in the [[building:work_drying_house|Drying House]] from [[good:honey|Honey]] and [[good:herb|Herbs]]. A unit holds {{spice.uses}} pinches, one for each meal: [[article:food|Food]]. Any nation can carry Spices it obtains.',
        },
        {
          h: "A soldier's food",
        },
        {
          list: [
            'A soldier can carry Food in his bag. Send him for it with an order in his panel or turn on Food in the [[article:assistant|Assistant]].',
            'When his Energy drops to {{need.drivePct}}% he stops and eats a piece where he stands: +{{draught.foodPct}}% Energy, as much as a [[article:food|meal away from home]].',
            "A soldier's Food, Mead and [[good:spice|Spices]] are packed together as [[good:provisions|Provisions]] and take one slot. They hold {{draught.provisionsMeals}} pieces of Food, one Mead and one Spices. A single one of these already shows as Provisions.",
            'A soldier carries one Provisions at most. What does not fit takes ordinary slots.',
            'Each thing in the Provisions is used up by itself. A soldier replaces what ran out even with a full bag.',
            'Point at the Provisions in his panel to see what is left. Hold Alt and the card stays, so you can point at each thing in it.',
            'A hungry soldier with a [[good:candy|Cake]] no more than {{draught.cakeWalk}} hexes away goes to eat it and keeps his Food for the march. A tower garrison and a soldier with an enemy near eat from the bag.',
            'When a soldier takes another profession, he leaves the Food on the ground, as only soldiers carry it. He keeps the Mead and Spices he has room for.',
            'When he dies or puts down Provisions of several things, each of them lies on the ground by itself. A lone thing goes back to the store. Opened ones stay opened, and nearly empty ones are lost.',
          ],
        },
        {
          h: 'Amulets',
        },
        {
          table: {
            head: ['Amulet', 'Effect', 'When'],
            rows: [
              [
                '[[good:amulet_food|Nourishing Amulet]]',
                '+{{amulet.needPct}}% Energy',
                'each time Energy drops to {{need.drivePct}}%',
              ],
              [
                '[[good:amulet_stamina|Amulet of Stamina]]',
                '+{{amulet.needPct}}% Stamina',
                'each time Stamina drops to {{need.drivePct}}%',
              ],
              [
                "[[good:amulet_wanderer|Wanderer's Amulet]]",
                'Energy and Stamina do not drop, at work, walking and barefoot too',
                'all the time',
              ],
              [
                '[[good:amulet_strength|Amulet of Strength]]',
                'damage dealt ×{{amulet.strengthFactor}}',
                'every blow',
              ],
              [
                '[[good:amulet_crithit|Amulet of Precision]]',
                '{{amulet.critChancePct}}% chance of damage ×{{amulet.critFactor}}',
                'every blow',
              ],
              [
                '[[good:amulet_fire|Amulet of Fire]]',
                'extra damage, and the one hit may catch fire',
                'every blow',
              ],
              [
                '[[good:amulet_frost|Amulet of Frost]]',
                'slows the one hit, and further blows freeze him',
                'every blow',
              ],
              [
                '[[good:amulet_thunder|Amulet of Thunder]]',
                'extra damage and a chance of lightning that holds the one hit for {{thunder.holdSeconds}} s',
                'every blow',
              ],
              [
                '[[good:amulet_defense|Amulet of Defence]]',
                'damage taken ×{{amulet.defenseFactor}}',
                'every blow taken',
              ],
              [
                '[[good:amulet_speed|Wind Amulet]]',
                'step shorter by {{step.amuletSaved}} s, step penalties only {{step.amuletPenaltyPct}}%',
                'every step',
              ],
            ],
            foot: 'The mint does not strike the Amulets of Fire, Frost and Thunder, and no longer strikes the Nourishing Amulet or the Amulet of Stamina: they are found on maps or come by trade or as tribute.',
          },
        },
        {
          h: 'Several amulets at once',
        },
        {
          list: [
            'A second copy of the same amulet does nothing.',
            'Different amulets work together: Strength and Precision give ×{{amulet.comboFactor}} on a lucky roll.',
            'A critical blow can stun whom it hits for {{amulet.stunSeconds}} s and ends whatever he was doing then, a swing included. The chance is {{amulet.stunBasePct}}% plus the percent of health the blow took. Vehicles are not affected.',
            'With a Nourishing Amulet a settler never goes to eat, and with an Amulet of Stamina he never goes to sleep.',
            "With a Wanderer's Amulet a settler drinks no Mead.",
          ],
        },
        {
          h: 'Desert Cloak',
        },
        {
          list: [
            'The [[good:desert_cloak|Desert Cloak]] is carried in the bag like an amulet. Whoever does not walk, work or fight for {{cloak.seconds}} s is hidden: enemies and wild animals do not see or attack him. Eating and sleeping do not matter.',
            'A step, work and every blow, struck or taken, give him away at once. Then the {{cloak.seconds}} s start anew.',
            "Somebody on the next hex sees him, and so does that player's whole side. Once they leave, the cloak hides him again. His own side and its allies always see him, only fainter.",
            'A player can spot him, as the air wavers very faintly where he stands. Soldiers do not notice it, and the minimap does not show it.',
            'The first blow, shot or throw from hiding deals ×{{cloak.ambushFactor}} damage. The next such blow comes only once he has hidden again.',
            'A bow has to be drawn while he is still hidden. A sword, a spear, a [[good:javelin|Javelin]] or a [[good:throwing_axe|Throwing Axe]] may strike up to {{cloak.ambushSeconds}} s after he comes out, and until then a fighter with a hand-to-hand weapon walks {{cloak.rushPct}}% faster.',
            'A critical hit of the [[good:amulet_crithit|Amulet of Precision]] does not raise the damage from hiding further, but it can still stun, as the Throwing Axe does.',
            'A hidden soldier set to Defence or Attack does not run at the enemy from afar. With a sword or a spear he waits until somebody comes within {{cloak.springs}} hexes, with a bow until somebody is in range. A blow on one of his own nearby brings him out at once.',
            "Only the Saracen [[job:sewer|Tailor]] makes it, from {{cloak.wool}} [[good:wool|Wool]] in the [[building:work_tailor_02|Tailor's Workshop 3]]. He needs {{cloak.works}} works in his trade, as many as building that workshop asks.",
            'The Saracens can also buy it at the [[article:bazaar|Bazaar]]. Every nation can wear one it got hold of.',
            'The [[article:assistant|Assistant]] gives it only to soldiers, bowmen first. You change the order of weapons under the switch.',
          ],
        },
        {
          h: 'Poison',
        },
        {
          p: "[[good:poison|Poison]] takes a bag slot like potions and amulets and is good for {{poison.uses}} poisoned blows. Only the Egyptian [[job:druid|Druid]] brews it, in the [[building:work_druid_01|Alchemist's Hut 2]] or [[building:work_druid_02|3]], from [[good:water|Water]], [[good:mushroom|Mushrooms]], [[good:herb|Herbs]] and [[good:crockery|Crockery]]. Every nation can carry Poison it has got hold of.",
        },
        {
          list: [
            "A blow or an arrow that wounds a person or an animal poisons it: over {{poison.seconds}} s it loses {{poison.pct}}% of that blow's damage again. The victim can die of it.",
            'Each further blow adds its poison, and all of it then works over {{poison.seconds}} s anew.',
            'While poison is at work, a [[good:potion_heal_big|Healing Potion]] and a [[good:balm_heal|Healing Balm]] heal the victim {{poison.healingLostPct}}% less.',
            'Poison adds less damage than the [[good:amulet_strength|Amulet of Strength]], and it comes late. When the enemy dies at once, the rest of it is lost.',
            'An arrow uses up its poison when it is shot, so a miss wastes it.',
            'Poison does nothing to buildings, stockades and vehicles.',
          ],
        },
        {
          h: "Berserker's Brew",
        },
        {
          p: "[[good:potion_berserker|Berserker's Brew]] takes a bag slot like potions and amulets and has {{brew.uses}} sips. Only Vikings brew it, in the [[building:work_druid_01|Alchemist's Hut 2]].",
        },
        {
          list: [
            'Only someone who fights hand to hand drinks it, never a bowman. A hero may carry it too.',
            'He drinks a sip by himself, on the spot, the moment a blow of his does damage or one lands on him.',
            'A sip starts a rage of {{brew.rageSeconds}} s: he strikes {{brew.attackPct}}% faster, walks {{brew.walkPct}}% faster and takes {{brew.takenPct}}% less damage from every blow.',
            'After the rage he is weakened for {{brew.spentSeconds}} s: he strikes {{brew.spentAttackPct}}% and walks {{brew.spentWalkPct}}% slower than normal. He does not drink then. Taking up a bow or a crossbow ends the rage at once.',
            'If he deals or takes a blow in the last {{brew.renewSeconds}} s of a rage and has a sip left, he drinks it. The rage then lasts a full {{brew.rageSeconds}} s longer, with no weakness in between.',
            'A raging body glows red. A weakened one looks dimmed.',
          ],
        },
        {
          h: 'Blur Potion',
        },
        {
          p: "The [[good:potion_agility|Blur Potion]] takes a bag slot like other potions and amulets and has {{agility.uses}} sips. Druids of every nation brew it in the [[building:work_druid_01|Alchemist's Hut 2]], the Egyptian ones also in [[building:work_druid_02|3]], from the same ingredients as the Healing Potion.",
        },
        {
          list: [
            'Whoever carries it drinks a sip by himself as an arrow is about to wound him. He may already dodge that arrow, even a deadly one. Archers and crossbowmen never drink it. A hero may carry it.',
            "For {{agility.seconds}} s after the sip every arrow about to hit him, from any side, has a {{agility.dodgePct}}% chance to stick in the ground at his feet instead of wounding him. The short sword's shield works apart from it and is tried first.",
            'For the first {{agility.hasteSeconds}} s after the sip he walks up to {{agility.walkPct}}% faster.',
            'He dodges only arrows and bolts. Blows in a hand-to-hand fight, thrown Javelins and Throwing Axes and catapult stones land as always.',
            'When the effect ends, the next arrow about to wound him takes the next sip.',
          ],
        },
        {
          h: 'Greek Fire',
        },
        {
          p: "[[good:greek_fire|Greek Fire]] takes a bag slot like potions and amulets and is good for {{greekFire.uses}} shots. Only the Byzantines make it, in the [[building:work_druid_01|Alchemist's Hut 2]], from [[good:mushroom|Mushrooms]], [[good:crockery|Crockery]] and [[good:wood|Wood]]. Every nation can carry Greek Fire it has got hold of.",
        },
        {
          list: [
            'A bowman or crossbowman who carries it shoots burning arrows. They deal {{greekFire.bodyPct}}% more damage to people and {{greekFire.structurePct}}% more to buildings, stockades and vehicles.',
            'They can also set what they hit alight.',
            'If the target dies before the arrow leaves the bow, the shot does not count.',
            'The Byzantines build the [[building:catapult_byzantine|Byzantine Catapult]] instead of the ordinary one. It costs {{catapultByzantine.greekFire}} Greek Fire more, shoots burning stones and drives faster.',
          ],
        },
        {
          h: 'Setting alight',
        },
        {
          table: {
            head: [
              'Chance to set alight',
              '[[good:amulet_fire|Amulet of Fire]]',
              '[[good:greek_fire|Greek Fire]]',
              '[[building:catapult_byzantine|Byzantine Catapult]]',
            ],
            rows: [
              [
                'No armour, tunic, leather, animals',
                '{{fire.amuletBare}}%',
                '{{fire.jarBare}}%',
                '{{fire.stoneBare}}%',
              ],
              ['Chain and plate', '{{fire.amuletMetal}}%', '{{fire.jarMetal}}%', '{{fire.stoneMetal}}%'],
              [
                'Building and vehicle',
                '{{fire.amuletStructure}}%',
                '{{fire.jarStructure}}%',
                '{{fire.stoneStructure}}%',
              ],
            ],
          },
        },
        {
          table: {
            head: ['Health it takes', 'Small fire', 'Big fire'],
            rows: [
              [
                'Person and animal',
                '{{fire.small}} in {{fire.smallSeconds}} s',
                '{{fire.big}} in {{fire.bigSeconds}} s',
              ],
              [
                'Vehicle',
                '{{fire.vehicleSmall}} in {{fire.vehicleSmallSeconds}} s',
                '{{fire.vehicleBig}} in {{fire.vehicleBigSeconds}} s',
              ],
              [
                'Building',
                '{{fire.houseSmall}} in {{fire.houseSmallSeconds}} s',
                '{{fire.houseBig}} in {{fire.houseBigSeconds}} s',
              ],
            ],
          },
        },
        {
          list: [
            'A heavy blow sets alight more often. One that takes {{fire.doublesPct}}% of the health doubles the chance.',
            'People and animals catch the big fire the more often, the more health the blow took, buildings and vehicles the more damaged they are.',
            'Only one fire burns at a time. Stockades and gates do not burn.',
          ],
        },
        {
          h: 'Who wears what',
        },
        {
          table: {
            head: ['Who', 'What he carries'],
            rows: [
              ['Adult man', '{{amulet.slots}} slots for potions and amulets, in any profession.'],
              ['Soldier', 'Also Food and [[good:provisions|Provisions]] in those slots.'],
              ['Woman, child', 'Nothing.'],
            ],
            foot: 'What a hero carries: [[article:heroes|Heroes]].',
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

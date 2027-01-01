import type { ArticleGroup } from '../article.js';

export const EXPERIENCE: ArticleGroup = {
  group: 'Experience',
  items: [
    {
      id: 'exp-work',
      name: 'Work Experience',
      lead: "Experience grows for the whole profession: a Smith's swords count toward his chain mail too. Gathering is the exception, each material on its own: 100% on wood does nothing for quarrystone.",
      blocks: [
        {
          h: 'What experience gives you',
        },
        {
          figure: {
            id: 'exp-curve',
            caption: 'The first pieces teach the most, then less and less, up to 100%',
          },
        },
        {
          data: 'experience',
        },
        {
          p: 'The table counts ordinary works, a reaped field for example. The first work teaches {{exp.firstWorkTimes}} times as much as the last. The table further down shows how many works other labour is worth. Every percent counts: what is left over from one piece goes toward the next.',
        },
        {
          h: 'What full experience gives',
        },
        {
          table: {
            head: ['Trade', 'At 100%'],
            rows: [
              ['[[job:collector|Extractor]], [[job:builder|Builder]]', 'Works twice as fast'],
              ['[[good:mushroom|Mushrooms]]', 'A second mushroom from every picking'],
              [
                '[[job:fisher|Fisherman]]',
                'Casts twice as fast and lands a second fish once in {{exp.secondFishIn}} catches',
              ],
              ['[[job:farmer|Farmer]], [[job:herb_mush_guy|Herbalist]]', 'A double harvest from every field'],
              ['Workshops, slaughter', '+{{exp.masteryBonusUnits}} pieces from every cycle'],
              ['[[job:hunter|Hunter]]', '{{wild.skillCadaver}}% more from a kill'],
              ['[[job:carrier|Carrier]]', '{{haul.pair}} pieces at once on every trip'],
              [
                '[[job:trader|Merchant]]',
                '{{haul.pair}} pieces at once between his cart and your building, and always {{haul.pair}} deals at once at a Bazaar',
              ],
              ['[[job:scout|Scout]]', 'Sees {{vision.scoutFull}} hexes instead of {{vision.scout}}'],
              [
                '[[job:priest|Priest]]',
                'Blesses {{blessing.radiusFull}} hexes around instead of {{blessing.radius}} and gives {{blessing.healthFull}} health a second instead of {{blessing.health}}',
              ],
            ],
            foot: 'Half the experience gives half of that, e.g. a double harvest from every other field. Experience together with tools: [[article:tools|Tools]]. Building: [[article:construction|Building, Upgrades and Repairs]].',
          },
        },
        {
          p: 'The second [[good:mushroom|Mushroom]] drops on the ground, and the second fish lies on the shore. The [[job:collector|Extractor]] and the Fisherman carry off the first and come back for the second, unless someone else picks it up. The shoal loses only one fish.',
        },
        {
          p: 'When you select one of your settlers you see his profession star. It appears once his best skill in the profession reaches {{star.step}}% and grows every {{star.step}}% up to {{star.full}}%.',
        },
        {
          p: 'The [[tribe:2|Franks]] learn {{nation.frank.workshopLessonPct}}% faster in workshops. The work that brings others to 100% brings them to {{nation.frank.workshopMaxPct}}% and a bonus of +{{nation.frank.workshopMaxBonusUnits}} units from each cycle. They earn the experience for new trades like everyone else.',
          when: 'nation.frank.workshopMaxPct',
        },
        {
          h: 'How much work it takes',
        },
        {
          table: {
            head: ['Work', 'Counted per', 'To half ({{exp.quotedPct}}%)', 'To 100%'],
            rows: [
              ['Wood', 'minute of work', '{{exp.wood.minutesQuoted}}', '{{exp.wood.minutesFull}}'],
              [
                'Clay, quarrystone, iron, gold',
                'minute of work',
                '{{exp.craft.minutesQuoted}}',
                '{{exp.craft.minutesFull}}',
              ],
              ['Fishing', 'minute of work', '{{exp.fish.minutesQuoted}}', '{{exp.fish.minutesFull}}'],
              [
                'Workshop',
                'ware made of one ingredient',
                '{{exp.workshop.repeatsQuoted}}',
                '{{exp.workshop.repeatsFull}}',
              ],
              [
                "Scouting, a Merchant's route",
                'minute of walking',
                '{{exp.walk.minutesQuoted}}',
                '{{exp.walk.minutesFull}}',
              ],
              [
                'Herbs, wheat, hunting',
                'field reaped, piece from a carcass',
                '{{exp.field.repeatsQuoted}}',
                '{{exp.field.repeatsFull}}',
              ],
              ['Mushrooms', 'mushroom', '{{exp.pick.repeatsQuoted}}', '{{exp.pick.repeatsFull}}'],
              [
                'Building, repairs',
                'hammer stroke',
                '{{exp.build.repeatsQuoted}}',
                '{{exp.build.repeatsFull}}',
              ],
              ['Carrying', 'delivery', '{{exp.haul.repeatsQuoted}}', '{{exp.haul.repeatsFull}}'],
            ],
            num: [2, 3],
            foot: 'A minute of work: the strokes or casts, with {{exp.carrySeconds}} s added for every piece carried home. In the settler panel, on the Experience tab, each skill has its own row: its percent, and in the tooltip what it gives.',
          },
        },
        {
          p: 'In a workshop every ware teaches as much as one ordinary work, and each ingredient past the first adds {{exp.furtherInputPct}}% of a work. [[good:water|Water]] and [[good:honey|Honey]] add {{exp.selfFilledPct}}% each. A [[good:sword_long|Longsword]] of three ingredients therefore teaches twice as much as [[good:flour|Flour]] of one. The [[job:baker|Baker]] learns more slowly: a ware counts as {{exp.bakerPct}}% for him, and as {{exp.brewerPct}}% for the [[job:brewer|Brewer]]. The [[job:breeder|Stock Farmer]] learns more slowly too, at {{exp.breederPct}}%: a slaughtered animal counts as a ware of one ingredient, a bred one by what it took. A vehicle teaches with every hammer swing.',
        },
        {
          p: 'Gathering wood, clay, quarrystone and ores, and fishing, teach by the time the work takes. Skill and a better tool make a piece faster, so it teaches less, but a minute of work teaches the same. A [[job:builder|Builder]] learns from every stroke, and a piece of a road or a stockade teaches him as much as equally long work on a building.',
        },
        {
          p: 'A new profession opens through experience in another one, or in gathering through one material: Agriculture opens the [[job:miller|Miller]], and Extraction - Wood the [[job:joiner|Carpenter]]. Every piece counts the same toward a requirement, however long its work takes. The requirements are in [[article:trades|Professions and School]]. Experience stays through a change of profession.',
        },
        {
          h: 'Parchment',
        },
        {
          list: [
            "A [[good:parchment|Parchment]] in the bag makes every work of its bearer's trade and every fight count ×{{parchment.factor}}. The coin drill and the [[building:school|School]] stay as they are. On vehicles it raises only the efficiency, and requirements count as usual.",
            'It wears by what it has taught, not by time: it adds as much as {{parchment.works}} ordinary works give, which usually lasts for half an hour to more than an hour of work. In fights it adds about {{parchment.fight}} points. Once work can give a man no more experience, the Parchment serves him as a tool weaker than the Wooden one and adds to the one he holds: +{{parchment.pieces}} of a piece from every workshop cycle, one more piece of [[good:wheat|Wheat]] from {{parchment.fieldPct}}% of the fields, and strokes, casts and building faster by {{parchment.pacePct}}% of the pace of bare hands. It wears then as it does while teaching. Where a tool gives nothing, as with mushrooms or hauling, the Parchment gives nothing either and does not wear. A second Parchment in the same bag waits until the first is used up.',
            "The [[job:sewer|Tailor]] makes it from {{parchment.leather}} [[good:leather|Leather]] in the [[building:work_tailor_00|Tailor's Workshop 1]] already, without any experience, just like [[good:shoes|Shoes]]. Every nation makes it. The Parchment switch of the Assistant hands it to civilians, soldiers and workers other than [[job:scout|Scouts]]. The experience limit under the switch is {{assistant.experienceLimit}}% at first, so everyone it still helps gets it. A lower one passes over the workers and soldiers who have reached it.",
          ],
        },
        {
          h: 'How the other trades learn',
        },
        {
          list: [
            '[[job:carrier|Carriers]] learn from every delivery, and {{exp.carrierTrader}} deliveries open the [[job:trader|Merchant]].',
            'Scouts learn from walking and from the signposts they put up, at most one a minute of walking. Merchants learn from walking their route, whatever they trade there, and at a Bazaar from every deal.',
            '[[job:priest|Priests]] learn from blessing, from the Oil they bring to their Temple and from offerings. An experienced one gets more grace from an offering, and in the [[building:work_pyramid|Pyramid of Set]] more of the [[good:wrath_of_set|Wrath of Set]] out of the same Oil.',
            '[[job:woman|Women]] and children gain no experience.',
            'Planting, watering, the [[building:school|School]] and training in the [[building:barracks|Barracks]] give no experience. The coin drill gives combat experience: [[article:exp-combat|Combat Experience]]. The Master course at the Byzantine School makes a trade quicker to learn: [[article:trades|Professions and School]].',
          ],
        },
      ],
      see: ['article:tools', 'article:trades', 'article:exp-combat', 'article:construction'],
    },
    {
      id: 'exp-combat',
      name: 'Combat Experience',
      lead: 'Every person has one combat experience, from 0 to {{combat.fightCapPoints}} points, shared by every weapon.',
      blocks: [
        {
          h: 'What experience gives you',
        },
        {
          p: 'At {{combat.fightCapPoints}} points a melee blow deals {{combat.fightDealtPct}}% more damage, and every blow or arrow that hits the fighter deals {{combat.fightTakenPct}}% less. Both grow evenly with each point.',
        },
        {
          table: {
            head: ['Points', 'Melee dealt', 'A {{combat.sampleBlow}} blow becomes', 'Taken'],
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
            foot: 'Nothing grows past {{combat.fightCapPoints}} points.',
          },
        },
        {
          p: 'The bonus to damage dealt applies to melee blows against people, animals and buildings. It does not apply to [[article:walls|stockades]] and [[article:vehicles|vehicles]], or to arrows and the [[article:catapult|catapult]]. For an archer experience buys accuracy and less damage taken, not stronger arrows.',
        },
        {
          h: 'With amulets',
        },
        {
          p: 'The [[good:amulet_strength|Amulet of Strength]] adds its bonus to the experience bonus: with full experience a melee blow comes out at ×{{combat.fightStrengthFactor}}. The [[good:amulet_defense|Amulet of Defence]] multiplies with experience: with full experience the fighter takes ×{{combat.fightDefenseFactor}} damage. Amulets: [[article:draughts|Potions and Amulets]].',
        },
        {
          p: 'Without experience an archer hits with {{aim.basePct}}% of shots, and from {{aim.noSpreadPoints}} points every shot lands on target. The [[article:catapult|Catapult]] counts its own hits. Details: [[article:aim|Hitting and Shooting]].',
        },
        {
          h: 'How to gain it',
        },
        {
          list: [
            'Fighting: a melee blow that deals damage gives {{combat.fightMeleePerSecond}} point for every second of its swing, a shot {{combat.fightShotPerSecond}} point for every second of the draw. A slow weapon earns as fast as a quick one, and a bow earns less per second. The Viking Shortsword and the Egyptian spears swing faster, but each of their blows still pays for a full swing, so they earn faster.',
            'Blows and shots on buildings, [[article:walls|stockades]] and [[article:vehicles|vehicles]] give {{combat.fightStructurePct}}% of that.',
            'Animals teach only up to {{exp.animalFightPoints}} points, through blows and shots at them and through the wounds they give. Past that only fighting people counts.',
            "Taking blows: whoever wounds a person, a man, a beast, a tower or a catapult, he gets {{combat.fightTakenPerSecond}} point for every second of that attacker's blow.",
            'Coin drill: a soldier, armed or not, pays one [[good:coin|Coin]] for {{coinDrill.termSeconds}} s in your [[building:barracks|Barracks]] and gets {{coinDrill.points}} points when the term ends. Select the soldiers and right-click your own Barracks.',
          ],
        },
        {
          p: 'The more points, the slower battle adds them: at {{combat.fightGainSamplePoints}} points blows and shots, dealt and taken, give {{combat.fightGainSamplePct}}% of their points, and just short of a full counter {{combat.fightGainAtFullPct}}%. The coin drill always gives its full {{coinDrill.points}} points.',
        },
        {
          p: 'With a [[good:parchment|Parchment]] in the bag fighting gives ×{{parchment.factor}} points until the Parchment is used up: it adds about {{parchment.fight}}. The coin drill stays as it is.',
        },
        {
          p: '[[tribe:1|Vikings]] gain combat points ×{{nation.viking.fightXpFactor}}.',
          when: 'nation.viking.fightXpFactor',
        },
        {
          p: '[[tribe:3|Byzantines]] gain combat points only ×{{nation.byzantine.fightXpFactor}}, but drill in the Barracks up to {{nation.byzantine.drillLimit}} points.',
          when: 'nation.byzantine.drillLimit',
        },
        {
          p: 'Drill gives a Byzantine soldier {{nation.byzantine.coinPoints}} points a coin.',
          when: 'nation.byzantine.coinPoints',
        },
        {
          p: "Fists and every weapon count alike, and [[job:hunter|Hunter's]] shots count too. Experience stays after a change of weapon or profession. A soldier with {{coinDrill.limit}} points or more no longer drills and earns the rest in battle. A drill cut short by a fight or a new order gives the coin back and no points. Only as many soldiers go as the Barracks has free coins, the nearest first; the rest stay where they are.",
        },
        {
          p: "In the settler panel this is the Fighting row: its share of the full counter as a percent, and in its tooltip the bonuses: more damage dealt with a melee weapon or bare hands, the accuracy with a bow, and how much less damage he takes. Fighting doesn't raise a hero's experience, unless the mission turns it on.",
        },
        {
          p: 'Better weapons are unlocked by making them, not by fighting. The weapon card gives the requirement, e.g. [[good:sword_long|Longsword]]. Who carries which weapon: [[article:equip|Equipping Soldiers]].',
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
      name: 'Professions and School',
      lead: 'A discovered profession stays with the whole settlement, even if the settler who discovered it dies.',
      blocks: [
        {
          p: 'The lobby setting "Profession development: All unlocked from start" removes the requirements for civilian professions and products. Map bans stay. Only the [[building:barracks|Barracks]] turns a Civilian into a soldier, under either setting; a soldier, or a settler who once was one, takes any soldier profession without requirements.',
        },
        {
          h: 'What opens a profession',
        },
        {
          data: 'jobs',
        },
        {
          p: 'A requirement with two skills counts their sum. [[job:builder|Builder]], Extractor, [[job:farmer|Farmer]], [[job:hunter|Hunter]], [[job:fisher|Fisherman]], [[job:carrier|Carrier]] and [[job:scout|Scout]] are open from the start.',
        },
        {
          p: 'Products are discovered the same way, e.g. [[good:furniture|Furniture]] needs Carpentry: {{exp.furnitureNeed}} times.',
        },
        {
          p: 'A settler who meets the requirement can take up the profession at once. Everyone else has to take a course at the [[building:school|School]] or earn the same requirement through work.',
        },
        {
          h: 'School and Barracks',
        },
        {
          table: {
            head: ['Trait', 'School', 'Barracks'],
            rows: [
              ['Places', '{{school.seats}}', '{{barracks.seats}}'],
              ['Teaches', 'a civilian profession or product', 'the Soldier profession'],
              ['Time', 'see table below', '{{barracks.drillSeconds}} s'],
              ['Who', 'adult man', 'adult man'],
              [
                'After the course',
                'new profession, waits at the School for a post',
                'unarmed Soldier, old profession stays known',
              ],
            ],
            foot: 'When the places are full, the next pupils wait at the door.',
          },
        },
        {
          list: [
            'A pupil who leaves to eat or sleep keeps his progress. Calling him off the course wipes it.',
            'A pupil sent to a School under construction brings materials and waits until it is built.',
            'A finished course is permanent, even after a change of profession.',
            'A course also teaches what lies on the way, if the settlement has discovered it: the professions before it and the goods of the same profession that take no more work. After a course in [[good:armor_plate|Plate Armour]] a Blacksmith also makes the [[good:sword_long|Longsword]], but not the other way round. The more work a good requires, the longer its course. The School discovers nothing itself and gives no experience.',
          ],
        },
        {
          h: 'The Byzantine School',
        },
        {
          p: 'Whoever takes the Master course learns his profession ×{{practice.factor}} from then on. Only the Byzantine School holds it. Select a worker, right-click the School and pick "Master course". The course is free.',
        },
        {
          list: [
            'The course takes about {{practice.courseSeconds}} s and is taken once in each profession. His workplace waits for the worker.',
            'Only experience grows faster. Discoveries count every piece made, as without the course. With a [[good:parchment|Parchment]] in the bag learning goes ×{{practice.withParchment}}.',
            'Whoever already has 100% in every skill of his profession that he has worked at gains nothing from the course. There is none for soldiers.',
            'The Assistant switch "Master course at school" sends only those who make goods in a building, be it a workshop, a Farm or a Herb Hut, and have less than {{practice.belowPct}}% experience in their profession. Those idle for {{practice.idleSeconds}} s go first, and at most {{practice.atOnce}} working ones are away at a time. {{practice.seatsKeptFree}} School place stays free for your own orders. Extractors, Carriers and the others you can send yourself.',
            'With the switch on, whoever has just learned one of these professions at the School stays for the Master course at once, unless orders of yours wait for him.',
          ],
        },
        {
          h: 'Course length',
        },
        {
          p: 'A course teaches a profession together with one of its products. The time covers both parts, also for a pupil who already has the profession.',
        },
        {
          table: {
            head: ['Courses', 'Time'],
            rows: [
              ['profession with a basic product', '{{course.tradeSeconds}} s'],
              [
                '[[job:collector|Extractor]] with [[good:iron|Iron]] or [[good:gold|Gold]]',
                '{{course.oreSeconds}} s',
              ],
              [
                '[[good:armor_leather|Leather Armour]], [[good:spear_iron|Iron Spear]], [[good:sword_long|Longsword]], [[good:javelin|Javelin]], [[good:throwing_axe|Throwing axe]]',
                '{{course.shortSeconds}} s',
              ],
              ['profession with most other products', '{{course.commonSeconds}} s'],
              [
                '[[good:potion_heal_big|Healing Potion]], [[good:crockery|Crockery]], [[good:armor_chain|Chain Mail]], [[good:armor_plate|Plate Armour]]',
                '{{course.healSeconds}} s',
              ],
              [
                '[[good:handcart|Handcart]], [[good:crossbow|Crossbow]], amulets',
                '{{course.handcartSeconds}} s',
              ],
              ['[[good:oxcart|Ox Cart]], [[good:caravan|Caravan]]', '{{course.oxcartSeconds}} s'],
              [
                '[[good:ship_small|Ship]], [[good:ship_big|Big Ship]], [[good:catapult|Catapult]]',
                '{{course.shipSeconds}} s',
              ],
            ],
            num: [1],
          },
        },
        {
          h: 'Profession and workplace',
        },
        {
          p: 'After "Change profession" a settler loses his workplace and won\'t get a new one on his own. The exception is graduates, once you switch on their toggle in the [[article:assistant|Assistant]].',
        },
        {
          table: {
            head: ['Profession', 'Building', 'Without a building'],
            rows: [
              ['[[job:builder|Builder]]', 'not needed', 'Goes to construction sites on his own.'],
              ['[[job:scout|Scout]]', 'not needed', 'Follows orders.'],
              ['[[job:trader|Merchant]]', 'not needed', 'Drives his own [[article:trade|route]].'],
              ['[[job:civilian|Civilian]]', 'not needed', 'Does not work, waits for a post.'],
              [
                '[[job:collector|Extractor]], [[job:hunter|Hunter]], [[job:fisher|Fisherman]]',
                'optional',
                'Works from a [[article:work-flag|work flag]] planted at his feet when he takes the profession.',
              ],
              ['[[job:farmer|Farmer]], [[job:herb_mush_guy|Herbalist]]', 'required', 'Tends no field.'],
              ['[[job:carrier|Carrier]]', 'required', 'Carries nothing.'],
              ['Other civilian professions', 'required', 'Stands idle.'],
            ],
          },
        },
        {
          list: [
            'Right-click a building ("Work here") to change profession and get the workplace at once.',
            'A settler whose profession the building employs keeps it and takes that post, also an Extractor, Hunter or Fisherman.',
            "An Extractor, Hunter or Fisherman who meets the requirement of the building's craft becomes its craftsman instead.",
            "A settler who doesn't meet the requirement for that profession takes a free Carrier post in the building, if there is one.",
            'A soldier only takes a post in his own profession.',
            '"Remove work place" and demolishing the building don\'t take the profession away.',
            'Women, children and heroes never get a profession.',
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

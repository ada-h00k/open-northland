import type { ArticleGroup } from '../article.js';

export const WORLD: ArticleGroup = {
  group: 'World',
  items: [
    {
      id: 'goals',
      name: 'Mission Goals and Game End',
      lead: "You lose when you have no adult man left. A hero counts, women, Cyra and children don't.",
      blocks: [
        {
          h: 'How a map ends',
        },
        {
          table: {
            head: ['Map', 'Victory', 'Defeat'],
            rows: [
              [
                'Multiplayer map, solo play included',
                'Map goals, see the table below',
                'No adult man, or a defeat announced by the mission',
              ],
              ['Story mission', 'Announced by the mission', 'Announced by the mission, or no adult man'],
              ['Map with no mission', 'Last one standing', 'No adult man'],
              [
                'Ranked game',
                "The map's goal, or defeating the opponent",
                "No adult man, or the opponent's victory",
              ],
            ],
          },
        },
        {
          h: 'Multiplayer map goals',
        },
        {
          table: {
            head: ['Goal', 'What counts', 'Result'],
            rows: [
              [
                'Goods',
                "Stock in buildings. Ground piles, ship holds and goods in hand don't count",
                'Victory once you have every required amount',
              ],
              [
                '"Inhabitants"',
                "All the player's people, children included",
                'Victory at the required number',
              ],
              [
                '"Soldiers"',
                'Adult men in a soldier profession, no heroes',
                'Victory at the required number',
              ],
              [
                'Mission announcement',
                "The mission announces the player's victory or defeat",
                'Victory or defeat',
              ],
              [
                'Last one standing',
                'At least one player is out and all the others are friendly to each other: [[article:diplomacy|Diplomacy]]',
                'Victory for everyone left',
              ],
            ],
            foot: 'The game shows progress on goods, "Inhabitants" and "Soldiers" as current/required. Last one standing applies only when the map has no goods or people goals and the mission announces no win. A player the mission declares defeated is out.',
          },
        },
        {
          list: [
            'For the first {{match.graceSeconds}} s of play, having no men does not mean defeat.',
            'The result is settled once and for good. A winner stays a winner even if he loses his people later.',
            "One player's victory doesn't end the game for the others, except in a ranked game: [[article:ranked|Ranked Games]].",
            'In a network game you can surrender from the game menu. Your tribe is defeated as if its last man had died, and you watch the rest of the game. A ranked game ends right then.',
          ],
        },
        {
          h: "What's left of a defeated player",
        },
        {
          p: "On a multiplayer map the defeated player's buildings, vehicles and signposts vanish, his people on land turn into wild chickens and his animals go wild. In story missions and on maps with no mission only vehicles vanish, and the computer stops playing.",
        },
        {
          h: 'The summary after the match',
        },
        {
          p: 'When the match ends, the result window shows every player: a chart over the whole game and a table of Points, the peak, people, losses, kills and buildings. Hover the chart to read every player at that minute, and click a row to hide or show its line. Save snapshot downloads a picture of the summary. In a ranked game the same window has the ranked points and places of both players.',
        },
        {
          list: [
            'Military: living soldiers, weighed by their weapons, armour and experience, plus the enemy soldiers they killed and the enemy buildings they razed.',
            'Economy: what the settlement produced over the last {{match.scoreEconomyMinutes}} minutes, each good by the work that goes into it.',
            'Settlement: adults, children, standing buildings (worth more with their posts filled) and discovered technologies.',
          ],
        },
        {
          p: "Points decide nothing: only the map's goals decide who wins. Ranked points are counted separately.",
        },
      ],
      see: ['article:ranked', 'article:diplomacy', 'article:family', 'article:heroes'],
    },
    {
      id: 'vehicles',
      name: 'Vehicles and Ships',
      lead: 'A vehicle with no commander goes nowhere. A Ship carries more people, a Big Ship more goods.',
      blocks: [
        {
          p: "Each vehicle's card gives its hold, passenger places, health and cost: [[vehicle:handcart|Handcart]], [[vehicle:oxcart|Ox Cart]], [[vehicle:caravan|Caravan]], [[vehicle:ship_small|Ship]], [[vehicle:ship_big|Big Ship]], [[vehicle:catapult|Catapult]]. Which workshop makes what is on the cards of [[building:work_joinery_02|Carpenter's Shop 3]] and [[building:work_joinery_03|4]].",
        },
        {
          table: {
            head: ['Vehicle', 'Who boards'],
            rows: [
              [
                '[[good:handcart|Handcart]], [[good:oxcart|Ox Cart]], [[good:caravan|Caravan]]',
                '[[job:carrier|Carrier]], [[job:trader|Merchant]]',
              ],
              ['[[good:ship_small|Ship]], [[good:ship_big|Big Ship]]', 'any adult'],
              ['[[good:catapult|Catapult]]', 'up to {{catapult.crew}} soldiers or heroes'],
            ],
          },
        },
        {
          list: [
            'The passenger count on the card does not include the commander. The first one assigned becomes commander, and when he leaves the next passenger takes over.',
            'The [[job:joiner|Carpenter]] puts a vehicle up on a site next to the workshop, and a ship on water within the workshop\'s reach. With no such water, the build window warns "No ship water in reach".',
            'Whoever boards loses his workplace. Only a Carrier with a workplace and a Merchant pull the cart themselves and keep their work.',
            'The commander and any adult man aboard load the goods, but soldiers, heroes, [[job:scout|Scouts]] and [[job:druid|Druids]] only when they are in command. With nobody to load you get "No carrier".',
          ],
        },
        {
          h: 'Which cart to choose',
        },
        {
          list: [
            'The [[good:handcart|Handcart]] suits short routes, the [[good:oxcart|Ox Cart]] long ones: it carries {{haul.oxcart}} pieces and hardly slows down when loaded.',
            "The Saracens also build the [[good:caravan|Caravan]], a camel with a pack saddle, for the price of an Ox Cart. It carries {{haul.caravan}} pieces, and on roads and plain ground even a full load doesn't slow it down.",
            'Give [[job:carrier|Carriers]] Handcarts: on short runs between buildings they move more goods in the same time.',
            'Give [[job:trader|Merchants]] Ox Carts: on long trade routes they carry more. Where the line lies: [[article:trade|Trade]].',
          ],
        },
        {
          h: 'Speed with a load',
        },
        {
          table: {
            head: ['Vehicle', 'Road: empty', 'Road: full'],
            rows: [
              ['[[good:handcart|Handcart]]', '{{pace.cartRoad}}', '{{pace.handcartRoadFull}}'],
              ['[[good:oxcart|Ox Cart]]', '{{pace.cartRoad}}', '{{pace.oxcartRoadFull}}'],
              ['[[good:caravan|Caravan]] (Saracens)', '{{pace.cartRoad}}', '{{pace.caravanRoadFull}}'],
              ['[[good:catapult|Catapult]]', '{{pace.catapultRoad}}', '-'],
            ],
            num: [1, 2],
            foot: 'Hexes per second. Full means {{haul.handcart}} pieces on the Handcart, {{haul.oxcart}} on the Ox Cart and {{haul.caravan}} on the Caravan. Over land: the table below. Picking a cart for a route: [[article:trade|Trade]].',
          },
        },
        {
          h: 'How much a load slows a cart',
        },
        {
          table: {
            head: [
              'Load',
              'Handcart: speed loss',
              'Handcart: hexes/s on land',
              'Ox Cart: speed loss',
              'Ox Cart: hexes/s on land',
            ],
            rows: [
              [
                '{{vehicle.fill.0}}%',
                '{{vehicle.handcartLoss.0}}%',
                '{{pace.handcartLand.0}}',
                '{{vehicle.oxcartLoss.0}}%',
                '{{pace.oxcartLand.0}}',
              ],
              [
                '{{vehicle.fill.25}}%',
                '{{vehicle.handcartLoss.25}}%',
                '{{pace.handcartLand.25}}',
                '{{vehicle.oxcartLoss.25}}%',
                '{{pace.oxcartLand.25}}',
              ],
              [
                '{{vehicle.fill.50}}%',
                '{{vehicle.handcartLoss.50}}%',
                '{{pace.handcartLand.50}}',
                '{{vehicle.oxcartLoss.50}}%',
                '{{pace.oxcartLand.50}}',
              ],
              [
                '{{vehicle.fill.75}}%',
                '{{vehicle.handcartLoss.75}}%',
                '{{pace.handcartLand.75}}',
                '{{vehicle.oxcartLoss.75}}%',
                '{{pace.oxcartLand.75}}',
              ],
              [
                '{{vehicle.fill.100}}%',
                '{{vehicle.handcartLoss.100}}%',
                '{{pace.handcartLand.100}}',
                '{{vehicle.oxcartLoss.100}}%',
                '{{pace.oxcartLand.100}}',
              ],
            ],
            num: [0, 1, 2, 3, 4],
            foot: "Load is the share of the cart's hold in use. The loss grows evenly with the load: a full Handcart goes {{vehicle.handcartLoss.100}}% slower, a half-full one {{vehicle.handcartLoss.50}}%. A full Ox Cart loses {{vehicle.oxcartLoss.100}}%. For comparison: a settler in shoes walks {{pace.walkerLand}} hexes/s on land (a step every {{step.landBrief}} s).",
          },
        },
        {
          list: [
            "That's how a cart with a commander moves. Shoes change nothing here.",
            'A Carrier or Merchant pulling a cart himself goes at his own pace, faster in shoes. The load slows him by the same percentage: a shod Merchant with a full Handcart takes {{step.traderFullCart}} s per step on land.',
            'A [[good:catapult|Catapult]] moves over land at {{pace.catapultLand}} hexes/s.',
            "A loaded Ship doesn't slow down and sails about {{pace.ship}} hexes/s.",
          ],
        },
        {
          h: 'An Ox for the Ox Cart',
        },
        {
          p: 'A finished Ox Cart waits for its draught animal and takes the nearest adult [[good:cattle|Ox]] from the same landmass. Every Cattle Farm keeps {{draught.kept}} adult Oxen for itself and the same number stays from a herd with no farm, so the Ox Cart only gets an Ox beyond that number. A [[good:caravan|Caravan]] waits for a [[good:camels|Camel]] in the same way. A [[good:goats|Goat]] pulls nothing.',
        },
        {
          h: 'Ships',
        },
        {
          table: {
            head: ['Ship', 'Vehicle places', 'Vehicles'],
            rows: [
              ['[[good:ship_small|Ship]]', '{{vehicle.shipSlots}}', 'Handcart, Ox Cart, Caravan, Catapult'],
              ['[[good:ship_big|Big Ship]]', '{{vehicle.bigShipSlots}}', 'Handcart, Ox Cart, Caravan'],
            ],
            num: [1],
          },
        },
        {
          list: [
            "A vehicle goes aboard if its crew fits on the ship. A ship pinned to a Merchant's route takes no vehicle.",
            '"Moor": pick a shore and the ship stops {{vehicle.mooringDistance}} hexes from it. No harbour needed.',
            'Nobody boards or leaves at sea.',
            'Ctrl/Cmd + right-click moors and lands everyone but the commander, so the ship can sail off at once. Alt + right-click moors and lands everyone.',
          ],
        },
        {
          h: 'Hold',
        },
        {
          list: [
            '"target" is the number of pieces you want in the hold. Targets can\'t sum past capacity.',
            '"by the carrier": a Carrier pulls the cart and picks the load himself on each trip. You can\'t set targets then.',
            'Whoever loads carries {{haul.carry}} piece at a time, an Egyptian Carrier {{haul.egyptCarry}} pieces of one good. He looks for goods within {{vehicle.cargoSearch}} hexes of the cart first, then anywhere the signposts reach.',
            'The good must lie on the same landmass as the cart or ship. Nobody takes food from dwellings.',
            'When you lower a target, the surplus goes to the nearest Warehouse or Headquarters with room, within {{vehicle.cargoSearch}} hexes of the cart. With none, it lands on the ground.',
          ],
        },
        {
          h: 'Ships in battle',
        },
        {
          list: [
            'Up to {{deck.archers}} soldiers with a bow shoot from the deck of a [[vehicle:ship_small|Ship]], the one that carries a Catapult, at enemies you can see. Enemy ships come first. A Big Ship has no archers on deck.',
            "The Vikings' Ship is the drakkar: it sails {{drakkar.fasterPct}}% faster, has {{drakkar.healthPct}}% more health, seats {{drakkar.seats}} passengers instead of {{ship.seats}}, and up to {{drakkar.archers}} archers shoot from its deck.",
            'From the deck a bow reaches {{deck.rangeLoss}} hexes less than ashore, waits {{deck.slowerPct}}% longer between shots and scatters wider: [[article:aim|Hitting and Shooting]].',
            'A Catapult stone takes {{ship.stoneFactor}} times as much from a ship as from another vehicle.',
            'Below {{ship.firePct}}% health a ship burns and loses {{ship.fireLoss}} health a second until it sinks. Builders mend a moored ship like a building, and the fire goes out once it is back at {{ship.firePct}}%.',
          ],
        },
        {
          h: 'Losing a vehicle',
        },
        {
          table: {
            head: ['Vehicle', 'Crew aboard', 'Carried vehicle', 'Cargo'],
            rows: [
              [
                'Cart, [[good:catapult|Catapult]]',
                'Gets off beside it',
                '-',
                'Scattered within {{vehicle.spill}} hexes',
              ],
              ['Ship moored', 'Gets off on the shore', 'Stops on the shore', 'Lost'],
              ['Ship at sea', 'Sinks', 'Sinks with its crew', 'Lost'],
            ],
            foot: 'While the vehicle holds, nobody can hit the crew inside it.',
          },
        },
      ],
      see: ['article:hauling', 'article:trade', 'article:catapult', 'article:livestock', 'good:handcart'],
    },
    {
      id: 'diplomacy',
      name: 'Diplomacy',
      lead: 'Attitude runs one way: yours to them and theirs to you are two separate settings.',
      blocks: [
        {
          h: 'What attitude does',
        },
        {
          table: {
            head: ['Effect', 'Hostile', 'Neutral', 'Friendly'],
            rows: [
              ['You attack their people and buildings', 'yes', 'no', 'no'],
              ['[[job:scout|Scouts]] take their livestock', 'yes', 'no', 'no'],
              ['[[job:trader|Merchant]] trade at their buildings with offers', 'no', 'no', 'yes, both sides'],
              ['Shared map view', 'no', 'no', 'yes, both sides'],
              ['Shared "Last one standing" victory', 'no', 'no', 'yes, both sides'],
            ],
            foot: 'A shared view also needs "Shared allied map" in the match settings and mutual contact on the map.',
          },
        },
        {
          h: 'What changes attitude',
        },
        {
          table: {
            head: ['Event', 'Result'],
            rows: [
              ['Map start', 'The map sets attitudes. Where it gives none, you start neutral'],
              ['Someone attacks you', 'Your attitude to him turns hostile by itself'],
              ['You set hostile toward a neutral computer', 'The computer turns hostile too'],
              ['Neutral computer on an island map', 'Turns hostile to players by itself'],
              [
                'You lower your attitude to a friendly computer',
                'The computer lowers its own too, to your level',
              ],
              ['Hostile computer', 'Never makes peace on its own'],
              ['Mission', 'Can change attitude, also after a paid tribute'],
              ['"Attitude set by the scenario"', "You can't change it in the Diplomacy window"],
            ],
          },
        },
        {
          h: 'Peace time',
        },
        {
          list: [
            'You set "Peace time" before the game; in a ranked game the server sets it. Players under it can\'t fight each other.',
            "You can't send people or build within {{peace.keepOut}} hexes of that player's building, unless the spot lies closer to your own building.",
            'Warnings come {{peace.noticeFirstMinutes}} min and {{peace.noticeLastMinutes}} min before the end.',
          ],
        },
        {
          h: 'First contact',
        },
        {
          p: 'Under fog, a tribe enters the Diplomacy window when you see one of its people, buildings or vehicles, or when it attacks you. After that it stays there for good.',
        },
        {
          h: 'Tributes',
        },
        {
          p: 'Only a mission demands a tribute. "Pay" in the Diplomacy window takes the goods at once, nobody carries them, and "Storage minimum" doesn\'t protect them.',
        },
        {
          p: "The goods come from [[building:headquarters|Headquarters]], Warehouses and workshops, from a workshop only its own products. Dwellings, towers, the [[building:barracks|Barracks]], the [[building:school|School]] and ground piles don't pay.",
        },
      ],
      see: ['article:trade', 'article:fog', 'article:walls'],
    },
    {
      id: 'fog',
      name: 'Fog and Vision',
      lead: 'The Scout sees {{vision.scout}} hexes, Headquarters {{vision.headquarters}}. A construction site sees nothing.',
      blocks: [
        {
          h: 'Map modes',
        },
        {
          table: {
            head: ['Setting', 'Start', 'Terrain out of sight'],
            rows: [
              ['Revealed', 'everything visible', 'no fog'],
              ['Classic', 'black map', 'once revealed, stays visible'],
              ['Classic + Fog of war', 'black map', 'grey terrain, no people or animals'],
              ['Recon', 'grey terrain, no people or animals', 'once revealed, stays visible'],
              [
                'Recon + Fog of war',
                'grey terrain, no people or animals',
                'grey terrain, no people or animals',
              ],
            ],
          },
        },
        {
          p: "Grey terrain shows buildings, goods, resources and vehicles as they were when you last saw them. People and animals don't show there.",
        },
        {
          h: 'Vision range',
        },
        {
          figure: {
            id: 'vision',
            caption: 'Vision range',
          },
        },
        {
          table: {
            head: ['Who', 'Range, hexes'],
            rows: [
              ['[[job:scout|Scout]]', '{{vision.scout}}'],
              ['[[building:headquarters|Headquarters]]', '{{vision.headquarters}}'],
              ['Hero', '{{vision.hero}}'],
              ['[[good:ship_small|Ship]], [[good:ship_big|Big Ship]]', '{{vision.ship}}'],
              ['Soldier', '{{vision.soldier}}'],
              ['Any other building', '{{vision.building}}'],
              [
                '[[good:handcart|Handcart]], [[good:oxcart|Ox Cart]], [[good:caravan|Caravan]]',
                '{{vision.cart}}',
              ],
              ['[[good:catapult|Catapult]]', '{{vision.siege}}'],
              ['Other adults, your animals', '{{vision.adult}}'],
              ['Child', '{{vision.child}}'],
              ['Construction site', '0'],
            ],
            num: [1],
            foot: 'Stockades, roads and signposts reveal nothing. Soldiers and [[job:hunter|Hunters]] find targets in fog too, but a [[good:catapult|Catapult]] fires on its own only at what it can see.',
          },
        },
        {
          p: 'A Saracen [[job:scout|Scout]] sees {{nation.saracen.scoutSight}} hexes: [[tribe:4|Saracens]].',
          when: 'nation.saracen.scoutSight',
        },
      ],
      see: ['article:scout', 'article:stances', 'article:catapult', 'article:diplomacy', 'job:scout'],
    },
    {
      id: 'scout',
      name: 'Scout',
      lead: 'A Scout has no workplace and does nothing without an order.',
      blocks: [
        {
          p: "He places [[article:roads|signposts]] with no material and claims wild Oxen and Sheep, and with the Saracens Goats and Camels too, when he walks past them: [[article:livestock|Livestock]]. He can walk the whole map, signposts don't limit him.",
        },
        {
          h: '"Explore"',
        },
        {
          list: [
            'He uncovers land wider and wider around the spot you point at.',
            "He won't leave his landmass. Only a [[article:vehicles|ship]] can take him to another.",
            'He skips narrow strips along shores and map edges, so small patches may stay unexplored.',
          ],
        },
        {
          h: 'When he finishes',
        },
        {
          table: {
            head: ['Event', 'Result'],
            rows: [
              ['Nothing left to explore', 'Notice "Land explored", the Scout waits'],
              [
                'More than {{explore.maxFailedLegs}} times in a row he failed to get there',
                'The rest counts as unreachable, "Land explored"',
              ],
              ['New order or change of profession', 'Exploring stops'],
              ['Shift order', 'Carried out after exploring ends'],
            ],
          },
        },
      ],
      see: ['article:roads', 'article:livestock', 'article:fog', 'job:scout'],
    },
    {
      id: 'wildlife',
      name: 'Wild Animals and Hunting',
      lead: 'An aggressive herd rushes people within {{wild.aggro}} hexes of where it grazes. It chases at most {{wild.giveUp}} hexes, then turns back.',
      blocks: [
        {
          p: "An animal's card in the Encyclopedia gives its health, herd size and whether it can be tamed.",
        },
        {
          h: 'Aggression',
        },
        {
          table: {
            head: ['Group', 'Animals', 'Behaviour'],
            rows: [
              ['Aggressive', 'Wolf, Lion, Lioness, Polar Bear', 'Attack on their own'],
              [
                'Fight back when struck',
                'Bear, Elephant',
                'Dangerous for {{wild.angrySeconds}} s from the last blow. An attack in progress lasts until the target dies or hides',
              ],
              ['Skittish', 'The rest', 'A struck leader flees up to {{wild.flight}} hexes, the herd follows'],
            ],
            foot: 'The Ibex neither attacks nor flees.',
          },
        },
        {
          list: [
            'When you strike an animal, others of its species within {{wild.kinAlarm}} hexes react too.',
            "Animals don't attack buildings or vehicles.",
          ],
        },
        {
          h: 'Herd growth',
        },
        {
          p: 'Only about 1 herd in {{wild.breedingShare}} grows. Such a herd gains 1 adult every {{wild.growthMinutes}} min, if it has at least 2 animals and fewer than "Herd" on the animal card says.',
        },
        {
          h: 'What a Hunter hunts',
        },
        {
          list: [
            'The hunting ground reaches {{flag.hunter}} hexes from the work flag or workplace. In a chase the Hunter goes at most {{wild.huntChase}} hexes past it.',
            'He goes for the weakest animal first, even if it is far away.',
            "The Hunter's shot takes {{wild.hunterShot}} health from an animal and reaches from {{hunterBow.min}} to {{hunterBow.max}} hexes.",
            "He won't hunt an adult Ibex on his own, but he will hunt its young.",
            "He doesn't hunt animals that belong to someone, or those on another landmass.",
            'On an animal card, "Hunter: on his own" is game he hunts by himself, and "on orders" is game he attacks only when you order it.',
          ],
        },
        {
          h: 'Kill',
        },
        {
          p: 'What an adult animal leaves is on its card. A young one killed by a Hunter gives half of that, a young Horse just 1 [[good:leather|Leather]]. A young one killed by anyone else leaves nothing.',
        },
        {
          p: "An experienced Hunter takes more from his kill, {{wild.skillCadaver}}% more at full experience. At the [[building:work_hunter_hut|Hunter's Hut]] he tracks faster instead, and gets more when he dresses the animal, as a craftsman does.",
        },
        {
          p: 'A Frankish Hunter gets {{nation.frank.cadaverPct}}% more pieces from every kill, rounded down: [[tribe:2|Franks]].',
          when: 'nation.frank.cadaverPct',
        },
        { h: "Hunter's Hut", when: 'hut.hunters' },
        {
          p: "The Franks build the [[building:work_hunter_hut|Hunter's Hut]]. Its Hunters track down game themselves, never run out of it, and dress it on the spot: [[article:hunter-hut|Hunter's Hut]].",
          when: 'hut.hunters',
        },
      ],
      see: ['article:damage', 'article:gathering', 'article:livestock', 'job:hunter'],
    },
    {
      id: 'hunter-hut',
      name: "Hunter's Hut",
      lead: "The Franks' Hunters track down game for the hut themselves, and it never runs out. You need neither a wild herd nor a Cattle Farm.",
      blocks: [
        {
          p: "Only the [[tribe:2|Franks]] build the [[building:work_hunter_hut|Hunter's Hut]]. Up to {{hut.hunters}} [[job:hunter|Hunters]] and a [[job:carrier|Carrier]] work there. Each Hunter tracks on his own account.",
        },
        { h: 'From trail to meat' },
        {
          steps: [
            'The Hunter goes out past the settlement, {{hut.near}}-{{hut.far}} hexes from the door of the hut. There he sets a snare (about {{hut.snareSeconds}} s) or looks round for tracks (about {{hut.trackSeconds}} s). Chance decides, but in time he does about as many of each.',
            'Then he goes on to the next spot. Each such sign brings him closer to an animal, and his window shows how many percent he has tracked. The only Hunter, far from buildings, needs about {{hut.signsNovice}} signs at first and about {{hut.signsMaster}} as a master.',
            'When he gets there, an animal shows up nearby, usually within {{hut.gameFar}} hexes of the last sign. The Hunter goes after it, and your other Hunters leave it to him.',
            'He carries the kill to the hut whole. Even a small animal counts as a whole piece of [[good:game|Game]].',
            'In the hut he dresses it himself into {{hut.meat}} [[good:meat|Meat]] and {{hut.leather}} [[good:leather|Leather]], and the Carrier takes them to a store.',
          ],
        },
        { h: 'What he does first' },
        {
          list: [
            'First he dresses the game waiting in the hut. Then he hunts wild animals within {{flag.hunter}} hexes of the hut. He looks for trails only when there is nothing to hunt.',
            'An order, a blow, an alarm, hunger or fatigue takes him off a sign. What he has tracked so far is kept, unless he changes his trade.',
            'He needs no [[article:roads|signposts]].',
          ],
        },
        { h: 'Snares and tracks on the ground' },
        {
          list: [
            'A snare lies where the Hunter set it, tracks a few hexes off, the way he was looking.',
            'They go once they have led him to an animal, and after {{hut.signMinutes}} min at the latest. That takes nothing off his progress.',
            'You can build over them.',
          ],
        },
        { h: 'Where to build the hut' },
        {
          table: {
            head: ['Nearest building', 'What a sign is worth'],
            rows: [
              ['{{hut.wild}} hexes or more', '100%'],
              ['{{hut.halfGap}} hexes', '{{hut.halfSign}}%'],
              ['Right beside it', '{{hut.townSign}}%'],
            ],
            num: [1],
            foot: "Every player's buildings count.",
          },
        },
        {
          list: [
            'The edge of the settlement is best. Once houses grow round the hut, the Hunters walk farther, up to {{hut.outermost}} hexes from the door, and track longer. Only when there is no room there either do they look for trails between the houses.',
            'A Hunter does not track where he would have to go a long way round, as across a river with a distant ford.',
            'The game shows up away from buildings. With nothing but houses around, the Hunter goes after it out of the settlement.',
            'It also depends on the country: goats in the desert, goats and deer in the mountains, deer on meadows and snow.',
            'The status "Nowhere to look for trails" means there is no open ground round the hut, or no way to it. A work flag farther from the buildings helps.',
          ],
        },
        { h: 'Work flag' },
        {
          p: 'You can give a Hunter a [[article:work-flag|work flag]]. He then tracks around it, within {{hut.flagNear}} hexes if he can. He still carries his kill to the hut, so the farther the flag, the less often he brings one. A flag in the middle of the settlement works too, but signs are worth less there.',
        },
        { h: 'How many Hunters' },
        {
          p: 'All your huts share the game. Each further Hunter adds less of it, and from the {{hut.pastLast}}th on nothing is added.',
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
          list: [
            "An experienced Hunter's sign is worth up to {{hut.skill}}% more, so he comes upon an animal sooner.",
            'When he dresses it, experience and a tool give him more pieces, as they do a craftsman in a workshop.',
            'The bigger kill the Franks take from a hunt does not change what dressing gives in the hut.',
          ],
        },
        { h: 'Full shelves' },
        {
          list: [
            'The hut holds {{hut.bodies}} Game and {{hut.shelf}} each of Meat and Leather.',
            'When it runs out of room for the Meat or the Leather, the Hunters carry it to a store themselves.',
            'If no store has room for one of the two either, its surplus is lost and the hunt goes on. When there is no room left for both, the Hunters stop.',
          ],
        },
      ],
      see: [
        'building:work_hunter_hut',
        'job:hunter',
        'article:wildlife',
        'article:work-flag',
        'article:exp-work',
      ],
    },
    {
      id: 'livestock',
      name: 'Livestock',
      lead: 'The Stock Farmer breeds animals only when he has exactly {{livestock.pair}} adults of a species. He slaughters a third one first.',
      blocks: [
        {
          figure: {
            id: 'livestock-cycle',
            caption: 'The breeding cycle',
          },
        },
        {
          h: 'Where to get animals',
        },
        {
          table: {
            head: ['Who', 'What he does', 'Range, hexes'],
            rows: [
              [
                '[[job:scout|Scout]]',
                'Walking past, he claims wild Oxen and Sheep, with the Saracens Goats and Camels too, and the animals of an enemy. Those a little further away scatter',
                'claim {{livestock.captureRange}}, scatter {{livestock.scatterRange}}',
              ],
              [
                '[[job:breeder|Stock Farmer]]',
                'Brings your nearest animal from outside a farm to the Cattle Farm. When he lacks a pair, he also takes the surplus from another of your farms',
                'same landmass',
              ],
            ],
            foot: 'A Scout standing still claims nothing.',
          },
        },
        {
          h: 'Slaughter',
        },
        {
          table: {
            head: ['Animal', 'Slaughter gives'],
            rows: [
              [
                '[[good:sheep|Sheep]]',
                '{{livestock.sheepWool}} [[good:wool|Wool]], {{livestock.sheepMeat}} [[good:meat|Meat]]',
              ],
              [
                '[[good:cattle|Ox]]',
                '{{livestock.cattleLeather}} [[good:leather|Leather]], {{livestock.cattleMeat}} [[good:meat|Meat]]',
              ],
              [
                '[[good:goats|Goat]] (Saracens)',
                '{{livestock.goatsLeather}} [[good:leather|Leather]], {{livestock.goatsMeat}} [[good:meat|Meat]]',
              ],
              [
                '[[good:camels|Camel]] (Saracens)',
                '{{livestock.camelsLeather}} [[good:leather|Leather]], {{livestock.camelsMeat}} [[good:meat|Meat]]',
              ],
            ],
            foot: "You pick the species in the Stock Farmer's production. What a young animal costs and takes, and how many goods the farm holds, is on the [[building:work_animal_farm|Cattle Farm]] card.",
          },
        },
        {
          list: [
            'A [[building:work_animal_farm|Cattle Farm]] holds {{livestock.farmHerd}} animals in total, counting every species and young on the way (a Saracen one {{livestock.mixedHerd}}).',
            "Young take {{livestock.growMinutes}} min to grow and don't count toward the pair until then.",
          ],
        },
        {
          h: 'Saracens',
        },
        {
          p: 'The Saracens have the best farm. It holds {{livestock.mixedHerd}} animals in total and up to {{livestock.farmHerd}} of one species. One feeding by their [[job:breeder|Stock Farmer]] can give young to several species that have a pair: besides the one fed, the second has a {{livestock.alongSecond}}% chance, the third {{livestock.alongThird}}% and the fourth {{livestock.alongFourth}}%. So a third species adds less output than the second, and a fourth less still. Only their [[job:scout|Scout]] claims [[good:goats|Goats]] and [[good:camels|Camels]]. A Saracen Stock Farmer first slaughters the surplus in every herd, largest first, and then feeds. A new Saracen Stock Farmer starts on every species, and a species switched off in his production does not breed.',
        },
        {
          h: 'Cattle Farm status',
        },
        {
          table: {
            head: ['Message', 'Meaning'],
            rows: [
              ['"No animals"', 'Not a single animal, you need a Scout'],
              ['"Only one animal"', 'You need a second one'],
              ['"Young growing up"', 'Breeding resumes once a pair is grown'],
              ['"Herd full"', 'The Stock Farmer waits for the young to grow up'],
            ],
          },
        },
      ],
      see: ['article:vehicles', 'article:wildlife', 'article:food', 'building:work_animal_farm'],
    },
    {
      id: 'religion',
      name: 'Religion and the Temple',
      lead: "Religion drops only when making weapons and armour. At 0% a craftsman doesn't make weapons or armour.",
      blocks: [
        {
          h: 'What each item costs in Religion',
        },
        {
          table: {
            head: [
              'Profession',
              'Costs {{piety.lowPct}}% Religion per piece',
              'Costs {{piety.highPct}}% Religion per piece',
            ],
            rows: [
              [
                '[[job:armorer|Armourer]]',
                '[[good:bow_short|Short Bow]], [[good:spear_wooden|Wooden Spear]]',
                '[[good:bow_long|Longbow]], [[good:crossbow|Crossbow]]',
              ],
              [
                '[[job:smith|Blacksmith]]',
                '[[good:spear_iron|Iron Spear]], [[good:sword_short|Shortsword]]',
                '[[good:sword_long|Longsword]], [[good:armor_chain|Chain Mail]], [[good:armor_plate|Plate Armour]]',
              ],
              [
                '[[job:sewer|Tailor]]',
                '[[good:armor_wool|Tunic]], [[good:armor_leather|Leather Armour]]',
                '-',
              ],
            ],
            foot: 'The same in every tribe. Other products of these professions cost no Religion.',
          },
        },
        {
          list: [
            'Below {{need.drivePct}}% the Armourer, Blacksmith and Tailor go to pray on their own. When they have nowhere to go, you get "Wants to pray" at {{need.criticalPct}}%.',
            'They finish an item already started, even at 0%.',
          ],
        },
        {
          h: 'Where to pray',
        },
        {
          table: {
            head: ['Place', 'Condition'],
            rows: [
              [
                'Dwelling',
                'When a holy fire burns in it, a settler goes home first. Each time he steps into his dwelling, to eat, to sleep or for anything else, his Religion fills to 100% at once, without praying',
              ],
              [
                '[[building:work_temple|Temple]], [[building:headquarters|Headquarters]]',
                'Only finished and yours',
              ],
            ],
            foot: 'A prayer in a Temple or Headquarters takes {{pray.seconds}} s and gives +{{pray.pct}}% Religion.',
          },
        },
        {
          h: 'Holy fire',
        },
        {
          p: 'You can light it in Dwelling 3 and up. 1 [[good:holy_oil|Oil]] lasts {{oil.burnTime}}, a full stock in the dwelling {{oil.fullBurnTime}}. The fire burns even when nobody comes home, and stepping in costs no Oil.',
        },
        {
          h: "The Priests' blessing",
        },
        {
          p: '{{blessing.priests}} [[job:priest|Priests]] and a [[job:carrier|Carrier]] work in the Temple. A Priest takes [[good:holy_oil|Oil]] and walks up to the soldiers. While the Priest kneels among them their health rises, and that of the civilians standing nearby too. He passes by people in a fight, in buildings and aboard ships.',
        },
        {
          table: {
            head: ['Effect', 'Value'],
            rows: [
              [
                'Range',
                'A Priest looks for soldiers up to {{blessing.range}} hexes from the Temple and blesses everyone in a circle of {{blessing.radius}} hexes',
              ],
              ['Health', '+{{blessing.health}} per second, up to {{blessing.ceiling}}'],
              [
                'Religion',
                '+{{blessing.pietyPct}}% per second while the bar is at {{need.satedPct}}% or less',
              ],
              ['For whom', 'Your people and your [[article:diplomacy|allies]], children only health'],
              [
                'Oil',
                '1 gives {{blessing.oilHealth}} health. A full Temple store ({{blessing.oilUnits}}) is enough for about {{blessing.army}} healthy soldiers',
              ],
            ],
            foot: 'Health above {{health.human}} stays until wounds take it.',
          },
        },
        {
          p: "The Temple's own Priests and Carrier bring its Oil, and a [[job:trader|Merchant]] can bring it too. A new Temple starts with the Oil of its building cost. You can put the fire out in the Temple panel: the Priests then take no Oil until you light it again. An experienced [[job:druid|Druid]] can become a Priest, and the first Priest unlocks the Temple.",
        },
        {
          h: 'Byzantine rites',
        },
        {
          p: "The Priests of a Byzantine Temple offer up [[good:coin|Coins]], which they and the Carrier bring, and gather grace. Each Coin gives {{nation.byzantine.graceCoin}} grace, and the store, one for all your Temples, holds {{nation.byzantine.graceMax}}. In each Priest's own panel, under Production, you choose whether he blesses soldiers or gathers grace. Set to do both, he blesses first. Grace pays for the rites, which you hold whenever you like with the buttons under Actions. A glow surrounds the people they work on.",
        },
        {
          table: {
            head: ['Rite', 'Effect'],
            rows: [
              [
                'Divine Care',
                'For {{nation.byzantine.careTime}}, each of your soldiers and heroes on the map can survive one deadly blow. It leaves him with {{nation.byzantine.carePct}}% health',
              ],
              [
                'Golden Age',
                'For {{nation.byzantine.ageTime}}, workshops give {{nation.byzantine.agePct}}% of their basic output more from the same materials. Coins are the exception',
              ],
              [
                'Cost of Divine Care',
                '{{nation.byzantine.careCost20}} with 20 people in the settlement, {{nation.byzantine.careCost100}} with 100, {{nation.byzantine.careCost300}} with 300',
              ],
              [
                'Cost of the Golden Age',
                '{{nation.byzantine.ageCost20}} with 20 people in the settlement, {{nation.byzantine.ageCost100}} with 100, {{nation.byzantine.ageCost300}} with 300',
              ],
            ],
            foot: 'The cost grows with every {{nation.byzantine.riteStep}} people, ever more slowly. Both rites can work at once, but the same one can be held again only when it ends.',
          },
        },
      ],
      see: [
        'article:needs',
        'article:health',
        'building:work_temple',
        'job:priest',
        'good:holy_oil',
        'good:coin',
      ],
    },
    {
      id: 'chests',
      name: 'Chests and Papers',
      lead: 'Papers from chests put up a building at once, with no construction, materials or required discoveries.',
      blocks: [
        {
          p: 'Any adult can open a Chest, but only a [[job:druid|Druid]] or hero a Magic Chest. The order is "Open chest". The settler must be able to walk to it.',
        },
        {
          h: 'Contents',
        },
        {
          table: {
            head: ['Reward', 'Chest', 'Magic'],
            rows: [
              ['Potion or amulet', '{{chest.singleWooden}}', '{{chest.singleMagical}}'],
              ['Healing or large potions, 1 kind', '{{chest.bulkWooden}}', '{{chest.bulkMagical}}'],
              [
                '[[good:armor_chain|Chain Mail]], [[good:armor_plate|Plate Armour]] or [[good:shoes|Shoes]]',
                '{{chest.wearWooden}}',
                '{{chest.wearMagical}}',
              ],
              ['[[good:bread|Food]]', '{{chest.foodWooden}}', '{{chest.foodMagical}}'],
              ['[[good:catapult|Catapult]]', '1', '1'],
              [
                'Civilians, Women, Longsword Fighters or Longbow Archers',
                '{{chest.settlers}}',
                '{{chest.settlers}}',
              ],
              [
                'Wolves or Lions. They come out wild and attack at once',
                '{{chest.wolves}} or {{chest.lions}}',
                '{{chest.wolves}} or {{chest.lions}}',
              ],
            ],
            num: [1, 2],
            foot: "The map sets each chest's contents, not chance.",
          },
        },
        {
          h: 'Papers',
        },
        {
          table: {
            head: ['Paper', 'Effect'],
            rows: [
              ['Place a building of your choice', 'Any building in the build list, up at once'],
              ["Place 'name'", 'The named building, up at once'],
              [
                "Place 'name' and fill its store",
                'The named building, with full stocks of the goods it uses',
              ],
            ],
            foot: 'A paper disappears once used, unless the spot doesn\'t fit. You find your papers in the build window under "Papers". For a building with more than one look, such as the [[building:headquarters|Headquarters]], you choose which one stands.',
          },
        },
        {
          h: 'Papers with a workshop',
        },
        {
          table: {
            head: ['Stocked building', 'Settler', 'Permanently discovers'],
            rows: [
              [
                '[[building:work_smithy_01|Smithy 2]]',
                '1 [[job:smith|Blacksmith]]',
                '[[good:sword_long|Longsword]]',
              ],
              [
                "[[building:work_armory_00|Armourer's Shop 1]]",
                '1 [[job:armorer|Armourer]]',
                '[[good:bow_short|Short Bow]]',
              ],
              [
                '[[building:work_coin_mint|Coin Mint]]',
                '1 [[job:coin_maker|Mint Worker]]',
                '[[good:coin|Coin]]',
              ],
              [
                "[[building:work_druid_00|Alchemist's Hut 1]]",
                '1 [[job:druid|Druid]]',
                '[[good:holy_oil|Oil]]',
              ],
              [
                "[[building:work_druid_01|Alchemist's Hut 2]]",
                '1 [[job:druid|Druid]]',
                '[[good:holy_oil|Oil]]',
              ],
            ],
            foot: 'Such a chest also gives a settler in that profession and unlocks the profession.',
          },
        },
        {
          p: 'The "Papers" advanced setting, chosen before a game starts, can turn them off. Then nobody gets papers from chests or the map; a workshop chest gives its settler and discoveries without the paper. A player keeps only the [[building:headquarters|Headquarters]] paper a map starts them with.',
        },
      ],
      see: ['article:construction', 'article:trades', 'article:draughts'],
    },
    {
      id: 'match-rules',
      name: 'Match Rules',
      lead: 'Before a game starts, the host can change the rules below in the advanced settings. Ranked games always play the standard game. The numbers elsewhere in Knowledge describe the standard game.',
      blocks: [
        {
          table: {
            head: ['Setting', 'What it changes'],
            rows: [
              [
                'AI damage',
                "The damage of blows and shots by the units of computer players and the map's AI.",
              ],
              ['Player damage', "The damage of blows and shots by the human players' units."],
              ['Building durability', 'The hitpoints of buildings, walls and gates.'],
              ['AI unit health', "The hitpoints of the units of computer players and the map's AI."],
              ['Player unit health', "The hitpoints of the human players' units."],
              [
                'Building cost',
                'Multiplies the materials of buildings, upgrades, walls, gates, roads and yard-built ships and vehicles. Demolition returns half of the multiplied bill.',
              ],
              [
                'Production cost',
                'Multiplies every good a workshop recipe takes, food, smelting and breeding included. The product and the batch time stay the same.',
              ],
              ['Needs rate', 'How fast hunger, fatigue and the need for company rise on their own.'],
              [
                'Work slowdown',
                'Gathering, fishing, workshop batches, growing fields, trees and mushrooms, wells, hives and farm animals take that many times longer. Walking, hauling, building, fighting, school and wild animals keep their pace.',
              ],
              [
                'Population limit',
                'The most people one player can have, children and births under way included. At the limit no new child is born.',
              ],
              [
                'Learning slowdown',
                'A profession needs that many times the experience, and a school course takes that many times longer.',
              ],
              [
                'Food per child',
                'The food a couple spends on a child, for every player. The standard game takes {{family.childFood}}. Some nations pay more, at most {{family.childFoodMax}} in all: [[article:nations|Comparing the Nations]].',
              ],
              [
                'Childhood length',
                'A baby and a child take that many times longer to grow up. The age shown still reaches the same years.',
              ],
            ],
            foot: 'Storage capacity is described in [[article:hauling|Carriers and Warehouses]], basic resources and ore deposits in [[article:gathering|Gathering and Farming]].',
          },
        },
      ],
      see: ['article:ranked', 'article:workshops', 'article:family', 'article:needs'],
    },
    {
      id: 'ranked',
      name: 'Ranked Games',
      lead: "A one-on-one match for points in the season's table. You need an account to play.",
      blocks: [
        { h: 'The match' },
        {
          table: {
            head: ['Rule', 'How it works'],
            rows: [
              [
                'Winning',
                'Your opponent gives up or loses the last adult man, or you reach the goal of the map first',
              ],
              ['Draws and time limit', 'None'],
              ['"Map veto"', 'Each player secretly strikes out maps. One of the rest is picked at random'],
              ['"Chosen map"', "The room's creator picks the map"],
              [
                'Nation',
                'The one you pick, or a random one of several you tick. Your opponent learns it at the start',
              ],
              ['Place on the map', 'Random'],
              ['Speed', "Set by the room's creator. It stays the same for the whole match"],
              [
                'Pauses',
                '{{ranked.pauses}} per player, as long as you like. Either player can resume, and the game runs on after {{ranked.resumeSeconds}} s',
              ],
              ['[[article:chests|Papers]]', 'None'],
              ['Saves and observers', 'None'],
              ['Giving up or leaving', 'A loss, even while the game loads'],
              ['Other settings', 'As in the standard game: [[article:match-rules|Match Rules]]'],
            ],
            foot: 'The server sets the maps, the nations, the number of strikes, the speeds and "Peace time". The room shows what applies now.',
          },
        },
        {
          list: [
            'To play a particular person, set a room password.',
            'All regions share one chat and one list of games. The lower your ping to a region, the sooner orders take effect.',
          ],
        },
        { h: 'Points' },
        {
          p: 'You start a season with {{ranked.startPoints}} points and get a place in the table after your first match.',
        },
        {
          table: {
            head: ['Opponent', 'Win', 'Loss'],
            rows: [
              [
                'Weaker by {{ranked.largeGap}} points',
                '+{{ranked.farWeakerWin}}',
                '−{{ranked.farWeakerLoss}}',
              ],
              ['Weaker by {{ranked.smallGap}}', '+{{ranked.weakerWin}}', '−{{ranked.weakerLoss}}'],
              ['Equal', '+{{ranked.equalWin}}', '−{{ranked.equalLoss}}'],
              ['Stronger by {{ranked.smallGap}}', '+{{ranked.strongerWin}}', '−{{ranked.strongerLoss}}'],
              [
                'Stronger by {{ranked.largeGap}}',
                '+{{ranked.farStrongerWin}}',
                '−{{ranked.farStrongerLoss}}',
              ],
            ],
            num: [1, 2],
            foot: 'These are the changes after a few dozen matches. They are larger at first: the first match of two new players is worth +{{ranked.firstWin}} or −{{ranked.firstLoss}}. The room shows what your match is worth.',
          },
        },
        {
          list: [
            'Bonus: +{{ranked.bonus}} for each of your first {{ranked.bonusGames}} matches of a season, even a lost one.',
            'Even a win over a much weaker player gives at least +{{ranked.leastWin}}.',
            'Against the same person {{ranked.fullRepeats}} matches within {{ranked.repeatDays}} days count in full, and each further one counts {{ranked.repeatPercent}}%. The bonus stays whole.',
            'A match without a result and a break from playing change no points.',
          ],
        },
        { h: 'Losing the connection' },
        {
          table: {
            head: ['What happens', 'Result'],
            rows: [
              [
                'You lose the connection',
                'The game waits {{ranked.awaySeconds}} s. That is for the whole match, and each minute of play gives {{ranked.refillSeconds}} s back',
              ],
              [
                'You return',
                'You have {{ranked.loadingMinutes}} min in the whole match to load the game and catch up. A countdown of {{ranked.resumeSeconds}} s follows',
              ],
              [
                'Your time runs out',
                'Your opponent can take the win or keep waiting. Without a choice the win comes after {{ranked.claimMinutes}} min. Until then you can return',
              ],
              [
                'Your computer cannot keep up',
                'The game slows down. Your time runs only below speed ×{{ranked.crawlSpeed}}',
              ],
              [
                'You both lose the connection and nobody returns',
                'Whoever runs out of time first loses. If you dropped within {{ranked.togetherSeconds}} s of each other, there is no result',
              ],
              ['The server stops', 'No result'],
              ["A player's game does not load, though the connection works", 'No result'],
            ],
          },
        },
        { h: 'Seasons' },
        {
          p: 'The operator starts a new season. Everyone then goes back to {{ranked.startPoints}} points. Old tables and matches stay in the "Ranking" tab, and the first three keep their medals.',
        },
        { h: 'Recordings and reports' },
        {
          list: [
            'Everyone can see your account name, points and matches. Nobody sees the maps you strike out.',
            'The server records every match with its chat. Only the operator can open a recording, to check for cheating.',
            '"Report player" is on the screen after a match and beside your own matches in the ranking. For cheating the operator can cancel a match and take back its points.',
            "If the two players' games drift apart, or a returning player needs a copy of the opponent's game, the server checks the result from the recording and adds the points later.",
            'Your own replay is under "Replays" in the main menu. It runs only on the same version of the game.',
            'If you delete your account, your matches stay under the name "Deleted player", and what you wrote is later taken out of the recordings.',
          ],
        },
      ],
      see: ['article:goals', 'article:match-rules', 'article:diplomacy'],
    },
  ],
};

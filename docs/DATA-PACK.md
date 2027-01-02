# Source data pack

`data.zip` is a source archive, distinct from the generated runtime `content/` tree.
[Development](DEVELOPMENT.md#local-game-content) owns download and local configuration.
The pack is published separately; neither it nor extracted or generated content belongs in Git.

```text
manifest.json
base/                         source data and explicitly selected animation additions
campaigns/<campaign-id>/
  campaign.json
  presentation/               campaign map background, title logos and route overlays (PNG)
  films/                      silent film pictures and per-language sound tracks (WebM)
  maps/<map-id>/
    world/                    shared terrain and world resources
    mission/                  shared mission files
    locales/{pol,eng,ger,rus,ita}/ language-specific text and speech
```

The base tree has these source namespaces:

- `rules/tribes/`, `rules/atomic-animations/`, `rules/types/`, `rules/buildings/` and
  `rules/map-animations/`: readable configuration, owned by the data pack.
- `rules/editor/landscape-groups.ini`: optional; the community map editor's random landscape groups,
  `[rndGfxLandscapes]` records like those of the original's
  `Data/edit/randomgroups/random_groups_landscapes_edit_external.cif`. The map editor offers both lists.
- `rules/particles/munitions.ini`: optional; the flying sprites of missiles the engine adds to a pack, such
  as the javelin's, the throwing axe's and the crossbow's bolt (type 6). A
  `[munition]` record holds a `name`, the `munitiontype` it draws, a `palette`, its `bobmanager`,
  `frames`, the number of headings, and an optional `spin`, the frames of one turn of a missile that
  spins in flight (default 1). The bob set holds `frames * spin` bobs, ids from 0: heading `h` owns bobs
  `h * spin` to `h * spin + spin - 1`, which play in a loop while the missile flies, about two turns a
  second. Heading 0 points down the screen and the headings turn counter-clockwise, as the shipped arrow
  does. A spinning sprite is drawn at its own size, never stretched to a shot's shape. A munition type
  without a record is drawn with the arrow.
- `maps/community/`: bundled community maps, including any narration the pack adds to their
  briefings as `sfx/<language>/NNNN.wav` clips.
- `maps/format/`: optional; ready maps in the map format, one map editor export per map. See
  [Maps in the map format](#maps-in-the-map-format).
- `maps/replacements/`: optional; fixed copies of shipped maps, one map editor export per map it
  replaces. See [Fixed copies of shipped maps](#fixed-copies-of-shipped-maps).
- `maps/campaigns/`: optional; campaigns made of the pack's maps, one campaign editor export per campaign,
  and the frame of their pictures. See
  [Campaigns in the campaign format](#campaigns-in-the-campaign-format).
- `Data/` and `DataX/`: binary resources and base tables; their internal paths are also stored in
  resource references, so these namespaces retain their source spelling.
- `Usermaps/`: bundled user maps; `extras/`: supplementary source pictures and legacy scenario files.
- `attack-alerts/`: optional; the shouted attack alert takes, an addition the original does not
  have. See [Attack alerts](#attack-alerts).
- `rules/buildings/building-sets.json`: required; the building sets and the looks a map can place.
  See [Building sets](#building-sets).
- `rules/night-lights.json`: optional; where the drawn buildings, ships and map objects shine at night, an
  addition the original does not have. See [Night lights](#night-lights).

Text languages are `pol`, `eng`, `ger`, `rus` and `ita`, in `text/<language>/` and
`Data/text/<language>/` folders and campaign `locales/<language>/`. Italian text is CP1252. Italian is
an overlay language the pack also ships: where the pack carries Italian text, it wins over the
repository's `ita` overlays per map, per object-table id, for the history book and for a campaign title
([translations contract](../translations/AGENTS.md)).

The pack's combat rules differ from the original data in these ways:

- Every row of `rules/types/weapons.ini` has `damagevalue` columns past the armour materials: column 8
  is what a wild animal takes, column 9 what a monster with a hide (`monsterHideFlag`, the weresnake and
  the werewolf) takes. A row without column 8 hits an animal with its leather column; one without column 9 hits such a
  monster with the column of the material it wears. The dragon has no hide and takes the column of the
  material it wears, as a person does. Column 9 holds each row's bare column 0, so such a monster takes
  what an unarmoured person takes.
- What armour takes off a blow is all in those columns: the engine does not read the `blockingValue` of
  `Data/logic/armortypes.ini`.
- A `rules/types/weapons.ini` row whose bearer can block an arrow carries `arrowblockchance <percent>`
  (a whole percent, 1 to 100) and `soundtype_ArrowBlock <logic sound type>`, the sound group the block
  plays, an id like those of `soundtype_Hit`. A row without them blocks nothing. The engine blocks an
  arrow from the front or a side, never from behind and never a siege shot.
- A row whose bearer carries a shield carries `damagetakenpct <percent>` (1 to 100): its bearer takes
  that share of a blow from the front or a side, never of one from behind or of a siege shot.
- A row may carry `attackpacepct <percent>`, the pace its swing plays at: 110 swings a tenth faster
  than the clip.
- A row that shoots (`munitiontype`) may carry `reloadaftershot 1`: its bearer carries it loaded, so its
  attack clip looses the shot early and loads the weapon in the rest. An order to march or attack waits for
  the end of it, and a loading that something else broke is played from its start before the next shot. It
  may also carry `aimbonuspct <points>` (1 to 100), the percentage points its bearer's chance of a true
  shot gains. The crossbow's rows carry 1 and 15.
- The long sword reaches 1 map point (`maximumrange 1`) where the original's reaches 2, and deals 110% in
  every column but chain, animal, vehicle and building. Only the spears reach 2.
- An attack clip wounds on the tick that draws the weapon at the target and looses on the tick that draws the
  string let go, and every nation strikes and shoots a weapon at the same ticks. An event of tick N comes with
  the picture of tick N + 1. The mod's hits differ by nation and stray from the pictures by up to nine ticks.
  The catapult is the exception: its stone leaves at tick 1, and the renderer raises the arm with it.
- The short sword weighs 1 and the crossbow 2, in every nation's row; the original's short sword weighs 0.
- The basic weapons of every nation carry the same values, except:
  - the short sword: the Viking, Frankish, Byzantine and Egyptian rows carry a shield, deal 80% in
    every column, block 35% of arrows and take 85% of a blow; the Saracen row keeps the full values and
    blocks nothing;
  - the Viking fists, of the man (type 1), of the woman (type 2) and of the unarmed hero (type 3), deal
    150% in every column a person, an animal or a monster takes;
  - the Byzantine long sword deals 110% against the tunic and chain and 120% against plate;
  - the Saracen short bow deals 110% in every column a person, an animal or a monster takes;
  - the Egyptian wooden and iron spears swing at 110%.

  The other hero rows keep their own values.
- Metal guards at least as well as the tunic and the tunic as leather, a nation's `soldierDamageTakenPct`
  counted in. The wooden spear does 360 against chain
  and plate, the long bow 700 against no armour and 200 against a building, the short bow 100 against
  chain and plate and 80 against a building. The house bow (type 20), a building's arrow in defence mode,
  deals three quarters of the original's damage, and 190 instead of 300 against leather.
- `rules/tribes/tribetypes.ini` has tribe 42 `dragon`, a monster like the weresnake (5) and the
  werewolf (6): fighter job 31, natural weapon at weapon type 1, no trade it can be trained into.
  A map placement or script spawn of a Byzantine `soldier_spear_wooden` (tribe 3, job 32) joins as
  the dragon; a trade opcode naming job 32 still means the trainable Byzantine wooden spearman.
  Its rules and looks are the keys of [Monster tribes](#monster-tribes).
- The sabre and axe soldier trades (jobs 36 to 39) and the axe hero (46) are absent. A map naming
  them gets the short or long sword soldier and Bjarni (`packages/data/src/catalog/legacy-unit-names.ts`).

The pack's goods differ from the original's too:

- `Data/logic/goodtypes.ini` has good 67 `provisions`, good 68 `amulet_wanderer`, good 69
  `potion_berserker`, good 70 `potion_agility`, good 71 `javelin`, good 72 `poison`, good 74 `beer`,
  good 75 `greek_fire`, good 76 `balm_heal`, good 77 `parchment`, good 78 `spice`, good 79 `throwing_axe`,
  good 83 `crossbow` and good 92 `desert_cloak`, with pile landscape types 91 to 102, 104 and 112 and
  their piles appended to `ls_goods.bmd` (from bob 155 on). Goods 66, 90 and 91 and landscape types 103, 110
  and 111 stay free: the engine adds its frost, fire and thunder amulets there. Landscape types 88 to 90
  belong to the stone wall. The bob a piece's record names for its
  lowest state is its building site, not a damaged look, and the pieces' second byte is a build time as a
  house's is. No house stock or vehicle cargo holds good 67, which lives only in a soldier's bag.
- The crossbow (weapon type 22) makes a class of its own, job 60 `soldier_crossbow`, for every nation; its
  number lies past the other soldiers' (31 to 41), the dryer's (56) and the caravan's own (57 and 58). Only
  the Frankish armourer has the rows to make it, at the bigger armoury (house type 28) from two wood and one
  iron. A tower's archer posts (`logicworker 41`) take every bow class, counted against the same number.
- `landscapes.cif` has `playerNN soldier 06` to `10` beside the original's `01` to `05`, the flag of a tower that
  many archers hold: a big star counts five men, a small one each man more. Their waves are bobs 87 to 126 of
  `ls_temp.bmd`.
- `landscapes.cif` has `playerNN sign 06` beside the original's `sign 01` to `05`, the sign of a gatherer posted to a
  house: a pointed shield with the tools of the craftsman's round one, bob 127 of `ls_temp.bmd`.
- Every druid hut makes holy oil, the big healing potion and the agility potion. The rest has rows in
  one nation only: the Viking druid brews the berserker's brew, the Egyptian one poison (one water, one
  mushroom, one herb and one crockery) and the healing balm (one water and one herb), and the Byzantine
  one Greek fire (one mushroom, one crockery and one wood, which every druid hut stores). The balm is made
  with the holy oil's action 71 (100 ticks) and the poison with action 101 (`egypt_druid_produce_poison`,
  200 ticks), the other brews with the big healing potion's 77 (400 ticks). The Frank
  brewer brews beer from one water and one wheat, and every brewery stores wheat. Both smithies make the
  javelin from one wood and one iron, and only the Saracen smith has the rows to forge it; the throwing
  axe is made the same way, and only the Viking smith forges it. Both tailor's workshops (house types 18
  and 19) make the parchment from one leather, with no requirement, as the shoes, with action
  95 (`<nation>_sewer_produce_parchment`): the tunic's clip without its Religion event and its leave and
  enter house events, which no in-house program draws, so the tailor works unseen. The mint no
  longer strikes the food and stamina amulets; their goods stay defined. The amulets are struck with
  action 92 (`<nation>_coiner_produce_amulet`).
- Every work clip's rest and food events drain at one rate per tick of the clip, whatever the trade, and
  every attack clip that drains does so at one rate, whatever the weapon and whoever strikes. Every Viking attack clip but the hunter's shot (`viking_hunter_attack`) drains what a
  walk in shoes does (1% of food a minute, no rest), and the Byzantine coin drill (`byzantine_soldier_train`) gives 35 fight points instead of 25.
- `Data/logic/humanjobexperiencetypes.ini` keeps every track's factor, and a trade learns on its general
  record whatever it makes: only the collector (job 8) keeps one record per material (wood, mud, stone,
  iron, gold, mushroom). The farmer's general record repeats the 2 reaping strokes of the dropped
  `farmer wheat`. The engine reads a good without a record of its own from the trade's general record.
- The pottery has the original's three levels in every nation (house types 20 to 22): level 2 makes bricks
  and tiles, level 3 crockery too, all at the original viking pottery's cost and with its requirements. The
  mod had put its wall at type 22, which is type 56 `defence wall` here. The nations without a picture of the
  third level repeat the second. The Frankish level 1 stands in a smaller house than the mod's and has 26000
  hit points in place of 30000, the original's ratio of the two houses.
- Leather armour (good 34) has a school course of five lessons beside the tunic's; the original teaches it
  by work alone.
- Four records the original left unfinished are gone from `landscapes.cif`, each drawn as another good: the
  honey mine and the ground piles of fish, fruit and sausage. So are their landscape types 31, 41, 45 and 46;
  the three goods stay. The stamina amulet's pile takes the palette `flower01`, not the food amulet's.
- `rules/buildings/houses.ini` names pictures that exist where the mod named others: the building stages of
  the Frankish stonemason's hut (its own bobs 4, 2 and 0, at 0, 35 and 100 percent, thresholds set by eye),
  the Frankish druid's hut and pottery, the Egyptian and Byzantine catapult yards, the shadow of every ship
  yard, and the water of the slanted Hanging Gardens. The Byzantine library's building stage has no shadow,
  whose offset in the file is wrong.
- Mead is brewed from water, honey and herbs, and the brewery (house type 16) stores herbs as it stores
  its other inputs. The brewer comes from the herbalist (job 29) after 10 works of his trade, not from the
  baker (`jobEnablesJob 29 21`, `needforjob 21 10 54`), and `houseEnablesHouse 16 11` opens the hive with
  the brewery.
- The Saracens (tribe 4) and Egyptians (7) build no brewery, and a brewer a map places stays theirs with
  no house to work in. Their dryer (job 56 `dryer`), whom the herbalist leads to, makes spice from honey
  and a herb in the drying house (house type 57 `work drying house`), a copy of their brewery's record drawn
  with art of its own. `houseEnablesHouse 57 11` opens the hive with it, as the brewery does, beside the
  hive's own `toBuildHouseNeed*` rows, which wait for the baker's cookies.
- Every nation has a priest (job 59 `priest`), whose trade its druid opens after 5 works of alchemy
  (`needforjob 59 5 57`) and who blesses in the temple. In Egypt up to three also work in the pyramid (house
  type 60 `work pyramid`, the record `egypt pyramid`), each batch a holy oil and a coin turned into one
  `wrath_of_set` (good 82) by action 99, a clip of 1500 ticks. That good never lies on a shelf: it charges the house. The
  house waits for the good's discovery, by a druid with 40 works (`needforgood 82 40 57`, `jobEnablesGood 30
  82`). A charge asks nothing more of its makers, so any priest works there and the school has no course in it.
- A house record may carry `GfxEternalFirePoint <level> <x> <y> <flame>` lines, a key of the pack's own. A
  fire burns there on any house, as long as it stands: the temples' blue one (flame 0) in the bowls at the
  door of the pyramid and beside the Egyptian druid's third hut, a plain yellow one (1) on the pyramid's
  altar until its blue fire is lit.
- Five workshop levels belong to one nation each: the Saracen tailor's third (house type 63), the Egyptian
  druid's hut's third (64), the Frankish smithy's third (65) and brewery's second (66), and the Byzantine
  mint's second (67). Each has three craftsmen and two carriers where the level below has two and one, and makes no
  more from a cycle than any other level. The pictures and numbers are this project's own.
- The Byzantines alone raise a tower to a third level, house type 69 `tower 02`, with ten archers and five
  carriers. The other nations' towers stop at types 40 and 41 with four and eight archers, the Vikings' with
  three and six ([looks](#building-sets) with posts of their own).
- The Saracens build one tower without levels, house type 68 `tower`, with four carriers and five archers,
  between towers 1 and 2. The original Saracen tower stays for
  the maps that place it: the Saracen `[tribetype]` has no `allowhouse` line for types 40 and 41 but keeps
  their technology rows, by which a standing one still rises and the new tower answers for them in map rules
  ([progression](formats/PROGRESSION.md#rules-and-data)). The numbers are this project's own.
- A `[logichousetype]` record may carry two more keys of ours. `logicmaxperplayer <n>` is the most houses of the
  type a seat owns at once, sites included. `logicsandstorm <charge good> <full charge> <radius> <core
  radius> <call radius> <gather seconds> <seconds> <walk pct> <attack pct> <shot loss pct> <kin walk pct> <kin
  attack pct> <wander radius> <wander pace>` lets the seat call a sandstorm once the house
  has made a full charge of the good, within the call radius of one of its fighters. The storm gathers
  strength, then blows in full for its seconds while its centre wanders at random, no further than the wander
  radius off the chosen spot and as many map points a minute as the pace says. Within the core radius of the
  centre, in map points, every seat's fighters walk and strike at those shares of their pace and that share of
  the arrows misses, and from there to the radius the storm takes less and less. The kin numbers are the
  paces of the fighters of the house's own nation, whoever they fight for.
- A `[goodtype]` record may carry `tribeProductionInputGoods <tribe> <goods...>` after its
  `productionInputGoods`: the input goods a house of that nation makes it from in place of the shared
  ones, each good named once per unit. The wanderer's amulet has one for the Saracens and one for the
  Egyptians, with spice in place of mead, and the mint stores spice.
- The goat (animal tribe 14) and the camel (21) are `catchable`, and goods 73 `goats` and 80 `camels` are
  the animal farm's third and fourth species: the slug joins each good to its animal, the farm (house type
  17) holds and breeds them beside sheep and cattle, and the breeder (job 16) breeds them with actions 93
  and 97 and slaughters them with 94 and 98, which copy the cattle clips.
  Only the Saracen record (tribe 4) allows the two goods, so only a Saracen scout claims them. The Saracen
  record also carries `mixedHerdAlongPct 100 40 15`, the chance its breeder's one feeding also breeds the
  second, the third and the fourth species that holds a pair, and `mixedHerdLimit 22`, the animals its farm
  holds over all species, each of them still ending at its own row's room; other farms hold one row's room
  in all. Both numbers are this project's balance choice, so that each further species adds less output.
- An ox gives one leather and two meat at the slaughter, not two of each, by every nation's `breeder_slay_cattle`
  clip. This too is this project's balance choice.
- The caravan is the Saracens' second drawn cart: vehicle type 8 `caravan`, a camel under an ox cart's tubs,
  and type 9 `caravan_no_camel`, which waits for the camel and becomes 8. Good 81 and its yard, house type
  58, cost what the ox cart does and share the name `caravan`, which pairs them; only the Saracen record
  allows them. It holds 40 units to the ox cart's 30, and its `fullspeedlosspct 5` takes the place of the
  15% a full ox cart loses; the step time still rounds to whole ticks, so on a road and on plain ground a full
  caravan loses nothing and a full ox cart one tick a step. The numbers are this project's balance choice.
- The bazaar (house type 62 `work bazaar`) is the Saracens' alone and none of the original's, one to a
  player by its `logicmaxperplayer 1`. Four traders (job 25) and three carriers work in it; it needs the trader,
  the collector, the potter and the mason, and the goods it is built from, roof tiles and ornaments among
  them. Two keys of a `[logichousetype]` record make a house a market: `logicmarket <purse> <purse a person>
  <buy %> <sell floor %> <buy ceiling %> <recovery seconds> <talk value> <deal seconds>`, here
  `1000 10 125 40 250 600 15 4`, and a `logicmarketgood <good> <value> <depth> <sellable>` for each good it
  trades, which also needs a `logicstock` line; a good with 0 for `sellable`, here iron, gold, mushrooms and
  the desert cloak, may only be bought. The house holds the purse and the purse a person for each of its owner's people. A third key,
  `logicmarketspoils <soldier> <civilian> <building> <depth>`, here `60 30 35 600`, pays it trade value for
  each enemy person killed and standing building razed, the building by each 10000 of its hit points: `depth` points of spoils at the full rate halve the
  rate of the next ones, and the recovery seconds give it back as they do the prices. Its
  traders stand on the house's `LogicConstructionWorkArea` in front of the door, along its walls and behind its
  stalls. A stall is a part of the walk block at most three rows deep with open ground above and below it; the
  customer talks across it. A `[GfxHouse]` line `GfxFrontBob <level> <bob> <y>`, a key of our own for any house,
  names a bob that repeats a part of the body standing apart in front: it is drawn once more as if it stood
  `y` pixels below the anchor, so it hides whoever is behind it. Cookies are traded as good 17, the form
  they have outside the bakery. A sale earns the good's trade value and every talk with a settler the talk
  value, and a purchase spends them; the trader nearest to the door works the deal seconds inside over each sale
  and purchase the talks agree on; `depth` units sold past the balance halve the price. The numbers and the
  picture are this project's own.
- The hunter's hut is the Franks' own workshop (house type 61 `work hunter hut`, two hunters and a carrier),
  drawn with art of its own. By its `logicgame 84 <signs> <skill %>` line each of its hunters walks out past
  the town and leaves signs on the ground, snares and tracks, until so many of them lead him to a wild
  animal; `skill` is how much more a sign is worth to a hunter of full experience. A `logicgamesign
  <landscape type> <action> <times> <heading>...` line names one kind of sign, the action he plays for it,
  how often, and the headings he turns to for them, 0 east and on clockwise to 5 north-east; a sign with
  headings then lies a little way off along the last one, any other at his feet. The animal is of
  a tribe on `logicgametribe` (stags and deer), or on the `logicgameground <climate> <tribe>...` line of the
  country it stands in (goats in the desert). `logicgamesharepct` gives what each further hunter of the
  player adds, in percent of the first, over all his huts. Its hunters bring a kill home whole as good 84
  `game` and dress it there by the recipe its `logicrecipeinput` and `logicrecipeoutput` lines write out. No
  other house stores the good, and only the Frankish record allows the house. The numbers are this project's
  balance choice; the original has no such house.
- Every workshop (`logicmaintype 3`) holds half the original's output on each `logicstock <good> <cap> 0`
  line, to the nearest 5 with a tie going down: 30 becomes 15, 25 and 20 become 10, 15 becomes 5. No store
  drops below 5 or rises above the original's, so a one-unit store stays 1. Input stores, storage and
  military houses keep theirs.

The pack's nations differ by what their trained soldiers have by nature. A `[tribetype]` record in
`rules/tribes/tribetypes.ini` may carry these keys after its `name`, read for a trained soldier only:

- `soldierDamageTakenPct <armour material> <percent>`: the share of a blow he takes in that armour
  (material 0 is none), above 100 where it guards him worse;
- `soldierArrowBlockChance <percent>` with `soldierArrowBlockSound <logic sound type>`: the share of
  arrows from the front or a side he blocks himself, rolled after his weapon's own `arrowblockchance`, with
  a shield or without one;
- `soldierStepTicks <ticks>`: ticks every step costs him on top, or below zero the ticks it costs him less.

The Franks take 92% in every armour and none, block 10% of arrows and take one tick more per step. The
Saracens take one tick less, and 110% in chain and plate.

The pack's vehicles differ from the original's too:

- The Viking warship (`Data/logic/vehicletypes.ini` type 3) is the drakkar: its record ends with
  `tribespeedpct 1 120`, `tribehitpointspct 1 125`, `tribepassengerslots 1 29` and `tribedeckarchers 1 20`,
  so the ship the Viking yard builds sails a fifth faster (five ticks a water node in place of six, at an
  even pace), holds a quarter more hit points, seats 29 and its commander and lets 20 bowmen shoot from
  its deck ([VEHICLES.md](formats/VEHICLES.md#type-table-datalogicvehicletypesini)). Every other
  tribe's warship keeps the type's values.
- Every nation draws a warship and a trade ship of its own: the Vikings keep the drakkar's longship
  frames as their warship, and the other nine have a library each,
  `Data/engine2d/bin/bobs/ls_ship_<nation>_<war|trade>.bmd` with its shadow in `..._s.bmd`, bound by the
  records of vehicles 3 and 4 in `rules/types/vehiclestype/jobgraphics.ini` and of jobs 52 and 53 in
  `rules/map-animations/animations.ini`.
- A catapult wears its owner's colour on the cover of its beam, which in the mod is wound with rope:
  `gfxplayerrange 2` in the records of vehicle 5 names that range of the palette
  ([VEHICLES.md](formats/VEHICLES.md#graphics)).

## Monster tribes

A `[tribetype]` record in `rules/tribes/tribetypes.ini` is a monster tribe when it holds a
`monsterForm` line; its people then build nothing, fight with the natural weapon at weapon type 1 and
are placed by species. A new monster needs these keys, its records and its graphics, and no engine
change; its people get no personal names, which stay an engine table by tribe. Every key below is the
pack's; the original keeps these rules in its engine.

| Key | Holds |
| --- | --- |
| `monsterForm <job> "<species>"` | one per form, in species order: the job the tribe plays the form as, which an `allowjob` line permits, and the species name a map places it by ([MAP-FORMAT.md "Content names"](formats/MAP-FORMAT.md#content-names)). A species name is unique across all monster tribes, and a tribe plays each job as one form. The form named as the tribe is its own form, which the editor offers first and as the seat's people; the others are listed with their job |
| `monsterHideFlag 1` | a blow takes the weapons' monster column (column 9 above) |
| `monsterAttackStanceFlag 1` | it starts in the ATTACK stance; without it, in DEFEND as a person |
| `monsterHitpoints <n>` | its hitpoint pool; without it, a person's |

The three rule keys on a record without a `monsterForm`, a number that is no whole number, and a
monster tribe with an `allowhouse` line fail the content build.

Any tribe may carry these looks:

| Key | Holds |
| --- | --- |
| `ownSkinFlag 1` | its people are drawn in their own colours, never the player's |
| `bloodColor "<colour>"` | `red` (absent), `darkred`, `slateblue` or `burgundy` |
| `bloodVolume <percent>` | how much it bleeds, in percent of a person's; absent, 100 |
| `noFootprintsFlag 1` | its steps leave no print in snow, on a beach or in sand dust |

The pack gives the weresnake (5) six forms (`weresnake_sheep`, `weresnake_chicken`, `weresnake`,
`weresnake_lion`, `weresnake_wolf`, `weresnake_bear`), a hide, the attack stance, its own skin,
slate-blue blood and no footprints; the werewolf (6) one form, the hide, the attack stance, its own skin
and dark red blood at 150 percent; the dragon (42) one form, 20000 hitpoints and burgundy blood at 250
percent. The forms, hides, stances, the dragon's hitpoint pool and the weresnake's missing footprints
are the original's behavior; the dragon's tribe record, the blood and the skins are ours.

## Nation traits

A playable tribe's `[tribetype]` record may carry rule keys of ours that set one nation apart. The
original has none of them; without a key the nation plays the standard rule.

| Key | Holds |
| --- | --- |
| `workPacePct <job> <percent> [<good> ...]` | the pace of the job's work atomics on the listed goods, or on all its work when none is listed; a craft batch keeps its pace |
| `carryFreeGoods <job> <good> ...` | goods a settler of the job carries without the carrying step tick |
| `carryPairs <job>` | a job whose settlers take two of one good on every trip, with no experience asked; the second comes off the same shelf or heap, or from a loose heap close by |
| `experienceMaxPct <job> <percent>` | the experience percent the job reads at mastery, 100 or more, in place of 100; the whole curve scales to it, and the requirement rows stay as they are |
| `fightExperiencePct <percent>` | the personal fight experience a blow, a shot or a blow taken gives; the coin drill keeps its points |
| `huntCadaverPct <percent>` | the size of a cadaver its hunter kills, rounded down |
| `slaughterYieldPct <percent>` | what a slaughter by its breeder gives, his experience and other bonuses included; each ware is rounded down to a tenth of a piece, and the tenths are banked |
| `soldierDrillLimit <points>` | the personal fight points below which a soldier may still coin-drill |
| `jobSightNodes <job> <nodes>` | the sight radius in half-cell nodes of a grown settler of the job, a scout's before his experience adds to it |
| `houseAnyGround <house>` | a house type it may place on any buildable ground, not only on grass |
| `templeGrace <good> <grace> <max>` | the good the priests of its temples burn, the grace a unit gives, and the most the owner's temples hold together |
| `divineCareRite <seconds> <percent> <grace>` | how long each soldier may survive one deadly blow, the share of his hitpoints it leaves him, and what the rite costs up to ten people; the cost grows by the power of three quarters of the started tens |
| `goldenAgeRite <seconds> <tenths> <grace>` | how long every workshop cycle adds tenths of a piece, of any good but the one the priests burn, and the cost, which grows the same way |
| `homeTax <good> <seconds> ...` | the good the families of its homes pay: how long a home takes to bring a unit where one of them pays, where two do, and so on, the last time for any more; a couple pays while the husband holds a trade that is no soldier's or hero's |

A key of one value given twice, an id repeated in a keyed table (`experienceMaxPct`, `jobSightNodes`),
a job's `workPacePct` given twice for one good or for all its work, or a line without its whole numbers
fails the content build. The three rite lines come together, and the temple needs an input shelf for their
good after its oil. The `homeTax` times must fall at least as fast as the families grow, or spreading people over
homes would raise what they pay. The pack gives:

- the Vikings (1) `workPacePct 22 125` (fisher), `workPacePct 8 125 5` (collector on wood),
  `carryFreeGoods 22 16` (the catch), `carryFreeGoods 8 5` and `fightExperiencePct 150`;
- the Franks (2) `huntCadaverPct 150`, `slaughterYieldPct 60` and `experienceMaxPct <job> 125` for every
  workshop trade but the breeder's;
- the Byzantines (3) `soldierDrillLimit 100`, `fightExperiencePct 50`, `templeGrace 8 25 2500`,
  `divineCareRite 120 10 80`, `goldenAgeRite 240 5 50` and `homeTax 8 6300 2700 1620 1080 810 660 540`;
- the Saracens (4) `jobSightNodes 27 31` (scout) and `houseAnyGround 10` (well);
- the Egyptians (7) `workPacePct 7 125` and `carryPairs 7` (builder), `workPacePct 8 125 3 6 7` and
  `carryFreeGoods 8 3 6 7` (collector on stone, iron and gold) and `houseAnyGround 10`.

## Map-facing names

The names a map uses for pack records ([MAP-FORMAT.md](formats/MAP-FORMAT.md#content-names)) are
public API from release 0.9.0, so a pack release keeps them:

- A name is added, never renamed or removed. A rename adds the old name
  to `CONTENT_NAME_ALIASES` (`packages/map-format/src/content/aliases.ts`) in the same commit; no
  map format version changes for it.
- Within its kind a name joins one record under the content joins' folding. The real-content pin
  (`packages/app/test/real-content/catalog/map-content-names.test.ts`) fails, naming the kind, when a
  name disappears without an alias or an unpinned one appears; `UPDATE_NAME_PIN=1` re-pins an
  intended change in the same commit.

The pack renames these records. The importer converts an original map's spelling
(`LEGACY_SPELLINGS`, `packages/map-import/src/legacy-spellings.ts`); a map of the format holds the
pack's spelling only.

| Original | Pack |
| --- | --- |
| good `sword_shord` | `sword_short` |
| tribe `deers` | `deer` |
| houses `byzantine manson`, `saracen mosqe` | `byzantine mansion`, `saracen mosque` |
| job `civilist` | `civilian`, the English string table's word for job 6 |
| the vehicles' crew jobs, `vehicle_cart` three times and `vehicle_ship` twice | named after their vehicle: `vehicle_handcart`, `vehicle_oxcart`, `vehicle_ship_small`, `vehicle_ship_big`, `vehicle_catapult`, `vehicle_cart_no_ox`; an old name joins the first job that bore it |
| palette recipe `nword` | `dark skin` |
| landscape object `noird`, the ice statue a Northland briefing calls Njord | `njord` |
| the tailor's workshop, spelled sewery | house types `work_tailor_00`, `work_tailor_01`; houses `viking tailor`, `egypt tailor`, `saracen tailor` |
| house type `work_murek` (type 55), without workers, graphics or production | removed; the wall is `defence_wall` (type 56) |
| palette recipe `testt`, a test leftover nothing names | removed |

The initial materials derive from CNMod 1.3.2. That is provenance, not the pack identity or an
assumption made by the conversion stages. The pack builder translates upstream paths before
publication; the engine reads only the pack layout.

The root manifest has exactly these fields:

- `format`: `open-northland-data`; `version`: `9`; `base`: `base`.
- `components`: records with a stable `id`, `kind` (`base` or `animation`) and source `sha256`.
  Exactly one component is the base. An animation is included only by an explicit release selection.
- `campaigns`: unique campaign ids; empty until campaign sources are prepared.
- `files`: every file except this manifest, with `path`, byte `size` and `sha256`.

Paths are relative, forward-slash separated, without empty segments, parent traversal, drive
prefixes or symlinks. Names must not collide when case-folded. Files not in the inventory and unknown
manifest fields are errors. ZIP entries use UTF-8 names, fixed timestamps, and stored or deflated
compression; ZIP64 is not supported. `scripts/data-pack.mjs` validates this contract.

## Campaigns

The pipeline converts every campaign the manifest lists into `content/`: its maps beside the base maps
and the campaign screen's `campaigns-index.json` ([DATA-FORMAT.md](DATA-FORMAT.md#campaign-manifest)).
`campaign.json` has `version: 2` and describes one original campaign:

| Field | Meaning |
| --- | --- |
| `id`, `campaignId`, `order` | campaign identity, the numeric id its scripts use in `AllowMap`, its place on the campaign screen |
| `title`, `logo` | per-language title text and optional title artwork under `presentation/` |
| `background` | the campaign map picture under `presentation/` |
| `stages` | the selectable stages in play order: the `missionId` slot of the map they open, its point as fractions of the background, and an optional `route` overlay (`file`, `x`, `y`, `width`, `height`) |
| `movies` | per language an optional `intro` and numbered `videos`; each names the shared silent `video` and this language's `audio` under `films/`, with the picture's `width` and `height`; a language without films is omitted |
| `maps` | every map of the campaign, submaps included: an `id`, `shared` files and per-language `locales` |

```json
{
  "version": 2,
  "id": "example",
  "campaignId": 3,
  "order": 1,
  "title": { "pol": "Przyklad", "eng": "Example" },
  "background": "presentation/map.png",
  "stages": [{ "missionId": 10, "x": 0.25, "y": 0.5 }],
  "movies": {},
  "maps": [{
    "id": "campaign_03_01",
    "shared": { "map.dat": "world/map.dat", "mission.inc": "mission/mission.inc" },
    "locales": {
      "pol": { "text/pol/strings.ini": "locales/pol/strings.ini", "sfx/pol/0001.wav": "locales/pol/0001.wav" },
      "eng": { "text/eng/strings.ini": "locales/eng/strings.ini" }
    }
  }]
}
```

Mapping keys are the logical paths the map importer reads inside the map folder; values are paths
under `maps/<map-id>/`. Shared values live under `world/` or `mission/` and never in a language
folder; a locale's keys live under its own `text/<language>/` or `sfx/<language>/` and its values under
`locales/<language>/`, so the languages of one map never collide and the pipeline converts them into
one map. Every map of a campaign carries the same languages, which become the campaign's languages;
a missing language fails instead of falling back. Presentation and film paths are lower-case, since
the app fetches them as `/campaigns/<campaign-id>/<path>`.

A map converts as `<campaign-id>-<map-id>`, so two games' slots never share an id; a clash with a base
map fails the run. Its `map.cif` must name the campaign's `campaignId`, and each stage's `missionId`
must be the slot of one of its maps. Campaign order and progression come from these fields and the
maps' own scripts, never from sorting file names.

## Maps in the map format

`base/maps/format/<map-id>.zip` is one ready map in the [map format](formats/MAP-FORMAT.md): the zip
the map editor exports ("Export zip" in [Files of a map](formats/MAP-FORMAT.md#files-of-a-map)), with
its documents, its sub-maps' documents and its pictures and recordings at the root. The file is named
after the map id its documents' headers name:

```text
base/maps/format/
  fjord_raid.zip
    fjord_raid.meta.json
    fjord_raid.terrain.json
    fjord_raid.script.json
    fjord_raid.texts.json
    fjord_raid.briefing.json
    fjord_raid.asset-<16 hex digits>.webp
```

The pipeline serves it beside the converted maps: its documents, its listed assets, a minimap drawn
from its terrain and its `maps-index.json` row, with the provenance `{ kind: "mod", folder:
"maps/format/<map-id>.zip" }` of the pack's other maps. The game lists and plays it, offers its
lobby and shows it among the modes of the map its `listing.mode.of` names as it does a converted map.
It joins no other map as a sub-map; its own sub-maps travel in its zip. The editor's document in the
zip is not served, and the editor opens the map as a copy, as it opens every shipped map.

- **Id.** The map keeps the id its documents name. It is a slug (`[a-z0-9_-]`), never an editor map's
  UUID: the game shows a shipped map in place of a player's map with the same id, so under its
  author's id it would hide the author's own copy. An editor export gets its slug before it enters
  the pack, in every document's `header.map` and in every file name; the asset ids stay.
- **Origin.** `meta.origin` stays as the map names it, and the map is checked by that kind's rules.
  An editor export is `editor`: every content name, and that a person can play it, are checked. A
  map kept from its conversion is `original`; it has no `identity.created`, `identity.saved` or
  `checkedAgainst`, and the map list shows its `game`. The game checks few of its names, as each build
  converts an original again over its pack; this one is not, so the run also refuses a ground pattern
  or object type its terrain names and the pack lacks, and a script that does not lower. A transition
  the pack lacks stays a warning, as a conversion keeps one too.
- **Texts.** Its texts document carries every language it shows. The repository's translation
  overlays and map string corrections apply to converted maps only; a correction in
  `corrections/strings/maps.json` naming such a map fails the run as never read. Fix its text in the
  pack.

The run fails, naming the file and the problem, for any other file in the folder, a file named after
another id, a zip the game's import refuses, a map the format's check refuses against this pack's
names, an id a base or campaign map converts to, and a script, its own or a sub-map's, that does not
lower over this pack. The check is the game's loader (`validateMap`) without the game's rules of what a
placed person may hold and be and which goods a line may give people; the real-content start check
holds every shipped map to those.

## Fixed copies of shipped maps

`base/maps/replacements/<map-id>.zip` ships in place of the map `<map-id>`, a base or campaign map the
pack converts: a map fixed in the map editor. The zip is the editor's export of a copy of that map
as its author sent it, under the copy's own id and title. The copy opened from the shipped map names
it as the map it copies (`meta.origin.copyOf.map`), and the run refuses a zip whose copy names
another map or none.

The pipeline checks the zip as it checks a map in the map format, then serves its documents, assets
and minimap under `<map-id>`. The map keeps what makes it that map in the game, read from its
conversion: its id, identity, origin, title, author and its place in the menus and its campaign
(`listing.types`, `campaignMission`, `multiplayerOnly`, `mode`, `traits`). The rest of its meta document is the
copy's: description, language, music, room defaults, picture, sub-maps and assets. Its
`maps-index.json` row is read off the copy's documents with the provenance `{ kind: "mod", folder:
"maps/replacements/<map-id>.zip" }`, and the copy in that place passes the game's check
(`validateMap`).

The run fails for a zip of a map the pack does not convert, or that it joins into another map as a
sub-map, and for a fix of the original that no longer reaches the game, as the copy carries the map's
terrain, briefings and texts and those of each sub-map joined into it: a correction of a briefing or of
a `map.dat`, and a map string correction of a string other than the map's title. Delete those. The
original still gives the map its title and place, so the corrections of its title and `map.cif` stay
read, and so do its translation overlays, for the title alone: an overlay's other strings and its
briefings no longer reach the game, and an edit overlay that only translates the removed fixes goes
with them. The row keeps the sub-maps the original joined (`joined`), so their folders count as
shipped.

To fix a shipped map again, copy it in the editor, fix and export the copy, and put its zip in place of
the one before.

## Campaigns in the campaign format

`base/maps/campaigns/<campaign-id>.zip` is a campaign the map editor exported
([CAMPAIGN-FORMAT.md](formats/CAMPAIGN-FORMAT.md)), under a slug in place of the editor's UUID, in the file
name and in the document's header. `frame.png` beside them is the frame the game lays over a campaign's own
picture: as large as the original campaigns' backgrounds, transparent where the picture shows.

The missions are maps the pack ships apart, base maps or maps in the map format, so the zip carries none. The pipeline lists
such a campaign after the original ones in `campaigns-index.json`, serves its pictures under
`campaigns/<campaign-id>/presentation/`, and gives each mission the listing type `campaign` alone, which
takes the map out of the free play lists. The campaign's languages are those every mission has a name in.

The run fails for any other file in the folder, a zip the reader refuses, a file named after another id, a
UUID id, a zip that carries maps, a campaign without a mission, a mission the pack does not ship or joins
into another map as a sub-map, a mission for several players only, and an own picture without `frame.png`.

## Ground patterns

A `GfxPattern` record of `Data/engine2d/inis/patterns/pattern.cif` may carry `GfxSeamless 1`: the
pages of its material join without a seam at every block edge, so the editor repeats the material's
blocks whole. The pack's own grounds carry it on every pattern of the material; a material with any
pattern without it repeats as the shipped maps do, one cell short of whole blocks
([which pattern a triangle gets](formats/MAP-GROUND.md#which-pattern-a-materials-triangle-gets)).

## Attack alerts

`base/attack-alerts/alerts.json` lists the alert pools; the takes sit beside it as
`<nation>/<take>.wav`. The pipeline adds each group to the sound bank as a static group and binds
each tribe's two fronts to groups in the IR's `sounds.attackAlerts`. Without the folder the alert
stays silent.

```json
{
  "version": 1,
  "groups": [
    { "name": "Attack Alert Viking Settlement", "volume": 100, "files": ["viking/take-1.wav"] },
    { "name": "Attack Alert Viking Field", "volume": 100, "files": ["viking/take-1.wav", "viking/take-2.wav"] }
  ],
  "tribes": [
    { "tribe": "viking", "base": "Attack Alert Viking Settlement", "units": "Attack Alert Viking Field" }
  ]
}
```

- `groups`: unique names that no `soundfx.cif` group uses; `volume` 0-100 as for a bank static
  group; `files` lower-case `.wav` paths under `attack-alerts/`, one take allowed in several groups.
- `tribes`: a settler tribe as `rules/tribes/tribetypes.ini` names it (the IR `tribes[].id`), at most
  once, with the group for an attack on its settlement (`base`) and on its people in the field
  (`units`). A tribe without a row has no alert.

## Night lights

`base/rules/night-lights.json` lists the openings of each drawn body that shine at night, traced by hand on
the sprites. A body is keyed by its bob set and bob id, so every building, level and nation that draws it
shares the row. A body without a row, or with an empty list, shows no lit opening. An opening with
`workColours` also shines by day, in those colours, while someone crafts in the building.

```json
{
  "version": 1,
  "bodies": [
    { "bmd": "data/engine2d/bin/bobs/ls_houses_viking.bmd", "bob": 41, "openings": [
      { "kind": "window", "panes": "dark", "outline": [-54, -97, -50, -101, -39, -86, -39, -64] }
    ] },
    { "bmd": "data/engine2d/bin/bobs/ls_houses_saracen_druid.bmd", "bob": 0, "openings": [
      { "kind": "window", "panes": "dark", "workColours": ["#3dffdc", "#b478ff"], "outline": [-113, -17, -111, -17, -106, -11, -106, 2, -118, 2] }
    ] }
  ],
  "vehicles": [
    { "vehicleType": 3, "places": [[-4, -156], [-4, -156], ...] },
    { "vehicleType": 3, "tribes": [3], "places": [[0, -132], [12, -132], ...] }
  ]
}
```

| Field | Rule |
| --- | --- |
| `version` | exactly 1; unknown fields are errors |
| `vehicles` | optional; the lantern hung on a vehicle type, which no sprite draws: `[x, y]` for each of the 32 compass points its hull is drawn at, clockwise from the top of the screen, from the bob's draw anchor; only ships show it. A row with `tribes` holds for those that draw the type by a body of their own, one without for every other; a type at most once per tribe and once without |
| `(bmd, bob)` | unique; `bmd` as the graphics records name it, lower case with forward slashes |
| `kind` | `window`, `door` (an open doorway on the ground, which lights the ground before it), `fire` (a forge, an oven mouth, a torch basket), `lantern` (a lamp drawn on a wall) or `glow` (a spell or a crystal, which lights its body and the place round it) |
| `panes` | on every window and on nothing else: whether the glass is the `dark` or the `light` part of the pixels inside the outline; the other part is bars |
| `strength` | optional; its share of a full light, above 0 and below 1, for a gap or a loft dimmer than the rooms |
| `colour` | on every glow and on nothing else: what it shines in, `#rrggbb` lower case |
| `workColours` | optional, never on a glow: one or more colours, `#rrggbb` lower case, the opening flashes in while someone crafts in the building, in place of its lamplight: each batch goes through them once, in order, and one too short for them all leaves out the last ones. The openings of a body flash together, so give them the same colours. A map object never works, so it keeps to its lamplight |
| `outline` | three corners or more in order, `x, y` after `x, y`, in whole pixels from the bob's draw anchor, y down |

## Building sets

`base/rules/buildings/building-sets.json` groups the house records into building sets, the families a
map picks a building from. A look is one `(set, houseType, variant)` row naming one house record; the
record's ascending levels that draw the type are the look's stages. Set ids, variant ids and stages are
public API like the [map-facing names](#map-facing-names): a pack release adds them and never renames or
removes one. The pipeline stops on a pack without the file or with one that breaks a rule below.

```json
{
  "version": 1,
  "sets": [
    { "id": "viking", "nation": "viking", "looks": [
      { "houseType": "work_well_00", "record": { "tribe": "viking", "house": "viking well" } },
      { "houseType": "headquarters", "variant": "ship", "record": { "tribe": "viking", "house": "viking headquarters" } },
      { "houseType": "headquarters", "variant": "hall", "record": { "tribe": "viking", "house": "viking headquarters house" } }
    ] },
    { "id": "frank", "nation": "frank", "looks": [
      { "houseType": "home_level_00", "variant": "timber", "record": { "tribe": "frank", "house": "frank home" } },
      { "houseType": "home_level_00", "variant": "stone", "record": { "tribe": "frank", "house": "frank patricianhouse 01" }, "mapOnly": true }
    ] },
    { "id": "walls", "looks": [
      { "houseType": "defence_wall", "variant": "horizontal", "record": { "tribe": "viking", "house": "Mur h" } }
    ] }
  ],
  "tribes": [{ "tribe": "viking", "set": "viking" }, { "tribe": "frank", "set": "frank" }]
}
```

| Field | Rule |
| --- | --- |
| `version` | exactly 1; unknown fields are errors |
| `sets[].id`, `variant` | `^[a-z][a-z0-9_]*$`; set ids unique |
| `sets[].nation` | a tribe as `rules/tribes/tribetypes.ini` names it (the IR `tribes[].id`); absent for a set every nation shares |
| `looks[].houseType` | an IR building id |
| `looks[].record` | a house record of that tribe, as the pipeline reads `rules/buildings/houses.ini`, that draws the type at one level or more |
| `(set, houseType, variant)` | unique; at most one look of a pair without `variant` |
| record and type | named by at most one look |
| `mapOnly` | the look is placed by maps and scripts, never offered in a build menu |
| upgrade | the upgrade target of a type in a set is in the set, unless the set's nation may not build it (`allowhouse`): that nation's houses stop a level lower |
| stages | a look with more than one stage draws a type its set upgrades from or to no other type |
| sets without a nation | their types have no workers, recipes, stock, shelter, vehicle or collect action |
| footprint and hit points | every look of a type has both, or no look of the type has either (see below) |
| `tribes[]` | every tribe whose `allowhouse` list in `rules/tribes/tribetypes.ini` names a house, once, with the set it builds, whose `nation` is that tribe |
| complete sets | a tribe builds from its set and from every set without a nation; together they offer a look that is not `mapOnly` for every type the tribe allows, and a look for every type the tribe has a house record for |

Look order is palette order; a pair's first look that is not `mapOnly` is its default, the one the
nation builds. A nation builds a type from its own set, else from the first set without a nation. An
upgrade keeps the house's variant where the next tier has it (the unnamed look for an unnamed house),
else takes the look its own house record draws there, else that tier's default look, so a map's original
house keeps its record's line where the set builds the type as another look. A record no look names
cannot be placed by a map.

A look stands on its record's ground; its reserved zone also covers the looks its line reaches up its
upgrade chain, and below it the looks of its own record, else the default looks, so a house keeps clear
the ground it grows into and a map's original house no more.

A look has its record's own hit points (`logichitpoints <level> <points>`) and cost
(`LogicConstructionGoods <level> <good> <good> …`, a good repeated for each unit), both at its first
stage. So a new house beside an old one is priced by editing its own record in
`rules/buildings/houses.ini`, and the old one keeps its numbers, also as a `mapOnly` look:

- The cost of a level is what raising that level takes on top of the ones below it, also in a record that
  draws one upper level alone.
- A house built from scratch at an upper level also costs the levels below it that the nation builds: a
  dearer new first level makes the levels above it dearer from scratch, not their upgrade.
- A record without a cost line costs what the type's first record of the lowest tribe does.

A tower's record may also count a job's posts apart from its type, with `LogicWorker <level> <job> <count>`, a
key of the pack's own: that many of the type's posts for the job stand in this look. It cannot give a job the
type has no post for. The Vikings' towers have fewer archers this way.

## Publication identity

`scripts/data-release.json` pins the entire ZIP SHA-256, and the engine downloads exactly that archive
from `https://opennorthland.org/data/<sha256>.zip`. Every published pack stays available under its hash;
`https://opennorthland.org/data.zip` is the current one. A pack is published before the engine pins it.
The pack schema version and runtime IR version are independent. Change the former for an input
layout change and the latter when generated runtime schemas change.

## Derived character libraries

A character library named `<stem>_variant<number>` uses `<stem>`'s armor, weapon and head team-color
layout. Its frames and animation ranges remain independent. Numbered variants allow appearances
to share palette semantics without overwriting another character's sprite library.

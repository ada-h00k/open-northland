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

## Ids and tables the engine counts on

- The pipeline adds the frost, fire and thunder amulets as goods 66, 90 and 91 with landscape types 103, 110
  and 111 (`stages/ir/engine-amulets.ts`), and the Byzantine catapult as vehicle 10, house type 70 and good
  93 (`stages/ir/engine-vehicles.ts`). The pack keeps these ids free: a row of its own on one of them fails
  the content build.
- Landscape types 88 to 90 are the stone wall.
- House type 22 is the pottery's third level in every nation, as in the original; the wall is type 56, which
  the mod had at 22.
- Tribe 42 is the dragon. A map placement or script spawn of a Byzantine `soldier_spear_wooden` (tribe 3, job
  32) joins as it; a trade opcode naming job 32 still means the spearman.
- The sabre and axe soldiers (jobs 36 to 39) and the axe hero (46) are absent. A map naming them gets the sword
  soldiers and Bjarni (`packages/data/src/catalog/legacy-unit-names.ts`). The crossbowman is job 60.
- No house stock or vehicle cargo lists good 67 `provisions`, which lives only in a soldier's bag.
- `landscapes.cif` has `playerNN soldier 06` to `10`, a tower's flags for many archers, and `playerNN sign 06`,
  the sign of a gatherer posted to a house, beside the original's `01` to `05`
  (`packages/content/src/building-gfx/signs.ts`).
- The engine does not read the `blockingValue` of `Data/logic/armortypes.ini`: what armour takes off a blow is
  in the weapons' damage columns.
- An attack clip wounds on the tick that draws the weapon at the target and looses on the tick that draws the
  string let go, the same ticks in every nation. An event of tick N comes with the picture of tick N + 1. The
  catapult's stone leaves at tick 1, and the renderer raises the arm with it.
- The Saracens' tower is house type 68, which stands in for 40 and 41 (`logicstandsinfor`, below). The Saracen
  `[tribetype]` has no `allowhouse` line for those two but keeps their technology rows, by which one that a map
  places still rises.

## Keys of the pack's own

The original's files have none of these keys, and without one the standard rule applies. The values are in
the pack and in the generated `content/ir.json`. A malformed line fails the content build, except one
without its numbers of the `weapons.ini` keys, `tribeProductionInputGoods`, `logicmaxperplayer`,
`fullspeedlosspct`, `gfxplayerrange` or `GfxChimneyPoint`, which is read past.

`rules/types/weapons.ini`, per row:

| Key | Holds |
| --- | --- |
| `damagevalue 8 <damage>` | the damage to a wild animal; absent, the leather column |
| `damagevalue 9 <damage>` | the damage to a monster with a hide (`monsterHideFlag`); absent, the column of what it wears |
| `arrowblockchance <percent>`, `soundtype_ArrowBlock <sound>` | the arrows from the front or a side its bearer blocks, never a siege shot, and the sound of a block; they come together |
| `damagetakenpct <percent>` | the share of a blow from the front or a side its bearer takes, for a shield; never of a siege shot |
| `attackpacepct <percent>` | the pace of its swing against the clip |
| `reloadaftershot 1` | carried loaded: the clip looses early and loads in the rest, which an order to march or attack waits for |
| `aimbonuspct <points>` | percentage points added to its bearer's chance of a true shot |

`rules/tribes/tribetypes.ini`, per `[tribetype]`, for its trained soldiers:

| Key | Holds |
| --- | --- |
| `soldierDamageTakenPct <armour material> <percent>` | the share of a blow he takes in that armour, 0 for none; above 100 it guards him worse |
| `soldierArrowBlockChance <percent>`, `soldierArrowBlockSound <sound>` | the arrows from the front or a side he blocks himself, rolled after his weapon's own chance; they come together |
| `soldierStepTicks <ticks>` | ticks added to every step, or taken off when negative |

and for its people and houses:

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
| `practiceHouse <house>` | a house where its people practise their own trade |
| `mixedHerdAlongPct <percent> ...`, `mixedHerdLimit <n>` | the chance that one feeding also breeds the second, the third and each next species that holds a pair, and the animals a farm holds over all species; they come together |
| `toBuildHouseNeedWorks <house> <amount> <expType> ...` | the building also waits until one person of the player has done that many works on the named tracks, whatever trade they hold by then; the match's learning slowdown multiplies the amount |
| `houseEnablesHouse <opener> <house>` | the discovery of the first opens the second as well, whatever of its own `toBuildHouseNeed*` rows is missing |

The three rite lines come together, and the temple needs an input shelf for their good after its oil. The
`homeTax` times must fall at least as fast as the families grow, or spreading people over homes would raise
what they pay.

`[logichousetype]` in `rules/types/houses.ini`:

| Key | Holds |
| --- | --- |
| `logicmaxperplayer <n>` | the most houses of the type a seat owns at once, sites included |
| `logicstandsinfor <type>`, one line a type | a house type this one stands in for: where a map's line names that one, this one counts too, and it follows the bans and permissions of the first ([Rule semantics](formats/MAP-FORMAT.md#rule-semantics) 50). A nation with an `allowhouse` line for this type has none for those |
| `logicmarket <purse> <purse a person> <buy %> <sell floor %> <buy ceiling %> <recovery seconds> <talk value> <deal seconds>` | makes the house a market. Its traders stand on the house's `LogicConstructionWorkArea`; a stall is a part of the walk block at most three rows deep with open ground above and below it |
| `logicmarketgood <good> <value> <depth> <sellable>` | a good it trades, which also needs a `logicstock` line; `depth` units sold past the balance halve the price; with 0 for `sellable` it is only bought |
| `logicmarketspoils <soldier> <civilian> <building> <depth>` | the trade value for an enemy killed or 10000 hit points of a building razed; `depth` points of spoils halve the rate of the next ones |
| `logicgame <good> <signs> <skill %>` | its hunters lay signs until so many lead to an animal, brought home as the good; `skill` is how much more a sign is worth at full experience |
| `logicgamesign <landscape type> <action> <times> <heading> ...` | one kind of sign, the action played for it and the headings he turns to, from 0 east clockwise to 5 north-east; with headings the sign lies off along the last one, else at his feet |
| `logicgametribe <tribe> ...`, `logicgameground <climate> <tribe> ...` | the animals, and those of a climate |
| `logicgamesharepct <percent> ...` | what the player's first, second and each next hunter gives, in percent of the first; those past the list give nothing |
| `logicrecipeinput <good> <amount>`, `logicrecipeoutput <good> <amount>` | a recipe written out |
| `logicsandstorm <charge good> <full charge> <radius> <core radius> <call radius> <gather seconds> <seconds> <walk pct> <attack pct> <shot loss pct> <kin walk pct> <kin attack pct> <wander radius> <wander pace>` | the storm a charged house calls within the call radius of one of the seat's fighters; radii in map points, the pace in map points a minute, `kin` for fighters of the house's nation |

Other files:

| Key | Holds |
| --- | --- |
| `tribeProductionInputGoods <tribe> <good> ...` in `[goodtype]` | that nation's inputs in place of the shared ones, a good named once for each unit |
| `GfxEternalFirePoint <level> <x> <y> <flame>` in `[GfxHouse]` | a fire that burns as long as the house stands: 0 blue, 1 yellow |
| `GfxFrontBob <level> <bob> <y>` in `[GfxHouse]` | a bob drawn once more as if it stood `y` pixels below the anchor, so it hides who stands behind it |
| `LogicWorker <level> <job> <count>` in `[GfxHouse]` | see [Building sets](#building-sets) |
| `GfxChimneyPoint <bob> <x> <y> <smoke>` in `[GfxChimneys]`, whose `GfxBobLib` names the body | a chimney opening: 0 a hearth's smoke, 1 a workshop fire's |
| `fullspeedlosspct <percent>` in `[vehicletype]` | the share of its speed a full cart loses, in place of its kind's |
| `fullcrewspeedpct <percent>` in `[vehicletype]` | its speed in percent of its own while every seat is taken; absent, a full crew drives no faster |
| `tribespeedpct`, `tribehitpointspct`, `tribepassengerslots`, `tribedeckarchers`, each `<tribe> <n>`, in `[vehicletype]` | how the type departs for a nation's vehicles: speed and hit points in percent of the type's, passenger slots, and the bowmen who shoot from its deck |
| `gfxplayerrange <n>` in a vehicle's `[jobgraphics]` | the 16 colours of the body's palette, `16n` to `16n + 15`, that take the owner's colour |

## Monster tribes

A `[tribetype]` record in `rules/tribes/tribetypes.ini` is a monster tribe when it holds a
`monsterForm` line; its people then build nothing, fight with the natural weapon at weapon type 1 and
are placed by species. A new monster needs these keys, its records and its graphics, and no engine
change; its people get no personal names, which stay an engine table by tribe. Every key below is the
pack's; the original keeps these rules in its engine.

| Key | Holds |
| --- | --- |
| `monsterForm <job> "<species>"` | one per form, in species order: the job the tribe plays the form as, which an `allowjob` line permits, and the species name a map places it by ([MAP-FORMAT.md "Content names"](formats/MAP-FORMAT.md#content-names)). A species name is unique across all monster tribes, and a tribe plays each job as one form. The form named as the tribe is its own form, which the editor offers first and as the seat's people; the others are listed with their job |
| `monsterHideFlag 1` | a blow takes the weapons' monster column (`damagevalue 9`) |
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

## Map-facing names

The names a map uses for pack records ([MAP-FORMAT.md](formats/MAP-FORMAT.md#content-names)) are
public API from release 0.9.0, so a pack release keeps them:

- A name is added, never renamed or removed. A rename adds the old name to `CONTENT_NAME_ALIASES`
  (`packages/map-format/src/content/aliases.ts`) in the same commit; no map format version changes for it.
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

The missions are maps the pack ships apart, base maps or maps in the map format, so the zip carries none.
The pipeline lists such a campaign after the original ones in `campaigns-index.json`, serves its pictures
under `campaigns/<campaign-id>/presentation/`, and gives each mission the listing type `campaign` alone,
which takes the map out of the free play lists. The campaign's languages are those every mission has a name
in.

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

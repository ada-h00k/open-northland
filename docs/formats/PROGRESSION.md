# Technology and individual qualifications

Technology belongs to a player and tribe. Qualifications belong to an individual worker. Discovering
carpentry does not give every worker the experience needed to become a carpenter.

## Rules and data

The owned CnMod `DataCnmd/tribetypes12/tribetypes.ini` supplies `jobEnables*`, `needfor*`, `trainfor*`,
`toBuildHouseNeedJob` and `toBuildHouseNeedGood`. `Data/logic/humanjobexperiencetypes.ini` identifies
profession-general and product-specific experience tracks. `DataCnmd/types/houses.ini` supplies
`logicSchoolSize`. The pipeline carries the complete lists, including repeated house requirements.

- A worker who qualifies for a profession or product discovers it for that player and tribe. Merely
  starting a map already assigned to a gated profession does not bypass its experience requirement;
  the experience a map grants a placed human (`setexpierence <track> <amount>`, in `needfor*` units,
  ignored for a hero) does count, so a map opens a trade by training the human its edge reads.
  Qualifying for a new profession also exposes its basic products, preventing circular prerequisites
  between a workshop and the first product its future worker can make.
- A building requires every listed profession and product discovery. These are capabilities, not
  quantities in storage. Construction materials remain a separate requirement.
- `toBuildHouseNeedWorks <house> <amount> <expType>...` is our key: the building also waits until one person of
  the player has done that many works on the named tracks, whatever trade they hold by then. The match's
  learning slowdown multiplies the amount as it does a `needfor*` row's.
- Our rule: `houseEnablesHouse <opener> <house>` opens a building with the discovery of another one as
  well, whatever of its own list is missing. The brewery and the drying house open the hive this way, whose
  own list waits for the baker, while the brewer and the dryer come from the herbalist.
- Discoveries persist through retraining, ownership changes, death and save/load. A new owner retains
  its own discoveries and can gain discoveries from the worker it receives.
- Existing buildings keep operating without requiring their construction technology again. A new
  profession requires player availability and the individual qualification. The soldier trade needs
  only the qualification: soldiers are one profession whatever weapon they hold, so anyone who is or
  was a soldier takes it back. A weapon's class is neither discovered nor announced.
- At the start a job with no `needforjob` row and a good no job produces count as discovered for the
  seat's own nations. Such a job, the life stages and the civilian among them, is never recorded or
  announced as a discovery. A computer seat earns its discoveries and meets the experience gates like
  a human; with the match's progression toggle off everything is open for every seat. A job other
  nations discover and this nation's table has no `needforjob` row for, as the brewer of the nations that
  dry spices, stays closed to its people either way, unless a script enables it, while one a map places
  keeps it (project rule). The
  discovery system records discoveries after each tick's commands and mission results, and again
  after its work.
- A seat starts with only the nations it declares unlocked, its roster's and for some computer seats
  their people's (below). Another nation unlocks for good once the seat
  owns an ordinary settler of it, and until then it enables nothing and its settlers discover nothing
  for the seat; a script `Enable*` line still enables the one item it names. Original behavior (read
  from the original's logic, unconfirmed against the running game): a
  player's per-tribe enabled flags start set for its own tribe alone and are set later only by a
  human of that tribe or a script, and never clear. A hero does not unlock his nation (owner ruling,
  since maps hand players foreign heroes; the original's rule for heroes is unconfirmed). The seat
  may place the houses of every unlocked nation and any house a script enabled. The AI builds one
  nation: its roster's, or, when none of its ordinary settlers is of that one at the start, the one most of
  them are of (approximation: the original's choice is unknown). A seat or scene without a roster keeps
  every nation unlocked.
- A product is enabled per worker, by the seat and that worker's own tribe, never by the house's
  tribe (original behavior, same reading). A gate that reads a whole workplace opens when the product is enabled
  for any worker bound to it, or while nobody is for the nation of the house's building set.
- Catalogs without the optional technology table persist discoveries from their profession edges. The
  committed fallback catalog is a smaller approximation of the extracted prerequisites.
- Map Allow grants permission; Enable grants availability and never lifts a ban. Shared gates serve
  placement, upgrades, profession selection, gathering, production, AI and mission goals. EnableGood
  leaves the producing job alone (reading; only a chest reward enables it in the original). House
  discovery enables water for wells, honey for beehives, and meat, leather and wool for animal farms
  (reading of `EnableHouse`). These bindings use owned catalog names at the data boundary.
- A house a nation's technology table names (`toBuildHouseNeedJob`, `toBuildHouseNeedGood`) but its
  `allowhouse` lines leave out is one it only keeps (our rule): no player or strategic AI starts it, while a
  standing house still rises to it once the table's rows are met, and the map's scripted AI puts up one it
  lost or was told to build. A map line that allows or forbids the house decides instead.
- A tower the nation raises instead answers for the towers it only keeps: a map's counts and searches take it
  for them, and the map's lines for the lowest of them hold for it too
  ([Rule semantics](MAP-FORMAT.md#rule-semantics) 50). The computer measures how much defence its settlement
  wants by the garrison of the tower its nation raises in place of the upper one, so it needs as many towers as
  another seat.

## Experience and school

Work experience counts per profession: completed gathering and production credit the one track
their `(job, good)` pairing resolves to, a good-specific record when content has one, else the
profession's general record. The data keeps good-specific records only for the collector, one per
material, so every other profession trains one track for all its products. Construction swings that
actually advance labor credit the builder's general track. A swing at a vehicle, which a workshop trade
builds, counts whole for the unlocks and teaches only the part of an ordinary 800-tick ware its time
takes (our rule): the swing's clip plus the carrying in of the material its steps install. Carrying and
combat retain their existing grant triggers. A requirement sums only its explicitly named tracks.
The no-job-experience mission behavior suppresses accrual through the common grant seam.
Work speed, production efficiency and the strokes a work costs read that same track. Original
behavior: a lookup takes the job's general and matching specialized record, and the retry counter,
experience factor and output amount each substitute the general record when the specialized one is
absent; experience gain credits both. Our rule credits only the resolved record, so a general track
never doubles a material track's count.

An experience record belongs to one profession and up to two goods: in the original the record holds
two good slots, filled across every `good` line in the record, and any id past the second is
discarded.

Our pack keeps a good-specific record only where the profession learns per material (the collector)
and moves a dropped record's `baserepeatcounter` onto the profession's general record (the farmer's
two reaping strokes). Content conversion fails when a good-specific record names a profession the
tribe table does not enable for its good, or when two records claim the same profession and good.

Saved experience uses a factor-scaled encoding: one counted action contributes its track's
`experienceFactor`. The experience curve reads that total in hundredths, so the factor is the track's
learning rate (original behavior: a factor-100 track climbs one curve point per action, wood
collection at 250 two and a half, the builder at 5 one per twenty). Requirement readers and the
details-panel rows divide the factor back out to count actions, which is an approximation: the value
the original compares a `needfor*` gate against is not established. Work counters cap at 10,000
counted actions.

The curve is our rule: `pct = trunc(100 * x * (3 - x) / 2)` with `x = min(1, raw XP / 10000)`, computed in
exact integers: 14 percent after 10 whole works, 28 after 20, 62 after 50 and 100 after 100. The first work
teaches three times as much as the last. The player sees only the percent.
The original's curve was a hyperbola that gave
51 percent after five points and 100 after 162. Where a nation reads more than 100 for a job
(`experienceMaxPct`), the whole curve scales to it, so a Frankish craftsman learns a quarter faster and reads
125 when others read 100.

What the percent buys is our rule. Whatever a unit, a trip or a field leaves over goes toward the next one
(`systems/progression/credit.ts`), so every percent counts and nothing is drawn at random:

- a workshop cycle and a slaughter add `trunc(pct * 15 / 100)` tenths of a unit on top of the recipe
  outputs, plus a worn tool's own tenths (wooden 3, iron 6), banked per good until a whole unit lands on
  the shelf;
- a gatherer's or fisher's unit costs `count / (tool * (1 + pct / 100))` strokes, never below one, with the
  track's `baserepeatcounter` as the count (10 when the record omits it) and the tool factor 1 / 1.25 / 2
  for none, wooden and iron; a builder's swing installs `tool * (1 + pct / 100)` of a building's
  `30 x material units` steps. The original's truncating divisions left stretches of experience that change
  nothing, and gave the iron tool 1.75;
- a reaped field (wheat, herb) drops twice its yield, and a picked mushroom leaves a second one on the
  ground, on `pct` percent of them; on the farmer's two-stroke field a tool adds half its workshop bonus
  to that percent. A fisher lands a second fish on `pct / 2` percent of his catches, which he comes back for;
- a hunter takes up to half as much again from a kill;
- a carrier takes two of one good on `pct` percent of his trips. So does a trader on a route between his
  player's own houses, on foot or between his cart and a door, and at a market he strikes two deals in as
  many of his talks. The right to a pair waits for a trip that finds a second unit, one right at most
  (`systems/progression/pair-lift.ts`). A job its nation names in `carryPairs`, the Egyptian builder's,
  takes two on every trip whatever its experience;
- a scout sees up to 8 nodes farther than his 25, and a priest blesses up to 13 nodes round him instead of
  10, heals up to 75 hitpoints a second instead of 50, and gets up to half as much grace again from an
  offering.

A counted transform stroke on a standing node (tree) that leaves it standing is followed by the same clip
landing nothing, one of the three short idle clips, and a fresh stance drawn at random from the node's work
area, split-up strokes (stone, clay, ore) follow one another in place, and a field's reap stroke (wheat,
herb) ends the farmer's task, who picks the field again and walks in from a fresh stance.

What teaches skill is our rule too, set so that a trade masters its track in about an hour and a half to two
and a half of steady work. A workshop batch teaches one work, half a work more for each input unit past the
first, and a fifth for each unit of a good a house fills by itself (a well's water, a hive's honey). A gathered
unit or a catch teaches by the ticks behind it, so neither skill nor a tool changes the pace; a swing at a road
or wall piece teaches as much as equally long work on a house; a scout, and a trader with a route, learn from
the way they walk, and the scout from a signpost at most once a minute of it; a trader at a market learns from
each deal, a priest from a blessing, from oil he brings to his temple and from an offering. Fighting animals
trains the personal fight counter up to 50 points only.

A carried experience raise (the parchment) doubles what each work teaches and wears by what it added: its
rated uses are raw XP of skill, 5000 for 50 whole works, and a fight unit spends 6 of them. Where a trade
already reads its most, a carried raise serves as a tool beside the one held, weaker than the wooden: a tenth of a
piece to each a workshop makes, a twentieth of a wheat field's crop, and a tenth of the bare-handed pace to
strokes, casts and build swings. It then wears by what the work would have taught, and work no tool helps leaves
it unworn.

A tool wears one of its rated uses per workshop cycle, gathering stroke, cast, build swing or
watering. A track record without `experiencefactor` loads as 100 and without `baserepeatcounter` as 10
(original behavior). The stroke count is banked on the node, where the original keeps it on the worker
(approximation: two workers on one node share its count, and a watering between two reap strokes keeps
it).

Right-click a school with selected workers to choose a civilian profession and one of its products,
the ones without a lesson of their own included, listed in the order the tribe's `jobEnables` rows
unlock them. A product whose course would cost no points is not offered (authored): the collector, a
profession without `trainforjob`, is taught iron and gold only. The player must already know both.
A course costs the profession's `trainforjob` points plus the product's `trainforgood` points, the
profession's also for a pupil who already has it. Each completed exercise animation earns its atomic
event value (one in the mod's `viking_civilist_exercise`), and the course ends on the repetition
after the points are in: a 10-point profession takes 11 repetitions of 28 ticks, a profession with a
30-point product 41. School places are reserved by
active training orders, and a course is refused while the school is full, the target already learned
or the school's door out of the worker's reach; the dialog greys such courses with the reason.
Reissuing the same course keeps its progress (the original restarts the count, an approximation);
choosing another starts a new course. A completed course grants only the chosen qualification, not a
general education currency. The data gives leather armour only an experience threshold, the one crafted
ware without a course; the data pack adds a five-lesson course beside the tunic's, an owner
decision that departs from the original. Changing profession releases the old workplace. Moving cancels the order;
needs can interrupt it without losing progress. A school lost to demolition or another owner cancels
the course. Military recruitment remains the barracks' responsibility.

The qualification lists and active course survive save/load and sub-mission restoration. The
profession picker and production choices read these same qualifications. Discovery notifications
show the local player's newly acquired capabilities; setup discoveries are silent. The details panel
shows the course target and remaining lesson time. `?scene=school` exercises the same course command
and school planner used on custom maps.

## Evidence and fidelity limits

The behavior of the original's job setup, experience and education checks, experience gain,
learn-job and learn-good commands, and technology-tree availability is a hypothesis, unconfirmed
against the running original. The owned readable tables confirm the distinct requirements and general/specialized tracks. They do
not independently prove the lifetime of every flag or all scheduling details.

Remaining approximations:

- A course is stored as its product, taught with the lowest civilian profession that makes it unless
  the pupil's own profession does; the original stores the chosen profession beside the product. A
  course ends when its last repetition does, where the original ends it at that repetition's event
  frame. Lesson timing, interruption and target changes are unobserved in the running original.
- Gathering XP counts extracted units; production XP counts completed batches. Exact original atomic
  triggers and the efficiency curve still require observational comparison. Existing work, combat
  and scout bonus curves remain the documented approximations in the progression helpers.
- Saved natural discoveries use a monotonic lifetime (reading).
  Reset behavior across every original map transition has not been observed.
- The original distinguishes additional individual equipment qualifications. The military and
  equipment rules stand apart from this model.

Tests establish the implemented contract, deterministic continuation and integration. They are not a
claim of complete parity with the original game.

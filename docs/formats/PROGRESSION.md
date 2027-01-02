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
- The data pack adds two keys of its own, `toBuildHouseNeedWorks` and `houseEnablesHouse`
  ([DATA-PACK.md](../DATA-PACK.md#keys-of-the-packs-own)).
- Discoveries persist through retraining, ownership changes, death and save/load. A new owner retains
  its own discoveries and can gain discoveries from the worker it receives.
- Existing buildings keep operating without requiring their construction technology again. A new
  profession requires player availability and the individual qualification. The soldier trade needs
  only the qualification: soldiers are one profession whatever weapon they hold, so anyone who is or
  was a soldier takes it back. A weapon's class is neither discovered nor announced.
- At the start a job with no `needforjob` row and a good no job produces count as discovered for the seat's
  own nations. Such a job, the life stages and the civilian among them, is never recorded or announced as a
  discovery. A computer seat earns its discoveries and meets the experience gates like a human; with the
  match's progression toggle off everything is open for every seat. A job other nations discover and this
  nation's table has no `needforjob` row for, as the brewer of the nations that dry spices, stays closed to
  its people either way, unless a script enables it, while one a map places keeps it (project rule). The
  discovery system records discoveries after each tick's commands and mission results, and again after its
  work.
- A seat starts with only the nations it declares unlocked, its roster's and for some computer seats their
  people's (below). Another nation unlocks for good once the seat owns an ordinary settler of it, and until
  then it enables nothing and its settlers discover nothing for the seat; a script `Enable*` line still
  enables the one item it names. Original behavior (read from the original's logic, unconfirmed against the
  running game): a player's per-tribe enabled flags start set for its own tribe alone and are set later only
  by a human of that tribe or a script, and never clear. A hero does not unlock his nation here, since maps
  hand players foreign heroes; the original's rule for heroes is unconfirmed. The seat may place the houses
  of every unlocked nation and any house a script enabled. The AI builds one nation: its roster's, or, when
  none of its ordinary settlers is of that one at the start, the one most of them are of (approximation: the
  original's choice is unknown). A seat or scene without a roster keeps every nation unlocked.
- A product is enabled per worker, by the seat and that worker's own tribe, never by the house's tribe
  (original behavior, same reading). A gate that reads a whole workplace opens when the product is enabled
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

Work experience counts per profession: completed gathering and production credit the one track their `(job,
good)` pairing resolves to, a good-specific record when content has one, else the profession's general
record. The data keeps good-specific records only for the collector, one per material, so every other
profession trains one track for all its products. Construction swings that actually advance labor credit the
builder's general track. A swing at a vehicle, which a workshop trade builds, counts whole for the unlocks
and teaches by its time (our rule). Carrying and combat retain their existing grant triggers. A requirement
sums only its explicitly named tracks. The no-job-experience mission behavior suppresses accrual through the
common grant seam. Work speed, production efficiency and the strokes a work costs read that same track.
Original behavior: a lookup takes the job's general and matching specialized record, and the retry counter,
experience factor and output amount each substitute the general record when the specialized one is absent;
experience gain credits both. Our rule credits only the resolved record, so a general track never doubles a
material track's count.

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

What follows is our rule; the numbers stand in `packages/sim/src/systems/progression/`:

- A track reads 100 percent after 100 whole works, and the first work teaches three times as much as the last
  (`bonus.ts`). The original's curve was a hyperbola: 51 percent after 5 points and 100 after 162. A nation's
  `experienceMaxPct` scales the whole curve.
- Every percent pays: what a unit, a trip or a field leaves over goes toward the next one, and nothing is
  drawn at random (`credit.ts`).
- A workshop batch teaches more the more inputs it takes, a gathered unit or a catch teaches by the time
  behind it, and a scout, a trader and a priest learn from walking, deals and blessings (`experience.ts`,
  `walk-learning.ts`).
- A carried parchment doubles what a work teaches until it is worn out, and helps as a weak tool once the
  trade can learn no more (`systems/equipment/experience-raise.ts`).

A tool wears one of its rated uses per workshop cycle, gathering stroke, cast, build swing or watering. A
track record without `experiencefactor` loads as 100 and without `baserepeatcounter` as 10 (original
behavior). The stroke count is banked on the node, where the original keeps it on the worker (approximation:
two workers on one node share its count, and a watering between two reap strokes keeps it).

Right-click a school with selected workers to choose a civilian profession and one of its products, the ones
without a lesson of their own included, listed in the order the tribe's `jobEnables` rows unlock them. A
product whose course would cost no points is not offered (authored): the collector, a profession without
`trainforjob`, is taught iron and gold only. The player must already know both. A course costs the
profession's `trainforjob` points plus the product's `trainforgood` points, the profession's also for a
pupil who already has it. Each completed exercise animation earns its atomic event value (one in the mod's
`viking_civilist_exercise`), and the course ends on the repetition after the points are in: a 10-point
profession takes 11 repetitions of 28 ticks, a profession with a 30-point product 41. School places are
reserved by active training orders, and a course is refused while the school is full, the target already
learned or the school's door out of the worker's reach; the dialog greys such courses with the reason.
Reissuing the same course keeps its progress (the original restarts the count, an approximation); choosing
another starts a new course. A completed course teaches the chosen trade or product, the other products of
the trade that ask no more works, and the trades and products its own `needforjob` rows ask for (our rule,
`course-reach.ts`; the original teaches the chosen one alone). The data gives leather armour only an
experience threshold, the one crafted ware without a course; the data pack adds a course of five lessons.
Changing profession releases the old workplace. Moving cancels the order; needs can interrupt it without
losing progress. A school lost to demolition or another owner cancels the course. Military recruitment
remains the barracks' responsibility.

The qualification lists and active course survive save/load and sub-mission restoration. The
profession picker and production choices read these same qualifications. Discovery notifications
show the local player's newly acquired capabilities; setup discoveries are silent. The details panel
shows the course target and remaining lesson time. `?scene=school` exercises the same course command
and school planner used on custom maps.

## Evidence and fidelity limits

The behavior of the original's job setup, experience and education checks, experience gain, learn-job and
learn-good commands, and technology-tree availability is a hypothesis, unconfirmed against the running
original. The owned readable tables confirm the distinct requirements and general/specialized tracks. They
do not independently prove the lifetime of every flag or all scheduling details.

Remaining approximations:

- A course is stored as its product, taught with the lowest civilian profession that makes it unless
  the pupil's own profession does; the original stores the chosen profession beside the product. A
  course ends when its last repetition does, where the original ends it at that repetition's event
  frame. Lesson timing, interruption and target changes are unobserved in the running original.
- Gathering XP counts extracted units, production XP completed batches; the original's exact triggers are
  not confirmed.
- Saved natural discoveries use a monotonic lifetime (reading).
  Reset behavior across every original map transition has not been observed.
- The original distinguishes additional individual equipment qualifications. The military and
  equipment rules stand apart from this model.

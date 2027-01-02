import { z } from 'zod';
import { BuildingLookId } from '../economy/building-sets.js';
import { AtomicId, Provenance, TypeId } from '../record.js';
import { WeaponArrowBlock } from './equipment.js';

export const AtomicBinding = z.strictObject({
  jobType: TypeId,
  atomicId: AtomicId,
  animation: z.string(),
});
export type AtomicBinding = z.infer<typeof AtomicBinding>;

/**
 * Which type table a `tribetypes` `jobEnables<Kind> <jobType> <targetId>` edge's target id belongs to.
 * The four source keys differ only in that table, so they unify into one record keyed by `kind`; a
 * `vehicle` target uses the `logicvehicletype` namespace, distinct from the building one.
 */
export const JobEnablesKind = z.enum(['good', 'house', 'job', 'vehicle']);
export type JobEnablesKind = z.infer<typeof JobEnablesKind>;

export const JobEnables = z.strictObject({
  /** The job whose presence unlocks the target (`jobEnables*`'s first int). */
  jobType: TypeId,
  /** Which type table `targetId` indexes (from the `jobEnables<Kind>` key). */
  kind: JobEnablesKind,
  /** The unlocked target id, keyed within `kind`'s type table (the second int). */
  targetId: TypeId,
});
export type JobEnables = z.infer<typeof JobEnables>;

/**
 * One experience requirement from `tribetypes` `{need,train}for{job,good} <targetId> <amount> <expType>
 * [expType2]`. `experienceTypes` mostly name `humanjobexperiencetypes` ids but span a wider space:
 * `need` lines reach 72/73/75 and `train` lines pay in synthetic "school" markers (observed 57/77), so
 * they are captured without a cross-reference check.
 */
export const JobRequirementKind = z.enum(['need', 'train']);
export type JobRequirementKind = z.infer<typeof JobRequirementKind>;
export const JobRequirementTarget = z.enum(['job', 'good']);
export type JobRequirementTarget = z.infer<typeof JobRequirementTarget>;

export const JobRequirement = z.strictObject({
  /** `need` (XP already accrued) vs `train` (schooling), from the `need`/`train` key prefix. */
  requirement: JobRequirementKind,
  /** `job` vs `good`, from the `forjob`/`forgood` key suffix - which table `targetId` indexes. */
  target: JobRequirementTarget,
  /** The unlocked target id, keyed within `target`'s type table (the first int). */
  targetId: TypeId,
  /** The experience amount required (the second int). */
  amount: z.number().int().nonnegative(),
  /** The experience-type id(s) the amount is measured in (one or two; the third/fourth ints). */
  experienceTypes: z.array(TypeId).default([]),
});
export type JobRequirement = z.infer<typeof JobRequirement>;

/** Works a house waits for (`toBuildHouseNeedWorks <house> <amount> <expType>...`): `amount` repeats summed over
 *  `experienceTypes`, all done by one person. Our rule. */
export const HouseWorks = z.strictObject({
  amount: z.number().int().positive(),
  experienceTypes: z.array(TypeId).min(1),
});
export type HouseWorks = z.infer<typeof HouseWorks>;

/** A monster's fight rules, the same for every form of its tribe. Unset fields keep the common person's
 *  hitpoints, DEFEND start and bare hide. */
export const MonsterRules = z.strictObject({
  /** `monsterHitpoints`. */
  hitpoints: z.number().int().positive().optional(),
  /** `monsterAttackStanceFlag 1`: it starts in ATTACK. */
  startsInAttack: z.boolean().optional(),
  /** `monsterHideFlag 1`: a blow takes the weapon's monster column; one without a hide takes the column of
   *  the material it wears, as on a person. */
  hide: z.boolean().optional(),
});
export type MonsterRules = z.infer<typeof MonsterRules>;

/** One body a monster tribe plays its people as (`monsterForm <job> "<species>"`): the job it takes and
 *  the species a map names it by. */
export const MonsterForm = z.strictObject({ jobType: TypeId, species: z.string().min(1) });
export type MonsterForm = z.infer<typeof MonsterForm>;

/** What makes a `[tribetype]` record a monster tribe: its forms, in species order, and its rules. */
export const MonsterTribe = MonsterRules.extend({ forms: z.array(MonsterForm).min(1) });
export type MonsterTribe = z.infer<typeof MonsterTribe>;

/** The colour of a tribe's blood (`bloodColor`); a tribe without one bleeds a person's red. */
export const BloodColor = z.enum(['red', 'darkred', 'slateblue', 'burgundy']);
export type BloodColor = z.infer<typeof BloodColor>;

/** What a tribe's trained soldiers have by nature. Our rule. */
export const SoldierTraits = z.strictObject({
  /** `soldierDamageTakenPct <armor material> <pct>`: the share of a blow a soldier wearing that material
   *  takes, keyed like a weapon's `damage` by the material in string form (0 none), above 100 where it
   *  guards him worse than others; a material it does not name he takes whole. */
  damageTakenPct: z.record(z.string(), z.number().int().positive()).default({}),
  /** `soldierArrowBlockChance` with `soldierArrowBlockSound`: blocks an arrow from the front or a side as a
   *  shield does, rolled after his weapon's own block. */
  arrowBlock: WeaponArrowBlock.optional(),
  /** `soldierStepTicks`: ticks every step takes on top, or below zero the ticks it takes less. */
  stepTicks: z.number().int().optional(),
});
export type SoldierTraits = z.infer<typeof SoldierTraits>;

/** One `workPacePct <jobType> <pct> [<goodType> ...]` line: the pace of that job's work in percent, on the
 *  listed goods only, or on every work of the job when it lists none. Our rule. */
export const WorkPace = z.strictObject({
  jobType: TypeId,
  pct: z.number().int().positive(),
  goodTypes: z.array(TypeId).default([]),
});
export type WorkPace = z.infer<typeof WorkPace>;

/** How a tribe keeps several species on one farm. Each further species adds less than the one before it, so
 *  a farm's output does not grow in step with its species. Our rule. */
export const MixedHerd = z.strictObject({
  /** `mixedHerdAlongPct <pct> ...`: the chance one feeding also breeds the second, the third and each next
   *  species that holds a pair; a species past the list is bred only by its own feeding. */
  alongPct: z.array(z.number().int().min(0).max(100)).min(1),
  /** `mixedHerdLimit`: the animals a farm holds over all its species; each still ends at its own row's room. */
  limit: z.number().int().positive(),
});
export type MixedHerd = z.infer<typeof MixedHerd>;

/** The rites a nation's temples hold for the grace their priests gather by burning a good. A rite works on
 *  the owner's people all over the map. Our rule. */
export const TempleRitesRule = z.strictObject({
  /** `templeGrace <goodType> <grace> <max>`: the good the priests burn, the grace a unit of it gives, and
   *  the most a seat's temples hold together. */
  goodType: TypeId,
  gracePerUnit: z.number().int().positive(),
  graceMax: z.number().int().positive(),
  /** `divineCareRite <seconds> <percent> <grace>`: how long each soldier may survive one deadly blow, the
   *  hitpoints it leaves him in percent of his max, and what the rite costs a seat of at most ten people. A
   *  larger seat pays more, by a power below one. */
  divineCare: z.strictObject({
    seconds: z.number().int().positive(),
    leftPct: z.number().int().min(1).max(100),
    graceAtTen: z.number().int().positive(),
  }),
  /** `goldenAgeRite <seconds> <tenths> <grace>`: how long, the extra output tenths per finished workshop
   *  cycle of every good but the one the priests burn, which would pay for itself, and the cost likewise. */
  goldenAge: z.strictObject({
    seconds: z.number().int().positive(),
    bonusTenths: z.number().int().positive(),
    graceAtTen: z.number().int().positive(),
  }),
});
export type TempleRitesRule = z.infer<typeof TempleRitesRule>;

/** `homeTax <goodType> <seconds> ...`: the good the working families of a nation's home pay. `seconds[i]` is how
 *  long a home where `i + 1` of them live takes to bring a unit, the last one for any more. A family pays no less
 *  in a fuller home, or spreading people over homes would raise what they pay. Our rule. */
export const HomeTaxRule = z
  .strictObject({
    goodType: TypeId,
    seconds: z.array(z.number().int().positive()).min(1),
  })
  .refine(
    ({ seconds }) => seconds.every((time, i) => i === 0 || time * (i + 1) <= (seconds[i - 1] ?? 0) * i),
    { message: 'a family of a fuller home pays less of the home tax' },
  );
export type HomeTaxRule = z.infer<typeof HomeTaxRule>;

/** What a playable nation does differently from the others. Our rule. Records are keyed by the job,
 *  good or house type in string form. */
export const NationTraits = z.strictObject({
  /** `workPacePct` lines in file order. */
  workPacePct: z.array(WorkPace).default([]),
  /** `carryFreeGoods <jobType> <goodType> ...`: goods a settler of the job carries without the carrying
   *  step tick, keyed by job. */
  carryFreeGoods: z.record(z.string(), z.array(TypeId)).default({}),
  /** `carryPairs <jobType>`: jobs whose settlers may take two of one good on every trip, whatever their
   *  experience. */
  carryPairs: z.array(TypeId).default([]),
  /** `experienceMaxPct <jobType> <pct>`: the experience percent the job reads at mastery, in place of 100. */
  experienceMaxPct: z.record(z.string(), z.number().int().min(100)).default({}),
  /** `fightExperiencePct`: personal fight XP gain in percent. */
  fightExperiencePct: z.number().int().positive().optional(),
  /** `huntCadaverPct`: the cadaver size of an animal its hunter kills, in percent, rounded down. */
  huntCadaverPct: z.number().int().positive().optional(),
  /** `slaughterYieldPct`: the wares its breeder gets from a slaughter, his bonuses included, in percent, each
   *  rounded down to a tenth of a unit. */
  slaughterYieldPct: z.number().int().positive().optional(),
  /** `soldierDrillLimit`: personal fight points below which a soldier may still coin-drill. */
  soldierDrillLimit: z.number().int().positive().optional(),
  /** `jobSightNodes <jobType> <nodes>`: vision radius in half-cell nodes of a grown settler of the job. */
  jobSightNodes: z.record(z.string(), z.number().int().positive()).default({}),
  /** `houseAnyGround <houseType>`: house types it may place on any buildable ground, not only grass. */
  houseAnyGround: z.array(TypeId).default([]),
});
export type NationTraits = z.infer<typeof NationTraits>;

/** What a tribe is: a people that builds, wildlife with an `[animaltype]` record, or a monster tribe, one
 *  with {@link MonsterTribe} forms. */
export const TribeKind = z.enum(['civilization', 'animal', 'monster']);
export type TribeKind = z.infer<typeof TribeKind>;

/** A `[tribetype]` record as the extractor reads it, before the pipeline names its {@link TribeKind}. */
export const TribeRecord = z.strictObject({
  typeId: TypeId,
  id: z.string(),
  name: z.string().optional(),
  /** Reset weapon type (original behavior: a person's weapon resets to type 1). Keeping it equipped
   *  across a monster's body-form job changes is an approximation, not traced for all five body jobs. */
  naturalWeaponType: TypeId.optional(),
  /** Present exactly on a monster tribe. */
  monster: MonsterTribe.optional(),
  /** `ownSkinFlag 1`: its people are drawn in their own colours, never the player's. */
  ownSkin: z.boolean().optional(),
  bloodColor: BloodColor.optional(),
  /** `bloodVolume`: how much it bleeds, in percent of a person's. */
  bloodVolumePct: z.number().int().positive().optional(),
  /** `noFootprintsFlag 1`: its steps leave no mark on the ground. */
  noFootprints: z.boolean().optional(),
  /** Absent for a tribe whose one feeding breeds one species and whose species share one row's room. */
  mixedHerd: MixedHerd.optional(),
  /** Absent for a tribe whose soldiers carry nothing by nature. */
  soldier: SoldierTraits.optional(),
  /** Absent for a tribe without a nation trait. */
  nation: NationTraits.optional(),
  /** `setatomic` bindings in file order - a tribe's atomic→animation vocabulary, per job. */
  atomicBindings: z.array(AtomicBinding).default([]),
  /** `jobEnables*` tech-graph edges in file order, repeated triples included. */
  jobEnables: z.array(JobEnables).default([]),
  /** `{need,train}for{job,good}` XP/schooling requirements in file order. */
  jobRequirements: z.array(JobRequirement).default([]),
  /** Initial allow tables; a synthetic catalog without them is unrestricted. */
  permissions: z
    .strictObject({
      job: z.array(TypeId),
      house: z.array(TypeId),
      good: z.array(TypeId),
    })
    .optional(),
  /** Explicit discovery requirements; a catalog without them discovers along its profession edges. */
  technology: z
    .strictObject({
      houses: z.array(
        z.strictObject({
          house: TypeId,
          jobs: z.array(TypeId),
          goods: z.array(TypeId),
          works: z.array(HouseWorks).default([]),
          /** `houseEnablesHouse <opener> <house>`: the houses whose own discovery opens this one too, whatever
           *  of `jobs` and `goods` is still missing. Our rule. */
          openedBy: z.array(TypeId).min(1).optional(),
        }),
      ),
    })
    .optional(),
  /** `practiceHouse <houseType>`: the houses where this tribe's people practise their own trade. Our rule. */
  practiceHouses: z.array(TypeId).default([]),
  /** The rites its priests hold; absent for a tribe whose priests only bless. */
  templeRites: TempleRitesRule.optional(),
  /** What the families of its homes pay; absent for a tribe that takes no tax. */
  homeTax: HomeTaxRule.optional(),
  /** The building set the tribe builds with; absent for a tribe that builds nothing. */
  buildingSet: BuildingLookId.optional(),
  source: Provenance.optional(),
});
export type TribeRecord = z.infer<typeof TribeRecord>;

export const TribeType = TribeRecord.extend({ kind: TribeKind });
export type TribeType = z.infer<typeof TribeType>;

/**
 * One timed event inside an atomic animation (`event`/`eventx <at> <type> [value]` in
 * `atomicanimations.ini`). `at` is an offset within the animation's `length`; `type` and `value` form an
 * undocumented numeric vocabulary kept raw. `extended` marks the `eventx` variant.
 */
export const AtomicEvent = z.strictObject({
  at: z.number().int().nonnegative(),
  type: z.number().int().nonnegative(),
  value: z.number().int().optional(),
  extended: z.boolean().default(false),
});
export type AtomicEvent = z.infer<typeof AtomicEvent>;

/**
 * Timing and effect data for one named animation from `atomicanimations.ini` (readable in the
 * `culturesnation` mod, `.cif` in the base game). Tribe `setatomic` bindings are not cross-referenced
 * against these names: the mod's readable set is a subset of the base-game animations, so an absent
 * name is not a dangling reference.
 */
export const AtomicAnimation = z.strictObject({
  /** Filesystem-safe slug of `name`. Display-only - it lowercases, so resolve `setatomic` bindings
   *  against `name`, not `id`. */
  id: z.string(),
  /** The animation's exact name - the resolvable key referenced by `tribetypes` `setatomic`. */
  name: z.string(),
  /** Duration in animation ticks (`length`). */
  length: z.number().int().nonnegative().default(0),
  /** Whether the animation may be interrupted mid-play (`interruptable 1` in the source). */
  interruptible: z.boolean().default(false),
  /** Initial facing-direction index (`startdirection`), when the animation pins one. */
  startDirection: z.number().int().nonnegative().optional(),
  /** Timed events in file order (`event`/`eventx` lines). */
  events: z.array(AtomicEvent).default([]),
  source: Provenance.optional(),
});
export type AtomicAnimation = z.infer<typeof AtomicAnimation>;

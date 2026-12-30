import { ANIMAL_PALETTE_BY_TRIBE } from '@open-northland/content/catalog/animal-roster';
import { ATTACK_ATOMIC } from '@open-northland/content/catalog/atomics';
import {
  isMilitaryJob,
  isSoldierJob,
  JOB_CIVILIST,
  JOB_HEROINE_BOW,
  JOB_WOMAN,
} from '@open-northland/content/catalog/jobs';
import { professionDefForJob } from '@open-northland/content/catalog/professions';
import { WEAPON_XP_KEY_BY_TYPE } from '@open-northland/content/catalog/weapon-experience';
import { withGoodOverlays, withShelterCapacity } from '@open-northland/content/real-content';
import {
  type BuildingType,
  type ContentSet,
  type GoodQuantity,
  type HouseWorks,
  type JobType,
  jobsTakingPosts,
  type ObjectHelp,
  postPlayedJob,
  type Recipe,
  type TribeType,
  type VehicleType,
  type WeaponType,
  type WorkerSlot,
} from '@open-northland/data';
import { goodHelp, goodName, houseHelp, messages, tribeName } from '@open-northland/i18n';
import {
  cadaverGoodCycle,
  components,
  DEFAULT_NODE_ROUGHNESS,
  DEFAULT_WATER_ROUGHNESS,
  systems,
  TICKS_PER_SECOND,
} from '@open-northland/sim';
import { PRIMARY_TRIBE } from '@open-northland/world/game/rules';
import type {
  EnabledKind,
  KnowledgeAnimal,
  KnowledgeAnimalWeapon,
  KnowledgeArmor,
  KnowledgeBase,
  KnowledgeBuilding,
  KnowledgeGood,
  KnowledgeHouse,
  KnowledgeHouseOpener,
  KnowledgeJob,
  KnowledgeMeal,
  KnowledgeNamedId,
  KnowledgeRecipe,
  KnowledgeRequirement,
  KnowledgeTech,
  KnowledgeTribe,
  KnowledgeVehicle,
  KnowledgeVehicleNumbers,
  KnowledgeWeapon,
  KnowledgeWorkerName,
  KnowledgeWorkerSlot,
} from '@open-northland/world-view/knowledge/model';

/** Seconds one sim tick lasts at normal speed. */
export const SECONDS_PER_TICK = 1 / TICKS_PER_SECOND;

/** A building's durability as the look `tribe` builds it; null for a type with no life pool or one the
 *  tribe builds no look of. */
export function buildingHitpoints(building: KnowledgeBuilding, tribe: number): number | null {
  return building.houses.get(tribe)?.hitpoints ?? null;
}

/** What one level of a building costs `tribe`, as the look it builds; what the type's looks share for a
 *  tribe that builds none. */
export function buildingCost(building: KnowledgeBuilding, tribe: number): readonly GoodQuantity[] {
  return building.houses.get(tribe)?.cost ?? building.cost;
}

/** What `tribe`'s house of the type waits for, or the first nation's that has it wait for anything; null when it
 *  stands open from the start. */
export function buildingTech(building: KnowledgeBuilding, tribe: number): KnowledgeTech | null {
  return building.tech.get(tribe) ?? building.tech.values().next().value ?? null;
}

/** The goods one level of a building takes from any nation, once each. */
export function buildingCostGoods(building: KnowledgeBuilding): ReadonlySet<number> {
  const costs = [building.cost, ...[...building.houses.values()].map((house) => house.cost)];
  return new Set(costs.flat().map((line) => line.goodType));
}

/** The look each nation builds each building type as, by type, then nation. */
function nationHouses({
  content,
  shownQuantities,
  jobNameByType,
}: Pick<Joins, 'content' | 'shownQuantities' | 'jobNameByType'>): ReadonlyMap<
  number,
  ReadonlyMap<number, KnowledgeHouse>
> {
  const out = new Map<number, Map<number, KnowledgeHouse>>();
  for (const tribe of content.tribes) {
    if (tribe.buildingSet === undefined) continue;
    for (const building of content.buildings) {
      const house = systems.placingHouse(content, building.typeId, tribe.typeId);
      const look = content.buildingLooks[house.look];
      if (look === undefined) continue;
      const houses = out.get(building.typeId) ?? new Map<number, KnowledgeHouse>();
      houses.set(tribe.typeId, {
        footprint: look.footprint,
        hitpoints: look.hitpoints ?? null,
        cost: shownQuantities(look.construction ?? building.construction),
        totalCost: shownQuantities(systems.houseCostOf(content, house)),
        workers: shownPosts(content, look.workers ?? building.workers, jobNameByType),
      });
      out.set(building.typeId, houses);
    }
  }
  return out;
}

const NO_HOUSES: ReadonlyMap<number, KnowledgeHouse> = new Map();

/** `posts` as their holders are drawn: a tower's archer post as the classes of bowmen who take it. */
const shownPosts = (
  content: ContentSet,
  posts: readonly WorkerSlot[],
  jobNameByType: Joins['jobNameByType'],
): readonly KnowledgeWorkerSlot[] =>
  posts.map((post) => {
    const jobType = postPlayedJob(content, post);
    const takers = jobsTakingPosts(content, jobType).map((job) => ({
      jobType: job,
      name: jobNameByType(job),
    }));
    return { jobType, name: jobNameByType(jobType), count: post.count, takers };
  });

/** The posts of a building as `tribe` builds it; what the type's looks share for a tribe that builds none. */
export function buildingWorkers(building: KnowledgeBuilding, tribe: number): readonly KnowledgeWorkerSlot[] {
  return building.houses.get(tribe)?.workers ?? building.workers;
}

const PERCENT = 100;
const NON_GOODS: ReadonlySet<string> = new Set(['anything', 'chest']);
/** A dish is a meal once it leaves the bakery, so the goods graph runs a meal through its dish. A recipe
 *  input or a bag form naming the meal takes any dish of its kind, so its line keeps the meal's name. */
const DISH_OF_MEAL: ReadonlyMap<string, string> = new Map([
  ['food_simple', 'bread'],
  ['food_extra', 'candy'],
]);
/** Goods no list shows: a meal, reached only from the lines that name it, and goods nothing makes. */
const HIDDEN_GOODS: ReadonlySet<string> = new Set([...DISH_OF_MEAL.keys(), 'sausage', 'fruit']);
const BREEDER_JOB_ID = 'breeder';
/** A building shoots it on its own clock, set by who shelters inside, so its row's clip times nothing. */
const SHELTER_WEAPON = 'house_bow';

/** The edible a dish eaten on the candy slot turns into. */
const CANDY_MEAL_GOOD = 'food_extra';

type Names = Readonly<Record<string, string | undefined>>;

function jobNameOf(row: JobType): string {
  const { heroNames, profession, roleNames, hud } = messages();
  const heroes: Names = heroNames;
  const classes: Names = hud.groupPanel.soldierClass;
  const trades: Names = profession;
  const roles: Names = roleNames;
  const roster = professionDefForJob(row.typeId);
  return (
    heroes[row.id] ??
    classes[row.id] ??
    (roster === undefined ? undefined : profession[roster.key]) ??
    trades[row.id] ??
    roles[row.id] ??
    row.name ??
    row.id
  );
}

function buildingNameOf(row: BuildingType): string {
  const names: Names = messages().building;
  return names[row.id] ?? row.id;
}

/** The trades and the goods only other playable tribes have, each with the first of them, whose rows its card
 *  reads (the Saracens' and Egyptians' dryer, the Franks' crossbow). */
type Foreign = Readonly<Record<'job' | 'good', ReadonlyMap<number, TribeType>>>;

/** The lookups every builder below shares: names by type id and the meal-to-dish fold. */
interface Joins {
  readonly content: ContentSet;
  readonly help: ObjectHelp | null;
  /** The tribe whose requirement and technology rows the reference shows. */
  readonly reference: TribeType | undefined;
  readonly foreign: Foreign;
  readonly typeOfGood: ReadonlyMap<string, number>;
  readonly shownType: (typeId: number) => number;
  readonly shownQuantities: (rows: readonly GoodQuantity[]) => GoodQuantity[];
  readonly goodNameOf: (typeId: number) => string;
  readonly jobNameByType: (typeId: number) => string;
  readonly houseNameByType: (typeId: number) => string;
}

function createJoins(content: ContentSet, help: ObjectHelp | null): Joins {
  const goodRows = new Map(content.goods.map((g) => [g.typeId, g]));
  const typeOfGood = new Map(content.goods.map((g) => [g.id, g.typeId]));
  const jobRows = new Map(content.jobs.map((j) => [j.typeId, j]));
  const houseRows = new Map(content.buildings.map((b) => [b.typeId, b]));
  const shownType = (typeId: number): number => {
    const row = goodRows.get(typeId);
    const dish = row === undefined ? undefined : DISH_OF_MEAL.get(row.id);
    return dish === undefined ? typeId : (typeOfGood.get(dish) ?? typeId);
  };
  const named = <T>(row: T | undefined, typeId: number, name: (row: T) => string): string =>
    row === undefined ? `#${typeId}` : name(row);
  const reference = content.tribes.find((t) => t.typeId === PRIMARY_TRIBE);
  return {
    content,
    help,
    reference,
    foreign: { job: foreignTo(content, reference, 'job'), good: foreignTo(content, reference, 'good') },
    typeOfGood,
    shownType,
    shownQuantities: (rows) => rows.map((row) => ({ goodType: shownType(row.goodType), amount: row.amount })),
    goodNameOf: (typeId) => named(goodRows.get(shownType(typeId)), typeId, (row) => goodName(row)),
    jobNameByType: (typeId) => named(jobRows.get(typeId), typeId, jobNameOf),
    houseNameByType: (typeId) => named(houseRows.get(typeId), typeId, buildingNameOf),
  };
}

/** What a meal on `atomicId` is worth, off the clip the common settler plays for it. */
function mealOfAtomic({ content, reference }: Joins, atomicId: number): KnowledgeMeal | null {
  const clip = reference?.atomicBindings.find(
    (b) => b.jobType === JOB_CIVILIST && b.atomicId === atomicId,
  )?.animation;
  if (clip === undefined) return null;
  const percentOf = (channel: number): number =>
    (systems.atomicEventChannelDelta(content, clip, channel) * PERCENT) / systems.NEED_RESERVE_UNITS;
  const hungerPct = percentOf(systems.ATOMIC_EVENT_CHANNEL.HUNGER);
  return {
    hungerPct,
    homeHungerPct: hungerPct * systems.AT_HOME_FACTOR,
    leisurePct: percentOf(systems.ATOMIC_EVENT_CHANNEL.LEISURE),
  };
}

/** Reads one animal's slaughter off the reference tribe's breeder clip, the data the sim lands it from, or
 *  for a species the reference tribe does not keep, off the first playable tribe's clip that slays it. */
function slaughterYielder({ content, reference }: Joins): (goodType: number) => readonly GoodQuantity[] {
  const breeder = content.jobs.find((j) => j.id === BREEDER_JOB_ID);
  if (breeder === undefined || reference === undefined) return () => [];
  const others = systems.playableTribes(content).filter((t) => t.typeId !== reference.typeId);
  const keepers = [reference.typeId, ...others.map((t) => t.typeId)];
  return (goodType) => {
    for (const tribe of keepers) {
      const settler = systems.playedIdentity(tribe, breeder.typeId);
      const amounts = systems.slayYield({ content }, settler, goodType);
      if (amounts.size > 0) return [...amounts].map(([good, amount]) => ({ goodType: good, amount }));
    }
    return [];
  };
}

function buildGoods(joins: Joins): KnowledgeGood[] {
  const { content, help, shownQuantities } = joins;
  // A hunters' house dresses game into goods every nation has from its slaughter.
  const madeByRecipe = new Set(
    content.buildings
      .filter((b) => b.game === undefined)
      .flatMap((b) => b.recipes.flatMap((r) => r.outputs.map((o) => o.goodType))),
  );
  const plainMeal = mealOfAtomic(joins, systems.EAT_ATOMIC_ID);
  const candyMeal = mealOfAtomic(joins, systems.EAT_CANDY_ATOMIC_ID);
  const slaughterYield = slaughterYielder(joins);
  return content.goods
    .filter((g) => !NON_GOODS.has(g.id) && (!HIDDEN_GOODS.has(g.id) || DISH_OF_MEAL.has(g.id)))
    .map(withGoodOverlays)
    .map((g) => {
      const edibleForm = systems.EDIBLE_FORM_BY_DISH.get(g.id) ?? null;
      const eatenAs = edibleForm ?? (DISH_OF_MEAL.has(g.id) ? g.id : null);
      return {
        typeId: g.typeId,
        id: g.id,
        name: goodName(g),
        help: help?.goods[g.typeId] ?? goodHelp(g.id) ?? null,
        producedOnMap: g.classification.producedOnMap,
        gathering: g.gathering ?? null,
        farming: g.farming ?? null,
        homeQuality: g.homeQuality ?? null,
        vehicleHouse: g.vehicleHouse ?? null,
        slaughterInputs: madeByRecipe.has(g.typeId) ? [] : shownQuantities(g.productionInputs),
        animalTribe: systems.livestockTribeOfGood(content, g.typeId),
        slaughterYield: slaughterYield(g.typeId),
        edibleForm,
        equip: g.equip ?? null,
        meal: eatenAs === null ? null : eatenAs === CANDY_MEAL_GOOD ? candyMeal : plainMeal,
      };
    });
}

const NO_TECH: ReadonlyMap<number, KnowledgeTech> = new Map();

function buildBuildings(joins: Joins): KnowledgeBuilding[] {
  const { content, help, shownType, shownQuantities, goodNameOf, jobNameByType } = joins;
  const openers = houseOpeners(content);
  const knowledgeRecipe = (r: Recipe): KnowledgeRecipe => ({
    inputs: shownQuantities(r.inputs),
    namedInputs: r.inputs,
    outputs: shownQuantities(r.outputs),
    madeGood: r.outputs[0]?.goodType ?? null,
    fallbackTicks: r.ticks,
  });
  const requirementOf = requirementNamer(content);
  const techs = new Map<number, Map<number, KnowledgeTech>>();
  for (const tribe of systems.playableTribes(content)) {
    for (const { house, jobs, goods, works } of tribe.technology?.houses ?? []) {
      const byTribe = techs.get(house) ?? new Map<number, KnowledgeTech>();
      techs.set(house, byTribe);
      byTribe.set(tribe.typeId, {
        jobs: jobs.map((id) => ({ id, name: jobNameByType(id) })),
        goods: goods.map((id) => ({ id: shownType(id), name: goodNameOf(id) })),
        houses: openers.get(house) ?? [],
        works: works.map((row) => requirementOf('need', row)),
      });
    }
  }
  const houses = nationHouses({ content, shownQuantities, jobNameByType });
  const canFall = new Set(
    content.buildingLooks.filter((l) => l.hitpoints !== undefined).map((l) => l.typeId),
  );
  return content.buildings.map(withShelterCapacity).map((b) => ({
    typeId: b.typeId,
    id: b.id,
    name: buildingNameOf(b),
    kind: b.kind,
    row: b,
    help: help?.houses[b.typeId] ?? houseHelp(b.id) ?? null,
    homeSize: b.homeSize,
    furnishedFamilies: b.furnishedFamilies,
    schoolSize: b.schoolSize ?? 0,
    shelterCapacity: b.shelterCapacity,
    canFall: canFall.has(b.typeId),
    houses: houses.get(b.typeId) ?? NO_HOUSES,
    upgradeTarget: b.upgradeTarget ?? null,
    workers: shownPosts(content, b.workers, jobNameByType),
    cost: shownQuantities(b.construction),
    produces: b.produces.map(shownType),
    recipes: b.recipes.map(knowledgeRecipe),
    nationRecipes: (b.nationRecipes ?? []).map((entry) => ({
      nations: entry.nations,
      recipe: knowledgeRecipe(entry.recipe),
    })),
    stock: b.stock.map((s) => ({ goodType: s.goodType, capacity: s.capacity })),
    tech: techs.get(b.typeId) ?? NO_TECH,
  }));
}

/** House type -> the houses that open it with their own discovery, in any playable nation. */
function houseOpeners(content: ContentSet): ReadonlyMap<number, readonly KnowledgeHouseOpener[]> {
  const openers = new Map<number, Map<number, KnowledgeNamedId[]>>();
  for (const tribe of systems.playableTribes(content)) {
    for (const { house, openedBy } of tribe.technology?.houses ?? []) {
      for (const opener of openedBy ?? []) {
        const byOpener = openers.get(house) ?? new Map<number, KnowledgeNamedId[]>();
        openers.set(house, byOpener);
        const { typeId, name } = tribeRow(tribe);
        byOpener.set(opener, [...(byOpener.get(opener) ?? []), { id: typeId, name }]);
      }
    }
  }
  return new Map(
    [...openers].map(([house, byOpener]) => [
      house,
      [...byOpener].map(([opener, tribes]) => ({ house: opener, tribes })),
    ]),
  );
}

/** The name an experience requirement shows; the fight buckets have no track row, and a school course's
 *  marker names nothing, so it has no name. */
function experienceNamer(content: ContentSet): (typeId: number) => string | undefined {
  const tracks = new Map(content.jobExperience.map((track) => [track.typeId, track]));
  const labels: Names = messages().hud.trackLabels;
  const trades: Names = messages().knowledge.entry.experience;
  const fights = messages().hud.weaponXp;
  return (typeId) => {
    const fightKey = WEAPON_XP_KEY_BY_TYPE.get(typeId);
    if (fightKey !== undefined) return fights[fightKey];
    const track = tracks.get(typeId);
    return track === undefined ? undefined : (labels[track.id] ?? trades[track.id]);
  };
}

interface Requirements {
  readonly job: Map<number, KnowledgeRequirement[]>;
  readonly good: Map<number, KnowledgeRequirement[]>;
}

/** What the permissions of the reference tribe leave out and another playable tribe's admit, each with the
 *  first such tribe; none when the reference admits everything. A vehicle's own job is no trade. */
function foreignTo(
  content: ContentSet,
  reference: TribeType | undefined,
  kind: keyof Foreign,
): Map<number, TribeType> {
  const foreign = new Map<number, TribeType>();
  const own = reference?.permissions?.[kind];
  if (own === undefined) return foreign;
  const skipped = new Set(kind === 'job' ? content.vehicles.map((vehicle) => vehicle.jobId) : []);
  for (const tribe of systems.playableTribes(content)) {
    for (const typeId of tribe.permissions?.[kind] ?? []) {
      if (!own.includes(typeId) && !skipped.has(typeId) && !foreign.has(typeId)) foreign.set(typeId, tribe);
    }
  }
  return foreign;
}

/** The reference tribe's rows, with those of a foreign good or trade read from the tribe that has it. A row
 *  naming both goes by its good, so the armourer's rows stay the reference's and the crossbow's do not. */
function peopleRows<Row>(
  { reference, foreign }: Joins,
  rowsOf: (tribe: TribeType) => readonly Row[],
  subjectOf: (row: Row) => Readonly<Record<keyof Foreign, number | undefined>>,
): Row[] {
  const ownerOf = (row: Row): TribeType | undefined => {
    const { good, job } = subjectOf(row);
    return (
      (good === undefined ? undefined : foreign.good.get(good)) ??
      (job === undefined ? undefined : foreign.job.get(job)) ??
      reference
    );
  };
  const tribes = new Set([reference, ...foreign.job.values(), ...foreign.good.values()]);
  return [...tribes].flatMap((tribe) =>
    tribe === undefined ? [] : rowsOf(tribe).filter((row) => ownerOf(row) === tribe),
  );
}

/** A threshold as Knowledge names it: its tracks and the jobs whose practice counts toward it. */
function requirementNamer(content: ContentSet) {
  const experienceName = experienceNamer(content);
  const trackJob = new Map(content.jobExperience.map((track) => [track.typeId, track.jobType]));
  return (route: KnowledgeRequirement['route'], row: HouseWorks): KnowledgeRequirement => ({
    route,
    amount: row.amount,
    experience: row.experienceTypes.flatMap((id) => experienceName(id) ?? []),
    fromJobs: [...new Set(row.experienceTypes.flatMap((id) => trackJob.get(id) ?? []))],
  });
}

function buildRequirements(joins: Joins): Requirements {
  const { content } = joins;
  const requirementOf = requirementNamer(content);
  const rows: Requirements = { job: new Map(), good: new Map() };
  const tribeRows = peopleRows(
    joins,
    (tribe) => tribe.jobRequirements,
    (r) => ({ job: undefined, good: undefined, [r.target]: r.targetId }),
  );
  for (const r of tribeRows) {
    // A fighter trade reads no experience row: a soldier's or hero's trade has no practice gate.
    if (r.target === 'job' && systems.isFighterJob(content, r.targetId)) continue;
    const table = rows[r.target];
    const held = table.get(r.targetId) ?? [];
    table.set(r.targetId, held);
    held.push(requirementOf(r.requirement, r));
  }
  return rows;
}

interface TechEdges {
  readonly enables: Map<number, Map<EnabledKind, KnowledgeNamedId[]>>;
  readonly goodTrades: Map<number, KnowledgeWorkerName[]>;
}

function buildTechEdges(joins: Joins): TechEdges {
  const { content, shownType, goodNameOf, houseNameByType, jobNameByType } = joins;
  // A storm's charge is made by its house's own crew; another trade its row names only discovers it.
  const chargeCrews = new Map(
    content.buildings.flatMap(({ sandstorm, workers }) =>
      sandstorm === undefined ? [] : [[sandstorm.chargeGood, workers.map((w) => w.jobType)] as const],
    ),
  );
  const edges: TechEdges = { enables: new Map(), goodTrades: new Map() };
  const named = (kind: EnabledKind, targetId: number): KnowledgeNamedId => {
    if (kind === 'good') return { id: shownType(targetId), name: goodNameOf(targetId) };
    return { id: targetId, name: kind === 'house' ? houseNameByType(targetId) : jobNameByType(targetId) };
  };
  const rows = peopleRows(
    joins,
    (tribe) => tribe.jobEnables,
    (row) => ({ job: row.jobType, good: row.kind === 'good' ? row.targetId : undefined }),
  );
  for (const { kind, jobType, targetId } of rows) {
    if (kind === 'vehicle') continue;
    if (kind === 'good' && chargeCrews.get(targetId)?.includes(jobType) === false) continue;
    const byKind = edges.enables.get(jobType) ?? new Map<EnabledKind, KnowledgeNamedId[]>();
    edges.enables.set(jobType, byKind);
    byKind.set(kind, [...(byKind.get(kind) ?? []), named(kind, targetId)]);
    if (kind === 'good') {
      const trades = edges.goodTrades.get(targetId) ?? [];
      edges.goodTrades.set(targetId, trades);
      trades.push({ jobType, name: jobNameByType(jobType) });
    }
  }
  return edges;
}

function buildJobs(joins: Joins, requirements: Requirements, edges: TechEdges): KnowledgeJob[] {
  const permitted = joins.reference?.permissions?.job;
  return joins.content.jobs
    .filter(
      (j) =>
        // A foreign trade may sit past the people's numbers, as the dryer does past the animals'.
        joins.foreign.job.has(j.typeId) ||
        (j.typeId >= JOB_WOMAN &&
          // A trade our pack adds sits past the vehicles' numbers.
          (j.typeId <= JOB_HEROINE_BOW || j.baseJob === JOB_CIVILIST || isSoldierJob(j.typeId)) &&
          (permitted === undefined || permitted.includes(j.typeId))),
    )
    .map((j) => ({
      typeId: j.typeId,
      id: j.id,
      name: jobNameOf(j),
      baseJob: j.baseJob ?? null,
      needsReligion: j.needsReligion ?? false,
      // The school refuses fighter trades, whatever their `train` rows say.
      requirements: (requirements.job.get(j.typeId) ?? []).filter(
        (r) => r.route === 'need' || !isMilitaryJob(j.typeId),
      ),
      enables: Object.fromEntries(edges.enables.get(j.typeId) ?? []),
    }));
}

function weaponRow(joins: Joins, tribe: TribeType, w: WeaponType): KnowledgeWeapon {
  const { content, shownType, goodNameOf, jobNameByType } = joins;
  const clipName = tribe.atomicBindings.find(
    (b) => b.jobType === w.jobType && b.atomicId === ATTACK_ATOMIC,
  )?.animation;
  const clip = content.atomicAnimations.find((a) => a.name === clipName);
  const blows = (clip?.events ?? []).filter((e) => e.type === systems.ATOMIC_EVENT_TYPE_ATTACK).length;
  const permitted = tribe.permissions?.job;
  return {
    typeId: w.typeId,
    id: w.id,
    jobType: w.jobType ?? null,
    jobName: w.jobType === undefined ? null : jobNameByType(w.jobType),
    goodType: w.goodType === undefined ? null : shownType(w.goodType),
    goodName: w.goodType === undefined ? null : goodNameOf(w.goodType),
    mainType: w.mainType ?? null,
    weight: w.weight,
    minRange: w.minRange,
    maxRange: w.maxRange,
    damage: w.damage,
    clipTicks:
      w.id === SHELTER_WEAPON || clip === undefined
        ? null
        : components.pacedTicks(clip.length, w.attackPacePct ?? components.FULL_PACE_PCT),
    blows: Math.max(1, blows),
    usable: w.jobType === undefined || permitted === undefined || permitted.includes(w.jobType),
    arrowBlockPct: w.arrowBlock?.chancePct ?? null,
    damageTakenPct: w.damageTakenPct ?? null,
    aimBonusPct: w.aimBonusPct ?? null,
  };
}

function buildWeapons(
  joins: Joins,
  tribes: readonly TribeType[],
): ReadonlyMap<number, readonly KnowledgeWeapon[]> {
  return new Map(
    tribes.map((tribe) => [
      tribe.typeId,
      joins.content.weapons
        .filter((w) => w.tribeType === tribe.typeId)
        .map((w) => weaponRow(joins, tribe, w)),
    ]),
  );
}

/** The nations allowed each good a house makes, where the content forbids it to some of `playable`. */
function goodMakers(
  { content, shownType }: Joins,
  playable: readonly TribeType[],
): Map<number, ReadonlySet<number>> {
  const makers = new Map<number, ReadonlySet<number>>();
  const made = new Set(
    content.buildings.flatMap((b) => b.recipes.flatMap((r) => r.outputs.map((o) => o.goodType))),
  );
  for (const goodType of made) {
    const allowed = playable.filter((tribe) => tribe.permissions?.good.includes(goodType) ?? true);
    if (allowed.length === playable.length) continue;
    const tribes = new Set(allowed.map((tribe) => tribe.typeId));
    // Under the content's own type, which a recipe names, and the type the reference shows it as.
    makers.set(goodType, tribes);
    makers.set(shownType(goodType), tribes);
  }
  return makers;
}

/** Whether `tribe` may make good `goodType` in its houses. */
export function nationMakes(base: KnowledgeBase, tribe: number, goodType: number): boolean {
  return base.goodMakers.get(goodType)?.has(tribe) ?? true;
}

function tribeRow(tribe: TribeType): KnowledgeTribe {
  const peoples: Readonly<Record<string, string | undefined>> = messages().knowledge.entry.nation.names;
  return {
    typeId: tribe.typeId,
    name: peoples[tribe.id] ?? tribeName(tribe.typeId, tribe.name ?? tribe.id),
    soldier: tribe.soldier ?? null,
  };
}

function armorRows({ content, goodNameOf }: Joins): KnowledgeArmor[] {
  return content.armor.map((a) => ({
    typeId: a.typeId,
    goodType: a.goodType ?? null,
    name: a.goodType === undefined ? a.id : goodNameOf(a.goodType),
    material: a.materialType ?? null,
    weight: a.weight,
  }));
}

function vehicleRows({ content, typeOfGood, goodNameOf, jobNameByType }: Joins): KnowledgeVehicle[] {
  // A cart waiting for its draught animal is a stage of the harnessed one, never a vehicle of its own.
  return content.vehicles
    .filter((v) => v.draggingAnimalTribe === undefined)
    .map((v) => {
      const good = typeOfGood.get(v.id);
      const ship = systems.isShipVehicle(v);
      const siege = systems.isSiegeVehicle(v);
      const period = systems.vehicleMovePeriod(
        ship ? DEFAULT_WATER_ROUGHNESS : DEFAULT_NODE_ROUGHNESS,
        siege,
        v.drivePct,
      );
      return {
        id: v.id,
        name: good === undefined ? (v.name ?? v.id) : goodNameOf(good),
        vehicleClass: ship ? 'ship' : siege ? 'siege' : 'cart',
        jobType: v.jobId,
        stockSlots: v.stockSlots,
        passengerSlots: v.passengerSlots,
        hitpoints: v.hitpoints,
        commander: v.commanderJob === undefined ? null : jobNameByType(v.commanderJob),
        commanderJob: v.commanderJob ?? null,
        moveTicks: period,
        tribes: Object.fromEntries(
          Object.keys(v.tribes).map((key) => [key, tribeVehicleNumbers(v, Number(key), period)] as const),
        ),
        shotDamagePct: v.shotDamagePct ?? null,
      };
    });
}

function tribeVehicleNumbers(vehicle: VehicleType, tribe: number, period: number): KnowledgeVehicleNumbers {
  return {
    passengerSlots: systems.tribePassengerSlots(vehicle, tribe),
    hitpoints: systems.tribeVehicleHitpoints(vehicle, tribe),
    moveTicks: (period * PERCENT) / systems.tribeVehicleSpeedPct(vehicle, tribe),
  };
}

/** An animal's own attack, off the weapon rows its tribe owns; a peaceful animal has none. */
function animalWeapon(content: ContentSet, tribe: number): KnowledgeAnimalWeapon | null {
  const weapon = content.weapons.find((w) => w.tribeType === tribe);
  return weapon === undefined
    ? null
    : { damage: weapon.damage, minRange: weapon.minRange, maxRange: weapon.maxRange };
}

/** The goods `size` plucks of a carcass yield, walking the cycle the sim's hunter harvests. */
function carcassYield(cycle: readonly number[], size: number): GoodQuantity[] {
  const amounts = new Map<number, number>();
  for (let pluck = 0; pluck < size && cycle.length > 0; pluck++) {
    const goodType = cycle[pluck % cycle.length];
    if (goodType !== undefined) amounts.set(goodType, (amounts.get(goodType) ?? 0) + 1);
  }
  return [...amounts].map(([goodType, amount]) => ({ goodType, amount }));
}

function animalRows({ content }: Joins): KnowledgeAnimal[] {
  const cycle = cadaverGoodCycle(content);
  const tribes = new Map(content.tribes.map((t) => [t.typeId, t]));
  // A species with no body look draws nothing, and neither a map, a script nor a chest places one.
  const species = new Map(
    content.animals
      .filter((a) => a.hitpointsAdult > 0 && ANIMAL_PALETTE_BY_TRIBE.has(a.tribeType))
      .map((a) => [a.tribeType, a]),
  );
  return [...species.values()].map((a) => {
    const weapon = animalWeapon(content, a.tribeType);
    const tribe = tribes.get(a.tribeType);
    return {
      tribe: a.tribeType,
      name: tribeName(a.tribeType, tribe?.name ?? tribe?.id ?? a.id),
      hitpoints: a.hitpointsAdult,
      hitpointsYoung: a.hitpointsBaby,
      // An animal with no weapon row never swings, whatever its flag says.
      aggressive: a.aggressive && weapon !== null,
      getAngry: a.getAngry,
      angryTicks: a.angryGameTime,
      catchable: a.catchable,
      huntable: a.warrantable && !a.aggressive && a.hitpointsAdult < systems.HUNT_PREY_SCORE_CEILING,
      moveSpeed: a.moveSpeed,
      runSpeed: a.runSpeed,
      groupSize: a.maximumGroupSize,
      leash: a.maximumDistanceToStayPoint,
      weapon,
      carcass: carcassYield(cycle, a.maximumCadaverSize),
    };
  });
}

/** The goods by type, each meal's type answering with its dish. */
function goodsByType(
  goods: readonly KnowledgeGood[],
  typeOfGood: ReadonlyMap<string, number>,
): ReadonlyMap<number, KnowledgeGood> {
  const byType = new Map(goods.map((g) => [g.typeId, g]));
  for (const [meal, dish] of DISH_OF_MEAL) {
    const type = typeOfGood.get(meal);
    const shown = goods.find((g) => g.id === dish);
    if (type !== undefined && shown !== undefined) byType.set(type, shown);
  }
  return byType;
}

/**
 * The typed, localized reference over `content`, decoded or merged alike: the app's clean-room overlays
 * apply to each row. Names are read once, so a language change needs a new base.
 */
export function createKnowledgeBase(content: ContentSet, help: ObjectHelp | null = null): KnowledgeBase {
  const joins = createJoins(content, help);
  const everyGood = buildGoods(joins);
  const goods = everyGood.filter((g) => !HIDDEN_GOODS.has(g.id));
  const meals = everyGood.filter((g) => DISH_OF_MEAL.has(g.id));
  const buildings = buildBuildings(joins);
  const requirements = buildRequirements(joins);
  const edges = buildTechEdges(joins);
  const jobs = buildJobs(joins, requirements, edges);
  const playable = systems.playableTribes(content);
  return {
    content,
    tribes: playable.map(tribeRow),
    goods,
    buildings,
    jobs,
    weapons: buildWeapons(joins, playable),
    armor: armorRows(joins),
    vehicles: vehicleRows(joins),
    animals: animalRows(joins),
    goodRequirements: requirements.good,
    goodTrades: edges.goodTrades,
    goodMakers: goodMakers(joins, playable),
    goodById: new Map(everyGood.map((g) => [g.id, g])),
    goodByType: goodsByType(goods, joins.typeOfGood),
    mealByType: new Map(meals.map((g) => [g.typeId, g])),
    buildingById: new Map(buildings.map((b) => [b.id, b])),
    buildingByType: new Map(buildings.map((b) => [b.typeId, b])),
    jobById: new Map(jobs.map((j) => [j.id, j])),
    jobByType: new Map(jobs.map((j) => [j.typeId, j])),
  };
}

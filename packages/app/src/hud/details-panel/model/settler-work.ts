import { JOB_PRIEST } from '@open-northland/content/catalog/jobs';
import { formatMessage, messages } from '@open-northland/i18n';
import { components, entityById, TICKS_PER_SECOND, type WorldSnapshot } from '@open-northland/sim';
import { buildingDef, buildingTitle } from '@open-northland/world/game/names';
import {
  buildingTypeOf,
  learningGateOf,
  num,
  type SnapshotEntity,
} from '@open-northland/world/game/snapshot/index';
import { technologyLabel } from '@open-northland/world/game/technology';
import {
  type BuildingDef,
  type Comp,
  goodDef,
  goodLabel,
  isCarrierJob,
  PRODUCTION_UNLIMITED,
  type UnitPanelModelContext,
} from './context.js';
import { type GoodGate, HIDDEN, harvestableGoodsFor, settlerGoodGate } from './good-gate.js';
import { type TempleGraceModel, templeGraceModel } from './temple-rites.js';

/** Where the settler works: a building the link selects, or a place with no building (a work flag). */
export interface SettlerPlace {
  readonly id: number | null;
  readonly label: string;
}

/** One row of what a worker is set to do. */
export interface WorkChoiceRow {
  readonly goodId?: string;
  readonly label: string;
  /** Why the settler may not make it yet (the tooltip of its lock), null once earned. */
  readonly locked: string | null;
  /** The product's counter, 0..`PRODUCTION_UNLIMITED`, for a crafted and a gathered good alike; a priest's
   *  task holds one of the two ends. */
  readonly count: number;
}

/** One product row: a good the trade may make or gather here. */
export interface SettlerProductionRow extends WorkChoiceRow {
  readonly goodType: number;
}

/** One task of a priest whose temple holds rites, on or off. */
export interface PriestTaskRow extends WorkChoiceRow {
  readonly task: components.PriestTask;
  /** What the task does. */
  readonly tooltip: string;
}

/** The Production section: a craft operator's products in recipe order, or a gatherer's goods in catalog
 *  order, each with its counter; or a priest's tasks. */
export type SettlerProductionModel =
  | { readonly kind: 'craft' | 'gather'; readonly rows: readonly SettlerProductionRow[] }
  | { readonly kind: 'priest'; readonly rows: readonly PriestTaskRow[] };

/** What the worker is set to make: the running products, with `all` when every open one runs and
 *  there is more than one to choose from. */
export interface ProductSelection {
  readonly all: boolean;
  readonly running: readonly WorkChoiceRow[];
}

/** The products `ent`'s Production counters leave running; null without products to set or with every
 *  one stopped. */
export function settlerProductSelection(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  ent: SnapshotEntity,
): ProductSelection | null {
  const { production } = settlerWork(ctx, snapshot, ent.components, learningGateOf(snapshot));
  const rows: readonly WorkChoiceRow[] = production?.rows ?? [];
  const open = rows.filter((row) => row.locked === null);
  const running = open.filter((row) => row.count > 0);
  if (running.length === 0) return null;
  return { all: running.length === open.length && open.length > 1, running };
}

/** The selection in words: the products' names, or one word while every open one runs. */
export function productSelectionLabel(selection: ProductSelection): string {
  if (selection.all) return messages().hud.hoverCard.allProducts;
  return selection.running.map((row) => row.label).join(', ');
}

/** The settler's components `settlerWork` reads; a change to any other leaves the selection standing. */
const SELECTION_COMPONENTS = [
  'Settler',
  'Owner',
  'SettlerProgress',
  'ProductionCounters',
  'PriestTasks',
  'WorkFlag',
  'JobAssignment',
  'SiteAssignment',
  'TrainingOrder',
] as const;

/** The `Building` components of the places those point at, whose type picks the recipes, and whether each
 *  holds rites. */
function placeBuildings(snapshot: WorldSnapshot, comps: Comp): unknown[] {
  const ids = [
    (comps.JobAssignment as { workplace?: unknown } | undefined)?.workplace,
    (comps.SiteAssignment as { site?: unknown } | undefined)?.site,
    (comps.TrainingOrder as { house?: unknown } | undefined)?.house,
  ];
  return ids.flatMap((id) => {
    const place = entityById(snapshot, num(id) ?? -1)?.components;
    return [place?.Building, place?.TempleRites !== undefined];
  });
}

function selectionInputs(snapshot: WorldSnapshot, ent: SnapshotEntity): unknown[] {
  return [
    ...SELECTION_COMPONENTS.map((name) => ent.components[name]),
    ...placeBuildings(snapshot, ent.components),
    learningGateOf(snapshot),
  ];
}

interface HeldSelection<T> {
  readonly inputs: readonly unknown[];
  readonly version: number;
  readonly value: T;
}

/**
 * A per-tick cached read of one settler's answer: the value is kept while every input is the same
 * object as before and `version` (the technology answers it gates on) holds. A walking worker's
 * entity is new every tick, but the snapshot keeps every component nobody wrote. Settlers missing
 * from a pass are dropped at the next one.
 */
function createCachedRead<T>(
  compute: (snapshot: WorldSnapshot, ent: SnapshotEntity) => T,
  version: () => number,
): (snapshot: WorldSnapshot, ent: SnapshotEntity) => T {
  let pass: WorldSnapshot | null = null;
  let current = new Map<number, HeldSelection<T>>();
  let previous = new Map<number, HeldSelection<T>>();
  return (snapshot, ent) => {
    if (snapshot !== pass) {
      pass = snapshot;
      previous = current;
      current = new Map();
    }
    const inputs = selectionInputs(snapshot, ent);
    const at = version();
    const held = current.get(ent.id) ?? previous.get(ent.id);
    const kept =
      held !== undefined &&
      held.version === at &&
      held.inputs.every((input, index) => input === inputs[index]);
    const value = kept ? held.value : compute(snapshot, ent);
    current.set(ent.id, kept ? held : { inputs, version: at, value });
    return value;
  };
}

export function createProductSelectionCache(
  ctx: UnitPanelModelContext,
  version: () => number,
): (snapshot: WorldSnapshot, ent: SnapshotEntity) => ProductSelection | null {
  return createCachedRead((snapshot, ent) => settlerProductSelection(ctx, snapshot, ent), version);
}

/**
 * `settlerWork`'s production section per settler, cached like the selection: what the worker's own
 * panel lists, counters included, so a building's staff wells can name each worker's running set
 * without recomputing it every tick.
 */
export function createProductionModelCache(
  ctx: UnitPanelModelContext,
  version: () => number,
): (snapshot: WorldSnapshot, ent: SnapshotEntity) => SettlerProductionModel | null {
  return createCachedRead(
    (snapshot, ent) => settlerWork(ctx, snapshot, ent.components, learningGateOf(snapshot)).production,
    version,
  );
}

export interface SettlerWorkModel {
  readonly place: SettlerPlace | null;
  readonly production: SettlerProductionModel | null;
  /** A lesson in progress, which the status line names. */
  readonly lesson: string | null;
}

const NO_WORK: SettlerWorkModel = { place: null, production: null, lesson: null };

/** The type of the building `id` names; undefined without one. */
function buildingTypeAt(snapshot: WorldSnapshot, id: number | undefined): number | undefined {
  const building = id === undefined ? undefined : entityById(snapshot, id);
  return building === undefined ? undefined : buildingTypeOf(building);
}

/** A `TrainingOrder` with its lesson under way. */
export interface LessonOrder {
  readonly house?: unknown;
  readonly drillTicksLeft?: number;
  readonly lesson: { readonly kind: 'job' | 'good' | 'practice'; readonly typeId: number };
}

export function lessonOrderOf(comps: Comp): LessonOrder | undefined {
  const order = comps.TrainingOrder as Partial<LessonOrder> | undefined;
  return order?.lesson === undefined ? undefined : { ...order, lesson: order.lesson };
}

export const lessonSecondsLeft = (drillTicksLeft: number | undefined): number =>
  Math.ceil(Math.max(0, drillTicksLeft ?? 0) / TICKS_PER_SECOND);

/** The work of a pupil: his school and the lesson, with how long it still takes. */
function lessonWork(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  comps: Comp,
  learningGate: number | null,
  { house, drillTicksLeft, lesson: { kind, typeId } }: LessonOrder,
): SettlerWorkModel {
  const practice = kind === 'practice';
  // Practice teaches no new trade, so it reads by its own name with the trade held.
  const lesson = formatMessage(practice ? messages().hud.practiceProgress : messages().hud.schoolProgress, {
    target: technologyLabel(ctx, practice ? 'job' : kind, typeId),
    seconds: lessonSecondsLeft(drillTicksLeft),
  });
  // A practising worker keeps his place of work and goes back to it, so the Work row stays there.
  if (practice)
    return { ...settlerWork(ctx, snapshot, { ...comps, TrainingOrder: undefined }, learningGate), lesson };
  const school = num(house);
  const type = buildingTypeAt(snapshot, school);
  return {
    place: {
      id: school ?? null,
      label: type === undefined ? messages().hud.schoolTitle : buildingTitle(ctx, type),
    },
    production: null,
    lesson,
  };
}

/**
 * The settler's place of work and what it makes there. A gatherer's goods follow the sim's forage
 * filter (what the workplace stocks, a good's edible form counting too), a craft operator's the
 * workplace's recipes; a product not yet earned stays listed with the reason it is locked.
 */
export function settlerWork(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  comps: Comp,
  learningGate: number | null,
): SettlerWorkModel {
  const pupil = lessonOrderOf(comps);
  if (pupil !== undefined) return lessonWork(ctx, snapshot, comps, learningGate, pupil);
  const settlerComp = comps.Settler as { tribe?: unknown; jobType?: unknown } | undefined;
  const jobType = num(settlerComp?.jobType);
  const tribe = num(settlerComp?.tribe) ?? 0;
  const owner = num((comps.Owner as { player?: unknown } | undefined)?.player);
  const experienceGate = settlerGoodGate(ctx, comps, learningGate);
  const counters = productionCounters(comps);
  // A trade the player cannot set the production of (the hunter) lists no products: the sim ignores
  // its counters, so a row would promise a choice that changes nothing.
  const chooses = ctx.jobs.find((job) => job.typeId === jobType)?.changesProduction !== false;

  if (comps.WorkFlag !== undefined) {
    const goods = harvestableGoodsFor(ctx, jobType);
    return {
      place: { id: null, label: messages().hud.workFlag },
      production: chooses ? gatherProduction(ctx, goods, experienceGate, counters) : null,
      lesson: null,
    };
  }
  const siteAssignment = comps.SiteAssignment as { site?: unknown; pinned?: unknown } | undefined;
  const pinnedSiteId = siteAssignment?.pinned === true ? num(siteAssignment.site) : undefined;
  const pinnedType = buildingTypeAt(snapshot, pinnedSiteId);
  if (pinnedSiteId !== undefined && pinnedType !== undefined) {
    return {
      place: { id: pinnedSiteId, label: buildingTitle(ctx, pinnedType) },
      production: null,
      lesson: null,
    };
  }
  const workplaceId = num((comps.JobAssignment as { workplace?: unknown } | undefined)?.workplace);
  if (workplaceId === undefined) return NO_WORK;
  const rawType = buildingTypeAt(snapshot, workplaceId);
  const def = buildingDef(ctx, rawType);
  const place: SettlerPlace = { id: workplaceId, label: buildingTitle(ctx, rawType) };
  const templeGrace = jobType === JOB_PRIEST ? templeGraceAt(ctx, snapshot, workplaceId) : null;
  if (templeGrace !== null) return { place, production: priestProduction(templeGrace, comps), lesson: null };
  if (!chooses) return { place, production: null, lesson: null };
  // The gather list wins over the craft list: such a job runs the sim's gather drive, never the craft
  // loop.
  const harvestable = harvestableGoodsFor(ctx, jobType);
  if (harvestable.length > 0) {
    const stocks = gatheredGoodFilter(ctx, def);
    const stocked = harvestable.filter((good) => stocks(good.typeId));
    const production = gatherProduction(ctx, stocked, experienceGate, counters);
    if (production !== null) return { place, production, lesson: null };
  }
  const craftGate: GoodGate = (goodType) => {
    const gate = experienceGate(goodType);
    if (gate === HIDDEN) return HIDDEN;
    return ctx.technologyReason?.(snapshot, 'good', goodType, tribe, owner) ?? gate;
  };
  return { place, production: craftProduction(ctx, def, jobType, counters, craftGate), lesson: null };
}

/** The grace the temple `id` names gathers, null for any other house. */
function templeGraceAt(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  id: number,
): TempleGraceModel | null {
  const temple = entityById(snapshot, id);
  return temple === undefined ? null : templeGraceModel(ctx, snapshot, temple);
}

function priestProduction({ good }: TempleGraceModel, comps: Comp): SettlerProductionModel {
  const copy = messages().hud.buildingPanel.rites.tasks;
  const tasks = comps.PriestTasks as components.PriestTaskSet | undefined;
  return {
    kind: 'priest',
    rows: components.PRIEST_TASKS.map((task) => ({
      task,
      label: copy[task].label,
      tooltip: formatMessage(copy[task].tooltip, { good }),
      locked: null,
      count: tasks?.[task] === false ? 0 : PRODUCTION_UNLIMITED,
    })),
  };
}

type GoodEntry = UnitPanelModelContext['goods'][number];

function productRow(
  ctx: UnitPanelModelContext,
  goodType: number,
  locked: string | null,
  count: number,
): SettlerProductionRow {
  const id = goodDef(ctx, goodType)?.id;
  return {
    goodType,
    label: goodLabel(ctx, goodType),
    locked,
    count,
    ...(id !== undefined ? { goodId: id } : {}),
  };
}

/** A gatherer's goods with their counters (a good without an entry never stops), or null for none. */
function gatherProduction(
  ctx: UnitPanelModelContext,
  goods: readonly GoodEntry[],
  gate: GoodGate,
  counters: ReadonlyMap<number, number>,
): SettlerProductionModel | null {
  const rows = goods.flatMap((good) => {
    const locked = gate(good.typeId);
    if (locked === HIDDEN) return [];
    return [productRow(ctx, good.typeId, locked, counters.get(good.typeId) ?? PRODUCTION_UNLIMITED)];
  });
  return rows.length === 0 ? null : { kind: 'gather', rows };
}

/**
 * The sim's forage filter for a gatherer employed at a house of this type: a good the house stocks, a
 * dish through its edible form. A type without stock slots leaves its gatherer unrestricted.
 */
export function gatheredGoodFilter(
  ctx: UnitPanelModelContext,
  def: BuildingDef | undefined,
): (goodType: number) => boolean {
  const slots = def?.stock ?? [];
  if (slots.length === 0) return () => true;
  const stored = new Set(slots.map((slot) => slot.goodType));
  return (goodType) => stored.has(goodType) || stored.has(ctx.edibleGoodForm?.(goodType) ?? goodType);
}

/** Whether `jobType` runs the craft at a house of this type, by the sim's `operatorJobSets`: a slot
 *  trade that is neither a carrier nor a gatherer, or any slot trade when that leaves none. A hunters'
 *  house has its gatherer work the craft. */
export function operatesCraft(ctx: UnitPanelModelContext, def: BuildingDef, jobType: number): boolean {
  const operators = def.workers.filter(
    (slot) =>
      !isCarrierJob(ctx, slot.jobType) &&
      (def.game !== undefined || harvestableGoodsFor(ctx, slot.jobType).length === 0),
  );
  return (operators.length > 0 ? operators : def.workers).some((slot) => slot.jobType === jobType);
}

/** The products of a house's recipes in recipe order: each recipe's first output, the one the sim's
 *  production cycle names. */
export function craftedGoodTypes(def: BuildingDef): number[] {
  return def.recipes.flatMap((recipe) => recipe.outputs[0]?.goodType ?? []);
}

/**
 * A craft operator's products with their counters, or null when there is nothing to choose. A product
 * missing from `ProductionCounters` never stops, as does every product of an operator without the
 * component.
 */
function craftProduction(
  ctx: UnitPanelModelContext,
  def: ReturnType<typeof buildingDef>,
  jobType: number | undefined,
  counters: ReadonlyMap<number, number>,
  gate: GoodGate,
): SettlerProductionModel | null {
  if (def === undefined || jobType === undefined || !operatesCraft(ctx, def, jobType)) return null;
  const rows = craftedGoodTypes(def).flatMap((goodType) => {
    const locked = gate(goodType);
    if (locked === HIDDEN) return [];
    return [productRow(ctx, goodType, locked, counters.get(goodType) ?? PRODUCTION_UNLIMITED)];
  });
  return rows.length === 0 ? null : { kind: 'craft', rows };
}

/** `ProductionCounters.counters` as the snapshot serializes it: [goodType, count] pairs. */
function productionCounters(comps: Comp): ReadonlyMap<number, number> {
  const raw = (comps.ProductionCounters as { counters?: unknown } | undefined)?.counters;
  const counters = new Map<number, number>();
  if (!Array.isArray(raw)) return counters;
  for (const pair of raw) {
    if (!Array.isArray(pair)) continue;
    const goodType = num(pair[0]);
    const count = num(pair[1]);
    if (goodType !== undefined && count !== undefined) counters.set(goodType, count);
  }
  return counters;
}

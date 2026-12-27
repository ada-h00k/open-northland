import type { ContentSet, NationTraits } from '@open-northland/data';
import { contentIndex } from '../../../core/content-index.js';

/** The neutral percent of a pace, experience, gain or drain trait. */
const FULL_PCT = 100;

/** A tribe's {@link NationTraits} indexed for the per-settler questions. */
interface NationLookup {
  readonly traits: NationTraits;
  readonly productionBonusTenths: ReadonlyMap<number, number>;
  /** Per job: its job-wide pace and its per-good paces. */
  readonly workPace: ReadonlyMap<
    number,
    { readonly every?: number; readonly byGood: ReadonlyMap<number, number> }
  >;
  readonly carryFree: ReadonlyMap<number, ReadonlySet<number>>;
  readonly experienceMaxPct: ReadonlyMap<number, number>;
  readonly jobSightNodes: ReadonlyMap<number, number>;
  readonly houseAnyGround: ReadonlySet<number>;
}

const lookups = new WeakMap<ContentSet, ReadonlyMap<number, NationLookup>>();

function tableOf(record: Readonly<Record<string, number>>): ReadonlyMap<number, number> {
  return new Map(Object.entries(record).map(([id, value]) => [Number(id), value]));
}

function lookupOf(traits: NationTraits): NationLookup {
  const workPace = new Map<number, { every?: number; byGood: Map<number, number> }>();
  for (const { jobType, pct, goodTypes } of traits.workPacePct) {
    let job = workPace.get(jobType);
    if (job === undefined) {
      job = { byGood: new Map() };
      workPace.set(jobType, job);
    }
    if (goodTypes.length === 0) job.every = pct;
    for (const good of goodTypes) job.byGood.set(good, pct);
  }
  return {
    traits,
    productionBonusTenths: tableOf(traits.productionBonusTenths),
    workPace,
    carryFree: new Map(
      Object.entries(traits.carryFreeGoods).map(([job, goods]) => [Number(job), new Set(goods)]),
    ),
    experienceMaxPct: tableOf(traits.experienceMaxPct),
    jobSightNodes: tableOf(traits.jobSightNodes),
    houseAnyGround: new Set(traits.houseAnyGround),
  };
}

function nationLookupOf(content: ContentSet, tribe: number): NationLookup | undefined {
  let byTribe = lookups.get(content);
  if (byTribe === undefined) {
    const built = new Map<number, NationLookup>();
    for (const [typeId, record] of contentIndex(content).tribes) {
      if (record.nation !== undefined) built.set(typeId, lookupOf(record.nation));
    }
    byTribe = built;
    lookups.set(content, byTribe);
  }
  return byTribe.get(tribe);
}

/** Extra output tenths per completed workshop cycle of `good`; 0 without the trait. */
export function productionBonusTenthsOf(content: ContentSet, tribe: number, good: number): number {
  return nationLookupOf(content, tribe)?.productionBonusTenths.get(good) ?? 0;
}

/** The pace in percent of `job`'s work on `good`, a line naming the good before a job-wide one; a work on
 *  no good reads only the job-wide line. 100 without the trait. */
export function workPacePctOf(
  content: ContentSet,
  tribe: number,
  job: number,
  good: number | undefined,
): number {
  const pace = nationLookupOf(content, tribe)?.workPace.get(job);
  return (good === undefined ? undefined : pace?.byGood.get(good)) ?? pace?.every ?? FULL_PCT;
}

/** Whether a settler of `job` carrying `good` walks without the carrying step tick. */
export function carriesFree(content: ContentSet, tribe: number, job: number, good: number): boolean {
  return nationLookupOf(content, tribe)?.carryFree.get(job)?.has(good) ?? false;
}

/** The most `job`'s experience reads, in percent; 100 without the trait. */
export function experienceMaxPctOf(content: ContentSet, tribe: number, job: number): number {
  return nationLookupOf(content, tribe)?.experienceMaxPct.get(job) ?? FULL_PCT;
}

/** {@link experienceMaxPctOf} off a tribe's own traits, for a reader holding the tribe record. */
export function experienceMaxPctIn(traits: NationTraits | undefined, job: number): number {
  return traits?.experienceMaxPct[job] ?? FULL_PCT;
}

/** Personal fight XP gain in percent; 100 without the trait. */
export function fightExperiencePctOf(content: ContentSet, tribe: number): number {
  return nationLookupOf(content, tribe)?.traits.fightExperiencePct ?? FULL_PCT;
}

/** The cadaver size in percent of an animal the tribe's hunter kills; 100 without the trait. */
export function huntCadaverPctOf(content: ContentSet, tribe: number): number {
  return nationLookupOf(content, tribe)?.traits.huntCadaverPct ?? FULL_PCT;
}

/** What a slaughter by the tribe's breeder yields, in percent of the usual; 100 without the trait. */
export function slaughterYieldPctOf(content: ContentSet, tribe: number): number {
  return nationLookupOf(content, tribe)?.traits.slaughterYieldPct ?? FULL_PCT;
}

/** Food units a child costs on top of the match rule; 0 without the trait. */
export function childFoodExtraOf(content: ContentSet, tribe: number): number {
  return nationLookupOf(content, tribe)?.traits.childFoodExtra ?? 0;
}

/** Personal fight points below which a soldier may still coin-drill; undefined keeps the engine's. */
export function soldierDrillLimitOf(content: ContentSet, tribe: number): number | undefined {
  return nationLookupOf(content, tribe)?.traits.soldierDrillLimit;
}

/** Vision radius in half-cell nodes of a grown settler of `job`; undefined keeps the job's own. */
export function jobSightNodesOf(content: ContentSet, tribe: number, job: number): number | undefined {
  return nationLookupOf(content, tribe)?.jobSightNodes.get(job);
}

/** Hunger and fatigue a walking soldier loses, in percent of the usual; 100 without the trait. */
export function soldierWalkDrainPctOf(content: ContentSet, tribe: number): number {
  return nationLookupOf(content, tribe)?.traits.soldierWalkDrainPct ?? FULL_PCT;
}

/** Whether `house` placed by the tribe may stand on any buildable ground, not only grass. */
export function houseOnAnyGround(content: ContentSet, tribe: number, house: number): boolean {
  return nationLookupOf(content, tribe)?.houseAnyGround.has(house) ?? false;
}

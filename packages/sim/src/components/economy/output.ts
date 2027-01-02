import { TICKS_PER_MINUTE } from '../../core/loop.js';
import { type DeepReadonly, defineComponent, type Entity, type World } from '../../ecs/world.js';
import { JobAssignment } from '../settler.js';
import { Building } from './infrastructure.js';

/** Game minutes one bucket of a building's recent output spans. */
export const OUTPUT_BUCKET_MINUTES = 5;
export const OUTPUT_BUCKET_TICKS = OUTPUT_BUCKET_MINUTES * TICKS_PER_MINUTE;
/** The trailing windows a building's recent output is read over, in game minutes; whole buckets each. */
export const OUTPUT_WINDOW_MINUTES = [10, 30, 60, 120] as const;
/** Buckets a record keeps: the longest window's whole ones and the one still filling. */
export const OUTPUT_BUCKETS = Math.max(...OUTPUT_WINDOW_MINUTES) / OUTPUT_BUCKET_MINUTES + 1;

/** One good a building produced. */
export interface GoodOutput {
  goodType: number;
  /** Units since the record began. */
  total: number;
  /** Of {@link total}, the units made before the building last became standing: its earlier tiers'. */
  beforeStanding: number;
  /** Units per bucket, at slot `bucket % OUTPUT_BUCKETS`; always {@link OUTPUT_BUCKETS} long. */
  recent: number[];
}

/** The skill the people posted at a building earned on one experience track, in XP as their work counts it. */
export interface TrackSkill {
  track: number;
  total: number;
  /** XP per bucket, laid out as {@link GoodOutput.recent}. */
  recent: number[];
}

/**
 * What one building produced and its people learned: every unit its own cycle, refill, tax or stock event
 * shelved, every unit a worker posted at it gathered off the map, the food a home's crockery adds to a
 * delivery, and the skill its staff earned. Written only on such an event or a finish, so a quiet building
 * costs nothing per tick. One that stood from the start counts as finished at tick 0; a site whose staff
 * already works keeps its record through the finish. An upgrade keeps it too and moves its standing tick.
 */
export interface BuildingOutputData {
  finishedTick: number;
  /** The tick it last became standing: its finish, or the finish of its latest upgrade. */
  standingSince: number;
  /** The absolute bucket (`tick / OUTPUT_BUCKET_TICKS`, floored) of the last write. A read later than it
   *  skips the slots of the buckets since, which still hold what the ring wrapped over. */
  bucket: number;
  /** Ascending good type. */
  goods: GoodOutput[];
  /** What its people learned at work, ascending track. */
  skill: TrackSkill[];
}

/** Sim-only: the statistics read it off the world, and nothing a snapshot draws needs it. */
export const BuildingOutput = defineComponent<BuildingOutputData>('BuildingOutput', 'economy', {
  simOnly: true,
});

function bucketOf(tick: number): number {
  return Math.floor(tick / OUTPUT_BUCKET_TICKS);
}

function newRecord(finishedTick: number, tick: number): BuildingOutputData {
  return { finishedTick, standingSince: finishedTick, bucket: bucketOf(tick), goods: [], skill: [] };
}

/** Mark `building` finished at `tick`; what its staff did for it as a site counts as before that. */
export function markBuildingFinished(world: World, building: Entity, tick: number): void {
  if (!world.has(building, BuildingOutput)) world.add(building, BuildingOutput, newRecord(tick, tick));
  const record = world.mut(building, BuildingOutput);
  record.finishedTick = tick;
  standAgain(record, tick);
}

/** Mark `building` standing again at `tick`, its upgrade done: what it made so far counts as its earlier
 *  tiers'. One without a record stood from the start. */
export function markBuildingUpgraded(world: World, building: Entity, tick: number): void {
  if (!world.has(building, BuildingOutput)) world.add(building, BuildingOutput, newRecord(0, tick));
  standAgain(world.mut(building, BuildingOutput), tick);
}

function standAgain(record: BuildingOutputData, tick: number): void {
  record.standingSince = tick;
  for (const good of record.goods) good.beforeStanding = good.total;
}

/** Clear the slots of the buckets between the record's last one and `bucket`, and move it there. */
function advance(record: BuildingOutputData, bucket: number): void {
  if (bucket <= record.bucket) return;
  const passed = Math.min(bucket - record.bucket, OUTPUT_BUCKETS);
  for (const { recent } of [...record.goods, ...record.skill]) {
    for (let k = 1; k <= passed; k++) recent[(record.bucket + k) % OUTPUT_BUCKETS] = 0;
  }
  record.bucket = bucket;
}

/** Credit `building` with `amount` units of `goodType` produced at `tick`; nothing for no units or no
 *  building. */
export function recordBuildingOutput(
  world: World,
  building: Entity,
  tick: number,
  goodType: number,
  amount: number,
): void {
  if (amount <= 0 || !world.has(building, Building)) return;
  const record = openRecord(world, building, tick);
  let at = 0;
  while (at < record.goods.length && (record.goods[at] as GoodOutput).goodType < goodType) at++;
  let good = record.goods[at];
  if (good === undefined || good.goodType !== goodType) {
    good = { goodType, total: 0, beforeStanding: 0, recent: new Array<number>(OUTPUT_BUCKETS).fill(0) };
    record.goods.splice(at, 0, good);
  }
  addRecent(record, good, amount);
}

/** Credit `building` with `xp` of skill its people earned on `track` at `tick`, as their work counts it;
 *  nothing for no building. */
export function recordBuildingSkill(
  world: World,
  building: Entity,
  tick: number,
  track: number,
  xp: number,
): void {
  if (xp <= 0 || !world.has(building, Building)) return;
  const record = openRecord(world, building, tick);
  let at = 0;
  while (at < record.skill.length && (record.skill[at] as TrackSkill).track < track) at++;
  let skill = record.skill[at];
  if (skill === undefined || skill.track !== track) {
    skill = { track, total: 0, recent: new Array<number>(OUTPUT_BUCKETS).fill(0) };
    record.skill.splice(at, 0, skill);
  }
  addRecent(record, skill, xp);
}

/** `building`'s record for a write at `tick`, moved to that tick's bucket; one that has none stood from
 *  the start. */
function openRecord(world: World, building: Entity, tick: number): BuildingOutputData {
  if (!world.has(building, BuildingOutput)) world.add(building, BuildingOutput, newRecord(0, tick));
  const record = world.mut(building, BuildingOutput);
  advance(record, bucketOf(tick));
  return record;
}

function addRecent(record: BuildingOutputData, count: { total: number; recent: number[] }, amount: number) {
  const slot = record.bucket % OUTPUT_BUCKETS;
  count.total += amount;
  count.recent[slot] = (count.recent[slot] as number) + amount;
}

/** Credit the workplace `worker` is posted at with the units it gathered; nothing for an unposted one. */
export function recordWorkerOutput(
  world: World,
  worker: Entity,
  tick: number,
  goodType: number,
  amount: number,
): void {
  const workplace = world.tryGet(worker, JobAssignment)?.workplace;
  if (workplace !== undefined && world.isAlive(workplace)) {
    recordBuildingOutput(world, workplace, tick, goodType, amount);
  }
}

/** The first tick of the window `minutes` long that a read at `tick` sums: the start of the bucket that
 *  many minutes before the one `tick` falls in, so a window spans its minutes plus the open bucket. */
export function outputWindowStart(tick: number, minutes: number): number {
  return Math.max(0, (bucketOf(tick) - minutes / OUTPUT_BUCKET_MINUTES) * OUTPUT_BUCKET_TICKS);
}

/** What `count`, a good's units or a track's skill, grew by from {@link outputWindowStart} to `tick`. Throws
 *  for a window that is not whole buckets within the ring. */
export function outputWithin(
  record: DeepReadonly<BuildingOutputData>,
  count: { readonly recent: readonly number[] },
  tick: number,
  minutes: number,
): number {
  const buckets = minutes / OUTPUT_BUCKET_MINUTES;
  if (!Number.isInteger(buckets) || buckets < 0 || buckets >= OUTPUT_BUCKETS) {
    throw new RangeError(`${minutes} minutes is no window of a building's recent output`);
  }
  const now = bucketOf(tick);
  // Only the buckets the ring still holds: none past the last write, none it has wrapped over.
  const first = Math.max(0, now - buckets, record.bucket - OUTPUT_BUCKETS + 1);
  const last = Math.min(now, record.bucket);
  let sum = 0;
  for (let at = first; at <= last; at++) sum += count.recent[at % OUTPUT_BUCKETS] as number;
  return sum;
}

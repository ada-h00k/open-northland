import type { ContentSet } from '@open-northland/data';
import {
  type AssistantGrantGroup,
  components,
  type EntitySnapshot,
  indexesOf,
  type SnapshotIndexSpec,
  systems,
  type WorldSnapshot,
} from '@open-northland/sim';
import { GIVE_SWITCH_GOODS, GIVE_SWITCH_IDS, type GiveSwitchId } from './assistant-grant-ids.js';
import {
  customRulesIn,
  heldJobType,
  isAdult,
  isFemale,
  isSettler,
  num,
  ownerPlayerOf,
  settlerExperienceOf,
  settlerJobType,
  settlerPracticeOf,
  settlerSkillOf,
  settlersOwnedBy,
  settlerTribeOf,
  speciesOfComponents,
  workplaceTypeOf,
} from './snapshot/index.js';

/** How many of a seat's men a give switch would still dress: those in the switch's pool with room for its
 *  good and none of its goods, nor a good formed from them, carried, in all and by group. The pool is the
 *  working trades for a tool; all but the trades that learn nothing and the men past the seat's experience
 *  limit for an experience raise; the soldiers for a soldier's good, a battle draught or a thrown good; every grown man
 *  otherwise. A good with a weapon line leaves out the soldiers whose weapon it does nothing for or its line
 *  turns off. Approximation of the assistant's pass, which also leaves a posted guard (for all but mead), a
 *  man on an errand and a rider where they are: a count that stays above zero may hold such men. */
export interface AssistantShortage {
  readonly lacking: number;
  readonly byGroup: Readonly<Record<AssistantGrantGroup, number>>;
}
export type AssistantShortages = Readonly<Record<GiveSwitchId, AssistantShortage>>;

/** The slots the assistant fills: the boots and tool slots, and the misc row with its several places. */
type FilledSlot = 'boots' | 'tool' | 'misc';
const FILLED_SLOTS: readonly FilledSlot[] = ['boots', 'tool', 'misc'];

/** Per job and held weapon ({@link tallyKey}), the grown men of one seat with room in each slot, and per
 *  misc good, how many of those with room in the misc row carry it (a man whose row is full needs nothing
 *  more, carrier or not). A man carrying two goods of one switch (both bottle sizes) is counted under
 *  each. */
interface SeatTally {
  readonly open: Map<number, Record<FilledSlot, number>>;
  readonly heldOpen: Map<number, Map<number, number>>;
}
type GearTallies = Map<number, SeatTally>;

const NO_SHORTAGE: AssistantShortage = { lacking: 0, byGroup: { civilians: 0, workers: 0, soldiers: 0 } };
export const NO_SHORTAGES: AssistantShortages = Object.fromEntries(
  GIVE_SWITCH_IDS.map((id) => [id, NO_SHORTAGE]),
) as Record<GiveSwitchId, AssistantShortage>;

const slotGood = (slot: unknown): number | undefined =>
  num((slot as { goodType?: unknown } | null | undefined)?.goodType);

/** The goods in a man's boots and tool slots and his misc row. */
function carriedGoodsOf(e: EntitySnapshot): readonly number[] {
  const eq = e.components.Equipment as { boots?: unknown; tool?: unknown; misc?: unknown } | undefined;
  return [eq?.boots, eq?.tool, ...(Array.isArray(eq?.misc) ? eq.misc : [])].flatMap(
    (slot) => slotGood(slot) ?? [],
  );
}

const heldWeaponOf = (e: EntitySnapshot): number | undefined =>
  slotGood((e.components.Equipment as { weapon?: unknown } | undefined)?.weapon);

/** Which of a grown man's slots have room, and the misc goods he carries beside a free misc place. */
function roomOf(e: EntitySnapshot): { open: Record<FilledSlot, boolean>; heldOpen: number[] } {
  const eq = e.components.Equipment as { boots?: unknown; tool?: unknown; misc?: unknown } | undefined;
  const misc = Array.isArray(eq?.misc) ? eq.misc : [];
  const miscOpen = eq === undefined || misc.some((slot) => slotGood(slot) === undefined);
  const heldOpen: number[] = [];
  if (miscOpen) {
    for (const slot of misc) {
      const good = slotGood(slot);
      if (good !== undefined) heldOpen.push(good);
    }
  }
  return {
    open: {
      boots: slotGood(eq?.boots) === undefined,
      tool: slotGood(eq?.tool) === undefined,
      misc: miscOpen,
    },
    heldOpen,
  };
}

/** The span of the job part of a {@link tallyKey}; content job ids sit far below it. */
const JOB_KEY_SPAN = 2 ** 10;

/** The key a man of `job` counts under: the job, and above it the weapon good he holds, if any. */
function tallyKey(job: number, weapon: number | undefined): number {
  return job + (weapon === undefined ? 0 : (weapon + 1) * JOB_KEY_SPAN);
}

/** The job of a {@link tallyKey}; a monster's {@link speciesKey} is its own. */
function jobOfKey(key: number): number {
  return key < 0 ? key : key % JOB_KEY_SPAN;
}

/** The weapon good of a {@link tallyKey}, or undefined for a man who holds none. */
function weaponOfKey(key: number): number | undefined {
  const held = key < 0 ? 0 : Math.floor(key / JOB_KEY_SPAN);
  return held === 0 ? undefined : held - 1;
}

/** The key a monster counts under in a {@link SeatTally} in place of a job, as it holds none: its species,
 *  which a read folds into the job the species is played as. Negative, so it meets no job. */
function speciesKey(species: number): number {
  return -1 - species;
}

/** A grown man with a trade, the settler the assistant dresses, or a monster, which it dresses as the job
 *  its species is played as, as `(owner, job)` with a monster's job its {@link speciesKey}; else
 *  undefined. */
function dressedMan(e: EntitySnapshot): { owner: number; job: number } | undefined {
  if (!isSettler(e) || isFemale(e) || !isAdult(e)) return undefined;
  const owner = ownerPlayerOf(e);
  const species = speciesOfComponents(e.components);
  const trade = species === undefined ? settlerJobType(e) : undefined;
  const weapon = heldWeaponOf(e);
  const job =
    species === undefined ? (trade === undefined ? undefined : tallyKey(trade, weapon)) : speciesKey(species);
  return owner === undefined || job === undefined ? undefined : { owner, job };
}

/** `tally` with each monster's species key folded into the job its species is played as; the same tally
 *  when it holds no monster. */
function withSpeciesFolded(tally: SeatTally, content: ContentSet): SeatTally {
  const keyed = (key: number): boolean => key < 0;
  if (![...tally.open.keys()].some(keyed)) return tally;
  const jobOf = (key: number): number =>
    keyed(key) ? (content.species.find((row) => speciesKey(row.typeId) === key)?.playedJob ?? key) : key;
  const open = new Map<number, Record<FilledSlot, number>>();
  for (const [key, room] of tally.open) {
    const job = jobOf(key);
    const held = open.get(job) ?? { boots: 0, tool: 0, misc: 0 };
    for (const slot of FILLED_SLOTS) held[slot] += room[slot];
    open.set(job, held);
  }
  const heldOpen = new Map<number, Map<number, number>>();
  for (const [good, holders] of tally.heldOpen) {
    const folded = new Map<number, number>();
    for (const [key, count] of holders) bump(folded, jobOf(key), count);
    heldOpen.set(good, folded);
  }
  return { open, heldOpen };
}

function bump(counts: Map<number, number>, key: number, by: number): void {
  const left = (counts.get(key) ?? 0) + by;
  if (left === 0) counts.delete(key);
  else counts.set(key, left);
}

function tally(state: GearTallies, e: EntitySnapshot, by: number): void {
  const man = dressedMan(e);
  if (man === undefined) return;
  let seat = state.get(man.owner);
  if (seat === undefined) {
    seat = { open: new Map(), heldOpen: new Map() };
    state.set(man.owner, seat);
  }
  const room = roomOf(e);
  let open = seat.open.get(man.job);
  if (open === undefined) {
    open = { boots: 0, tool: 0, misc: 0 };
    seat.open.set(man.job, open);
  }
  for (const slot of FILLED_SLOTS) if (room.open[slot]) open[slot] += by;
  if (open.boots === 0 && open.tool === 0 && open.misc === 0) seat.open.delete(man.job);
  for (const good of room.heldOpen) {
    let holders = seat.heldOpen.get(good);
    if (holders === undefined) {
      holders = new Map();
      seat.heldOpen.set(good, holders);
    }
    bump(holders, man.job, by);
    if (holders.size === 0) seat.heldOpen.delete(good);
  }
  if (seat.open.size === 0 && seat.heldOpen.size === 0) state.delete(man.owner);
}

/** The grown men of every seat by trade, with room per slot and the misc goods carried beside room, kept
 *  per change; what a switch would dress is read off it against the content's trades, so the index itself
 *  knows no content. */
const GEAR_TALLIES: SnapshotIndexSpec<GearTallies> = {
  name: 'assistant gear tallies',
  reads: {
    values: ['Equipment', 'Settler', 'Owner', 'Monster'],
    presence: ['Female', 'Age'],
  },
  empty: () => new Map(),
  add: (state, e) => tally(state, e, 1),
  remove: (state, e) => tally(state, e, -1),
  // Most Equipment writes are wear (a step on the boots, a stroke of the tool) that moves no count.
  replace: (state, previous, next) => {
    if (sameTally(previous, next)) return;
    tally(state, previous, -1);
    tally(state, next, 1);
  },
};

function sameTally(a: EntitySnapshot, b: EntitySnapshot): boolean {
  const manA = dressedMan(a);
  const manB = dressedMan(b);
  if (manA === undefined || manB === undefined) return manA === manB;
  if (manA.owner !== manB.owner || manA.job !== manB.job) return false;
  const roomA = roomOf(a);
  const roomB = roomOf(b);
  return (
    FILLED_SLOTS.every((slot) => roomA.open[slot] === roomB.open[slot]) &&
    roomA.heldOpen.length === roomB.heldOpen.length &&
    roomA.heldOpen.every((good, i) => good === roomB.heldOpen[i])
  );
}

export function gearTalliesOf(snapshot: WorldSnapshot): GearTallies {
  return indexesOf(snapshot).get(GEAR_TALLIES);
}

/** The weapon goods the soldiers of `seat` hold. Read off the tallies, which list every soldier: his tool
 *  slot stays open. */
export function heldWeaponsOf(snapshot: WorldSnapshot, seat: number | null): ReadonlySet<number> {
  const held = new Set<number>();
  if (seat === null) return held;
  for (const key of gearTalliesOf(snapshot).get(seat)?.open.keys() ?? []) {
    const weapon = weaponOfKey(key);
    if (weapon !== undefined) held.add(weapon);
  }
  return held;
}

/** The jobs of a switch's pools, with the slot each wearable fills. Memoized per content. */
interface ContentPools {
  /** The group each dressed trade takes carried goods as; a hero, who keeps the arms its job carries, has
   *  none. */
  readonly groupOf: ReadonlyMap<number, AssistantGrantGroup>;
  /** The trades a tool helps, every one a worker. */
  readonly trades: ReadonlySet<number>;
  /** The jobs an experience raise helps ({@link systems.experienceRaiseHelpsJob}). */
  readonly learners: ReadonlySet<number>;
  /** Each give switch's goods the content has, with the goods formed from them (provisions stand in for
   *  food and mead), and the slot they fill. */
  readonly switches: ReadonlyMap<GiveSwitchId, SwitchPool>;
}

interface SwitchPool {
  /** The switch's own goods, without the ones formed from them. */
  readonly given: readonly number[];
  readonly goods: readonly number[];
  readonly slot: FilledSlot;
  /** A good only a soldier carries, throws or, for a battle draught, drinks, so the other groups lack none. */
  readonly soldierOnly: boolean;
  /** For a battle draught and a thrown good, the weapon goods of its line; null for any other good. */
  readonly weapons: ReadonlySet<number> | null;
  /** The goods of `weapons` the default line turns off. */
  readonly offByDefault: readonly number[];
  /** Whether a soldier who holds no weapon takes it: not a throw or burning shots, which need one. */
  readonly unarmed: boolean;
  /** A company draught: the assistant sends no soldier for it. */
  readonly forCompany: boolean;
  /** A good that raises experience: of the workers only the learning trades take it. */
  readonly raisesExperience: boolean;
}
/** The weapons a switch's line turns off; undefined for a switch without a line of its own. */
type OffWeapons = (id: GiveSwitchId) => readonly number[] | undefined;

const poolMemo = new WeakMap<ContentSet, ContentPools>();

function poolsOf(content: ContentSet): ContentPools {
  let pools = poolMemo.get(content);
  if (pools === undefined) {
    const men = content.jobs.map((j) => j.typeId).filter((job) => !systems.isHeroJob(content, job));
    const jobsWhere = (test: (content: ContentSet, job: number) => boolean): ReadonlySet<number> =>
      new Set(men.filter((job) => test(content, job)));
    const bySlug = new Map(content.goods.map((good) => [good.id, good]));
    const switches = new Map<GiveSwitchId, SwitchPool>();
    for (const id of GIVE_SWITCH_IDS) {
      const goods = GIVE_SWITCH_GOODS[id].flatMap((slug) => {
        const good = bySlug.get(slug);
        return good === undefined ? [] : [good];
      });
      // A switch whose goods the content lacks, or that wear no slot the assistant fills, dresses nobody.
      const [first] = goods;
      if (first === undefined) continue;
      const { equip } = first;
      const category = equip?.category;
      if (category !== 'boots' && category !== 'tool' && category !== 'misc') continue;
      const thrown = equip?.thrown !== undefined;
      const lined = systems.hasWeaponLine(equip);
      const line = systems.defaultWeaponLine(content, first.typeId);
      const formed = content.goods.filter((good) =>
        good.equip?.formedFrom?.some((pair) => pair.some((part) => GIVE_SWITCH_GOODS[id].includes(part))),
      );
      switches.set(id, {
        given: goods.map((good) => good.typeId),
        goods: [...goods, ...formed].map((good) => good.typeId),
        slot: category,
        soldierOnly: equip?.soldierOnly === true || lined,
        weapons: lined ? new Set(line.order) : null,
        offByDefault: line.off,
        unarmed: !thrown && equip?.burningShots !== true,
        forCompany: equip?.companyHoldSeconds !== undefined,
        raisesExperience: equip?.experienceGainPct !== undefined,
      });
    }
    pools = {
      groupOf: new Map(men.map((job) => [job, systems.assistantGrantGroupOf(content, job)])),
      trades: jobsWhere(systems.toolHelpsJob),
      learners: jobsWhere(systems.experienceRaiseHelpsJob),
      switches,
    };
    poolMemo.set(content, pools);
  }
  return pools;
}

/** The group a man of `job` holding the weapon good `weapon` takes the switch's good as, or null for one it
 *  does nothing for. An experience raise is also withheld past the seat's limit ({@link shortOfExperienceLimit}). */
function takerGroupOf(
  pools: ContentPools,
  pool: SwitchPool,
  job: number,
  weapon: number | undefined,
): AssistantGrantGroup | null {
  const group = pools.groupOf.get(job);
  if (group === undefined) return null;
  if (pool.slot === 'tool') return pools.trades.has(job) ? group : null;
  if (pool.raisesExperience) return pools.learners.has(job) ? group : null;
  if (group === 'soldiers' ? pool.forCompany : pool.soldierOnly) return null;
  if (pool.weapons !== null && !(weapon === undefined ? pool.unarmed : pool.weapons.has(weapon))) return null;
  return group;
}

/** No nation, which reads the common most of every trade. */
const NO_TRIBE = -1;

/** Whether `e`, who holds `job`, is still short of the seat's experience limit (`systems.underExperienceLimit`). */
export function shortOfExperienceLimit(
  snapshot: WorldSnapshot,
  content: ContentSet,
  e: EntitySnapshot,
  job: number,
  limitPct: number,
  learningSlowdown: number,
): boolean {
  const { components: c } = e;
  const taker = {
    tribe: settlerTribeOf(e) ?? NO_TRIBE,
    jobType: job,
    progress: {
      experience: settlerExperienceOf(c),
      skill: settlerSkillOf(c),
      practice: settlerPracticeOf(c).practice,
    },
    counters: c.ProductionCounters as components.ProductionCountersView | undefined,
    workplaceType: workplaceTypeOf(snapshot, e),
  };
  return systems.underExperienceLimit(content, taker, limitPct, learningSlowdown);
}

/** The men of `seat` past the experience limit who would otherwise lack the raise of `pool`, by group. A walk
 *  over the seat's people, as every work moves their experience; read it once per snapshot. */
function pastLimit(
  snapshot: WorldSnapshot,
  content: ContentSet,
  seat: number,
  pools: ContentPools,
  pool: SwitchPool,
  limitPct: number,
): Record<AssistantGrantGroup, number> {
  const past = { civilians: 0, workers: 0, soldiers: 0 };
  const slowdown = customRulesIn(snapshot).learningSlowdownFactor;
  for (const e of settlersOwnedBy(snapshot, seat)) {
    if (dressedMan(e) === undefined) continue;
    const job = heldJobType(content, e);
    const group = job === undefined ? null : takerGroupOf(pools, pool, job, undefined);
    if (job === undefined || group === null) continue;
    const { open, heldOpen } = roomOf(e);
    if (!open[pool.slot] || heldOpen.some((good) => pool.goods.includes(good))) continue;
    if (!shortOfExperienceLimit(snapshot, content, e, job, limitPct, slowdown)) past[group]++;
  }
  return past;
}

/** What each give switch of `seat` would still dress, off the gear tallies; nothing for no seat. A
 *  boots or tool switch dresses the men with that slot empty; a misc switch the men with a free misc
 *  place who carry none of its goods, less those holding a weapon `offWeapons` names for the switch, by
 *  default the ones its default line turns off, and for an experience raise less those with `experienceLimit`
 *  percent or more. */
export function assistantShortagesOf(
  snapshot: WorldSnapshot,
  content: ContentSet,
  seat: number | null,
  offWeapons?: OffWeapons,
  experienceLimit: number = components.DEFAULT_ASSISTANT_EXPERIENCE_LIMIT,
): AssistantShortages {
  const held = seat === null ? undefined : gearTalliesOf(snapshot).get(seat);
  if (seat === null || held === undefined) return NO_SHORTAGES;
  const tallies = withSpeciesFolded(held, content);
  const pools = poolsOf(content);
  const shortages: Partial<Record<GiveSwitchId, AssistantShortage>> = {};
  for (const id of GIVE_SWITCH_IDS) {
    const pool = pools.switches.get(id);
    if (pool === undefined) {
      shortages[id] = NO_SHORTAGE;
      continue;
    }
    const off = offWeapons?.(id) ?? pool.offByDefault;
    const byGroup = { civilians: 0, workers: 0, soldiers: 0 };
    const count = (key: number, men: number): void => {
      const weapon = weaponOfKey(key);
      if (weapon !== undefined && off.includes(weapon)) return;
      const group = takerGroupOf(pools, pool, jobOfKey(key), weapon);
      if (group !== null) byGroup[group] += men;
    };
    for (const [key, room] of tallies.open) count(key, room[pool.slot]);
    if (pool.slot === 'misc') {
      for (const good of pool.goods) {
        for (const [key, carriers] of tallies.heldOpen.get(good) ?? []) count(key, -carriers);
      }
    }
    if (pool.raisesExperience) {
      const past = pastLimit(snapshot, content, seat, pools, pool, experienceLimit);
      for (const group of components.ASSISTANT_GRANT_GROUPS) byGroup[group] -= past[group];
    }
    // A man carrying two of the switch's goods is taken off twice.
    for (const group of components.ASSISTANT_GRANT_GROUPS) byGroup[group] = Math.max(0, byGroup[group]);
    const lacking = components.ASSISTANT_GRANT_GROUPS.reduce((sum, group) => sum + byGroup[group], 0);
    shortages[id] = { lacking, byGroup };
  }
  return shortages as AssistantShortages;
}

/** Of the men a good does something for, how many carry it. */
export interface Carriers {
  readonly carrying: number;
  readonly men: number;
}

/** The {@link Carriers} of a switch's goods among a seat's soldiers and its other men. */
export interface SwitchCarriers {
  readonly soldiers: Carriers;
  readonly settlers: Carriers;
}

/** Who of `seat` carries the goods of each of `switches`, out of the switch's pool as {@link assistantShortagesOf}
 *  takes it. A good formed from them counts too: provisions are the mead or the spices in a soldier's bag. A
 *  walk over the seat's people, so ask only while the answer is on show. */
export function switchCarriersOf(
  snapshot: WorldSnapshot,
  content: ContentSet,
  seat: number,
  switches: readonly GiveSwitchId[],
): ReadonlyMap<GiveSwitchId, SwitchCarriers> {
  const pools = poolsOf(content);
  const tallies = switches.flatMap((id) => {
    const pool = pools.switches.get(id);
    const nobody = () => ({ carrying: 0, men: 0 });
    return pool === undefined ? [] : [{ id, pool, soldiers: nobody(), settlers: nobody() }];
  });
  for (const e of settlersOwnedBy(snapshot, seat)) {
    if (dressedMan(e) === undefined) continue;
    const job = heldJobType(content, e);
    if (job === undefined) continue;
    const carried = carriedGoodsOf(e);
    const weapon = heldWeaponOf(e);
    for (const { pool, soldiers, settlers } of tallies) {
      const group = takerGroupOf(pools, pool, job, weapon);
      if (group === null) continue;
      const side = group === 'soldiers' ? soldiers : settlers;
      side.men++;
      if (carried.some((good) => pool.goods.includes(good))) side.carrying++;
    }
  }
  return new Map(tallies.map(({ id, soldiers, settlers }) => [id, { soldiers, settlers }]));
}

/** One settler's gear against the give switches. */
export interface GiveSwitchGear {
  /** The switches whose good he goes without though it would do something for him: he is in the switch's
   *  pool and has room for the good, the rule {@link assistantShortagesOf} counts by. */
  readonly lacks: readonly GiveSwitchId[];
  /** The switches one of whose own goods he carries: provisions are no food or mead here, though they stand in
   *  for both and leave him lacking neither. */
  readonly holds: readonly GiveSwitchId[];
}

/** {@link GiveSwitchGear} of the settler `e`, who plays `job`, by the lines `offWeapons` tells and the
 *  `experienceLimit` as {@link assistantShortagesOf} reads them; nobody lacks what he is not dressed in: a
 *  woman, a child, a hero and a man without a job lack nothing. */
export function giveSwitchGearOf(
  snapshot: WorldSnapshot,
  content: ContentSet,
  e: EntitySnapshot,
  job: number | null,
  offWeapons?: OffWeapons,
  experienceLimit: number = components.DEFAULT_ASSISTANT_EXPERIENCE_LIMIT,
  learningSlowdown = 1,
): GiveSwitchGear {
  const pools = poolsOf(content);
  const carried = carriedGoodsOf(e);
  const weapon = heldWeaponOf(e);
  const { open } = roomOf(e);
  const dressed = isAdult(e) && !isFemale(e);
  const lacks: GiveSwitchId[] = [];
  const holds: GiveSwitchId[] = [];
  const carriesOf = (goods: readonly number[]): boolean => carried.some((good) => goods.includes(good));
  for (const [id, pool] of pools.switches) {
    if (carriesOf(pool.given)) holds.push(id);
    else if (
      dressed &&
      job !== null &&
      open[pool.slot] &&
      !carriesOf(pool.goods) &&
      (weapon === undefined || !(offWeapons?.(id) ?? pool.offByDefault).includes(weapon)) &&
      takerGroupOf(pools, pool, job, weapon) !== null &&
      (!pool.raisesExperience ||
        shortOfExperienceLimit(snapshot, content, e, job, experienceLimit, learningSlowdown))
    )
      lacks.push(id);
  }
  return { lacks, holds };
}

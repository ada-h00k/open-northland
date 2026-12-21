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
  isAdult,
  isFemale,
  isSettler,
  num,
  ownerPlayerOf,
  settlerJobType,
  speciesOfComponents,
} from './snapshot/index.js';

/** How many of a seat's men a give switch would still dress: those in the switch's pool (the working
 *  trades for a tool, the learning trades for an experience raise, the soldiers for a soldier's good or a
 *  battle draught, every grown man otherwise)
 *  with room for its good and none of its goods, nor a good formed from them, carried, in all and by
 *  group; a battle draught leaves out the soldiers whose weapon its line turns off. Approximation of the
 *  assistant's pass, which also leaves a posted guard (for all but mead), a man on an errand, a rider, a
 *  soldier armed at range for a rage draught and one armed hand to hand for Greek fire where they are: a
 *  count that stays above zero may hold such men. */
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
  return weapon === undefined ? job : job + (weapon + 1) * JOB_KEY_SPAN;
}

/** The job of a {@link tallyKey}; a monster's {@link speciesKey} is its own. */
function jobOfKey(key: number): number {
  return key < 0 ? key : key % JOB_KEY_SPAN;
}

/** The weapon good of a {@link tallyKey}, or undefined for a man who holds none. */
function weaponOfKey(key: number): number | undefined {
  return key < JOB_KEY_SPAN ? undefined : Math.floor(key / JOB_KEY_SPAN) - 1;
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
  const weapon = slotGood((e.components.Equipment as { weapon?: unknown } | undefined)?.weapon);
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
  reads: { values: ['Equipment', 'Settler', 'Owner', 'Monster'], presence: ['Female', 'Age'] },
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

/** The jobs of a switch's pools: every dressed trade (a hero keeps the arms its job carries) by the group
 *  it takes carried goods as, and the trades a tool helps; with the slot each wearable fills. Memoized
 *  per content. */
interface ContentPools {
  readonly men: Readonly<Record<AssistantGrantGroup, readonly number[]>>;
  readonly trades: readonly number[];
  /** The trades an experience raise helps ({@link systems.experienceRaiseHelpsJob}), every one a worker. */
  readonly learners: readonly number[];
  /** Each give switch's goods the content has, with the goods formed from them (provisions stand in for
   *  food and mead), and the slot they fill. */
  readonly switches: ReadonlyMap<GiveSwitchId, SwitchPool>;
}

interface SwitchPool {
  readonly goods: readonly number[];
  readonly slot: FilledSlot;
  /** A good only a soldier carries, or a battle draught, which only a fighter takes, so the other groups
   *  lack none. */
  readonly soldierOnly: boolean;
  /** For a thrown good, the weapon goods whose soldier takes it; null for any other good. */
  readonly throwers: ReadonlySet<number> | null;
  /** A company draught: the assistant sends no soldier for it. */
  readonly forCompany: boolean;
  /** A good that raises job experience: only the learning trades take it. */
  readonly raisesExperience: boolean;
}
const poolMemo = new WeakMap<ContentSet, ContentPools>();

function poolsOf(content: ContentSet): ContentPools {
  let pools = poolMemo.get(content);
  if (pools === undefined) {
    const men = content.jobs.map((j) => j.typeId).filter((job) => !systems.isHeroJob(content, job));
    const bySlug = new Map(content.goods.map((good) => [good.id, good]));
    const switches = new Map<GiveSwitchId, SwitchPool>();
    const throwerWeapons = systems.throwerWeaponGoods(content);
    for (const id of GIVE_SWITCH_IDS) {
      const goods = GIVE_SWITCH_GOODS[id].flatMap((slug) => {
        const good = bySlug.get(slug);
        return good === undefined ? [] : [good];
      });
      // A switch whose goods the content lacks, or that wear no slot the assistant fills, dresses nobody.
      const category = goods[0]?.equip?.category;
      if (category !== 'boots' && category !== 'tool' && category !== 'misc') continue;
      const formed = content.goods.filter((good) =>
        good.equip?.formedFrom?.some((pair) => pair.some((part) => GIVE_SWITCH_GOODS[id].includes(part))),
      );
      switches.set(id, {
        goods: [...goods, ...formed].map((good) => good.typeId),
        slot: category,
        soldierOnly: goods[0]?.equip?.soldierOnly === true || systems.isBattleDraught(goods[0]?.equip),
        // A thrown good goes only to the soldiers whose weapon throws it.
        throwers: goods[0]?.equip?.thrown === undefined ? null : throwerWeapons,
        forCompany: goods[0]?.equip?.companyHoldSeconds !== undefined,
        raisesExperience: goods[0]?.equip?.workExperiencePct !== undefined,
      });
    }
    const menOf = (group: AssistantGrantGroup): number[] =>
      men.filter((job) => systems.assistantGrantGroupOf(content, job) === group);
    pools = {
      men: { civilians: menOf('civilians'), workers: menOf('workers'), soldiers: menOf('soldiers') },
      trades: men.filter((job) => systems.toolHelpsJob(content, job)),
      learners: men.filter((job) => systems.experienceRaiseHelpsJob(content, job)),
      switches,
    };
    poolMemo.set(content, pools);
  }
  return pools;
}

const NO_WEAPONS: readonly number[] = [];

/** What each give switch of `seat` would still dress, off the gear tallies; nothing for no seat. A
 *  boots or tool switch dresses the men with that slot empty; a misc switch the men with a free misc
 *  place who carry none of its goods, less those holding a weapon `offWeapons` names for the switch. */
export function assistantShortagesOf(
  snapshot: WorldSnapshot,
  content: ContentSet,
  seat: number | null,
  offWeapons: (id: GiveSwitchId) => readonly number[] = () => NO_WEAPONS,
): AssistantShortages {
  const held = seat === null ? undefined : gearTalliesOf(snapshot).get(seat);
  if (held === undefined) return NO_SHORTAGES;
  const tallies = withSpeciesFolded(held, content);
  const pools = poolsOf(content);
  const shortages: Partial<Record<GiveSwitchId, AssistantShortage>> = {};
  for (const id of GIVE_SWITCH_IDS) {
    const resolved = pools.switches.get(id);
    if (resolved === undefined) {
      shortages[id] = NO_SHORTAGE;
      continue;
    }
    const { goods, slot, soldierOnly, throwers, forCompany, raisesExperience } = resolved;
    const off = offWeapons(id);
    const counted = (key: number, jobs: readonly number[]): boolean => {
      const weapon = weaponOfKey(key);
      if (throwers !== null && (weapon === undefined || !throwers.has(weapon))) return false;
      return jobs.includes(jobOfKey(key)) && (weapon === undefined || !off.includes(weapon));
    };
    const lackingAmong = (jobs: readonly number[]): number => {
      let open = 0;
      for (const [key, room] of tallies.open) if (counted(key, jobs)) open += room[slot];
      let carried = 0;
      if (slot === 'misc') {
        for (const good of goods) {
          for (const [key, count] of tallies.heldOpen.get(good) ?? []) {
            if (counted(key, jobs)) carried += count;
          }
        }
      }
      return Math.max(0, open - carried);
    };
    // A tool goes to the working trades alone and an experience raise to the learning ones, every one of
    // them a worker; a battle draught to the soldiers.
    const workersOnly = slot === 'tool' ? pools.trades : raisesExperience ? pools.learners : null;
    const byGroup =
      workersOnly !== null
        ? { civilians: 0, workers: lackingAmong(workersOnly), soldiers: 0 }
        : {
            civilians: soldierOnly || throwers !== null ? 0 : lackingAmong(pools.men.civilians),
            workers: soldierOnly || throwers !== null ? 0 : lackingAmong(pools.men.workers),
            soldiers: forCompany ? 0 : lackingAmong(pools.men.soldiers),
          };
    const lacking = components.ASSISTANT_GRANT_GROUPS.reduce((sum, group) => sum + byGroup[group], 0);
    shortages[id] = { lacking, byGroup };
  }
  return shortages as AssistantShortages;
}

import { type AssistantArmingIntent, type AssistantGrantGroup, components } from '@open-northland/sim';
import {
  GIVE_SWITCH_IDS,
  type GiveSwitchId,
  SIM_SWITCH_IDS,
  type SimSwitchId,
  WEAPON_LINE_SWITCH_IDS,
} from '@open-northland/world/game/assistant-grant-ids';
import { isRecord } from '../match-rules/presets.js';

/** The layout of the stored memory; the store reads a record of any other version as nothing remembered. */
export const ASSISTANT_MEMORY_VERSION = 1;

/** A weapon class's weapons or armour, or the weapons a give switch hands its good to. */
export type GearLineKey = `${'weapons' | 'armor'}:${AssistantArmingIntent}` | `draught:${GiveSwitchId}`;
export const GEAR_LINE_KEYS: readonly GearLineKey[] = [
  ...components.ASSISTANT_ARMING_INTENTS.flatMap(
    (intent) => [`weapons:${intent}`, `armor:${intent}`] as const,
  ),
  ...WEAPON_LINE_SWITCH_IDS.map((id) => `draught:${id}` as const),
];

/** A gear line by good id, which outlives the content's numbering; `off` names goods of `order`. */
export interface RememberedLine {
  readonly order: readonly string[];
  readonly off: readonly string[];
}

/** A give switch left on. */
export interface RememberedGive {
  /** The groups its good goes to; null for everyone it serves. */
  readonly groups: readonly AssistantGrantGroup[] | null;
  /** A man is handed two units of it. */
  readonly pair: boolean;
}

/** The assistant settings a player's new games start with, one set for every nation. It holds only what
 *  departs from a game's own start, so a default changed later reaches the player. */
export interface AssistantMemory {
  readonly version: typeof ASSISTANT_MEMORY_VERSION;
  readonly gives: Readonly<Partial<Record<GiveSwitchId, RememberedGive>>>;
  readonly switches: Readonly<Partial<Record<SimSwitchId, boolean>>>;
  readonly lines: Readonly<Partial<Record<GearLineKey, RememberedLine>>>;
  readonly experienceLimit: number | null;
  /** The counters that never drain. A finite count is an order of one game and is not kept. */
  readonly endless: readonly components.AssistantCounterKind[];
}

export const NO_ASSISTANT_MEMORY: AssistantMemory = {
  version: ASSISTANT_MEMORY_VERSION,
  gives: {},
  switches: {},
  lines: {},
  experienceLimit: null,
  endless: [],
};

/** What `read` answers for each id, in the order of `ids`, without those it answers undefined for. */
export function recordOf<K extends string, V>(
  ids: readonly K[],
  read: (id: K) => V | undefined,
): Partial<Record<K, V>> {
  const record: Partial<Record<K, V>> = {};
  for (const id of ids) {
    const value = read(id);
    if (value !== undefined) record[id] = value;
  }
  return record;
}

const names = (value: unknown): readonly string[] =>
  Array.isArray(value) ? [...new Set(value.filter((name): name is string => typeof name === 'string'))] : [];

function parseGive(value: unknown): RememberedGive | undefined {
  if (!isRecord(value)) return undefined;
  const given = names(value.groups);
  const groups = components.ASSISTANT_GRANT_GROUPS.filter((group) => given.includes(group));
  return { groups: groups.length === 0 ? null : groups, pair: value.pair === true };
}

function parseLine(value: unknown): RememberedLine | undefined {
  if (!isRecord(value)) return undefined;
  const order = names(value.order);
  if (order.length === 0) return undefined;
  return { order, off: names(value.off).filter((good) => order.includes(good)) };
}

function isExperienceLimit(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= components.ASSISTANT_EXPERIENCE_LIMIT_MIN &&
    value <= components.ASSISTANT_EXPERIENCE_LIMIT_MAX
  );
}

/** The stored memory; a record of another version, or none, reads as nothing remembered. */
export function parseAssistantMemory(value: unknown): AssistantMemory {
  if (!isRecord(value) || value.version !== ASSISTANT_MEMORY_VERSION) return NO_ASSISTANT_MEMORY;
  const gives = isRecord(value.gives) ? value.gives : {};
  const switches = isRecord(value.switches) ? value.switches : {};
  const lines = isRecord(value.lines) ? value.lines : {};
  const endless = names(value.endless);
  return {
    version: ASSISTANT_MEMORY_VERSION,
    gives: recordOf(GIVE_SWITCH_IDS, (id) => parseGive(gives[id])),
    switches: recordOf(SIM_SWITCH_IDS, (id) => {
      const on = switches[id];
      return typeof on === 'boolean' ? on : undefined;
    }),
    lines: recordOf(GEAR_LINE_KEYS, (key) => parseLine(lines[key])),
    experienceLimit: isExperienceLimit(value.experienceLimit) ? value.experienceLimit : null,
    endless: [...components.INFINITE_COUNTER_KINDS].filter((kind) => endless.includes(kind)),
  };
}

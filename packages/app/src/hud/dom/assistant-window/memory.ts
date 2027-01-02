import {
  ASSISTANT_MEMORY_VERSION,
  type AssistantMemory,
  GEAR_LINE_KEYS,
  type GearLineKey,
  type RememberedGive,
  type RememberedLine,
  recordOf,
} from '@open-northland/client-shell/settings/assistant-memory';
import { components } from '@open-northland/sim';
import {
  type AssistantGrantId,
  AUDIENCE_SWITCH_IDS,
  GIVE_SWITCH_IDS,
  type GiveSwitchId,
  SIM_SWITCH_IDS,
  SWITCHES_ON_AT_START,
} from '@open-northland/world/game/assistant-grant-ids';
import { AUDIENCE_GROUPS, type GearLine, offeredLine, sameGear } from './model.js';
import type { AssistantSettings } from './settings.js';

/** A good's id by its type in the running content, and back. */
export interface GoodNames {
  readonly goodIdOf: (goodType: number) => string | undefined;
  readonly goodTypeOf: (goodId: string) => number | undefined;
}

/** What of the settings the window shows now, which is all a press remembers. */
export interface ShownSettings {
  readonly row: (id: AssistantGrantId) => boolean;
  /** A weapon or armour good on the strips. */
  readonly gear: (goodType: number) => boolean;
}

function namedLine(line: GearLine, { goodIdOf }: GoodNames): RememberedLine {
  const named = (goods: readonly number[]) => goods.flatMap((good) => goodIdOf(good) ?? []);
  return { order: named(line.order), off: named(line.off) };
}

/** `line` with the goods `memory` knows in its order and state: they trade places among themselves, and a
 *  good it does not know stays where the game put it. */
export function recalledLine(line: RememberedLine, memory: RememberedLine | undefined): RememberedLine {
  if (memory === undefined) return line;
  const known = memory.order.filter((good) => line.order.includes(good));
  let next = 0;
  const order = line.order.map((good) => (known.includes(good) ? (known[next++] ?? good) : good));
  const off = order.filter((good) => (known.includes(good) ? memory.off : line.off).includes(good));
  return { order, off };
}

/**
 * The line to remember once the player sees `shown` of one that started as `standard`, `previous` being the
 * one remembered so far. A good off the strip keeps its place and state there, and a line that says no more
 * than the game's own start is not remembered.
 */
export function rememberedLine(
  previous: RememberedLine | undefined,
  shown: RememberedLine,
  standard: RememberedLine,
): RememberedLine | undefined {
  const onStrip = (good: string): boolean => shown.order.includes(good);
  if (sameGear(offeredLine(recalledLine(standard, previous), onStrip), shown)) return previous;
  const before = previous ?? { order: [], off: [] };
  if (before.order.every(onStrip) && sameGear(offeredLine(standard, onStrip), shown)) return undefined;
  const known = shown.order.filter((good) => before.order.includes(good));
  let next = 0;
  const order = before.order.map((good) => (onStrip(good) ? (known[next++] ?? good) : good));
  // A good new to the memory goes right behind the one before it on the strip.
  shown.order.forEach((good, at) => {
    const ahead = shown.order[at - 1];
    if (!order.includes(good)) order.splice(ahead === undefined ? 0 : order.indexOf(ahead) + 1, 0, good);
  });
  return { order, off: [...before.off.filter((good) => !onStrip(good)), ...shown.off] };
}

/** A give row left on; undefined for one that hands nothing out, as in a game's own start. */
function giveNow(settings: AssistantSettings, id: GiveSwitchId): RememberedGive | undefined {
  if (!settings.isOn(id)) return undefined;
  const pair = settings.pair(id);
  if (!AUDIENCE_SWITCH_IDS.includes(id)) return { groups: null, pair };
  const groups = settings.audience(id);
  if (groups.length === 0) return undefined;
  const everyone = AUDIENCE_GROUPS.every((group) => !settings.serves(id, group) || groups.includes(group));
  return { groups: everyone ? null : groups, pair };
}

/** `previous` with the settings as the window shows them; what it does not show stays as it was remembered. */
export function rememberSettings(
  previous: AssistantMemory,
  settings: AssistantSettings,
  shown: ShownSettings,
  names: GoodNames,
): AssistantMemory {
  const lines = new Map(settings.lines.map((line) => [line.key, line]));
  const lineNow = (key: GearLineKey): RememberedLine | undefined => {
    const line = lines.get(key);
    const before = previous.lines[key];
    if (line === undefined || (line.row !== null && !shown.row(line.row))) return before;
    return rememberedLine(
      before,
      namedLine(offeredLine(line.now(), shown.gear), names),
      namedLine(line.standard(), names),
    );
  };
  const limit = settings.limit();
  return {
    version: ASSISTANT_MEMORY_VERSION,
    gives: recordOf(GIVE_SWITCH_IDS, (id) => (shown.row(id) ? giveNow(settings, id) : previous.gives[id])),
    switches: recordOf(SIM_SWITCH_IDS, (id) => {
      if (!shown.row(id)) return previous.switches[id];
      const on = settings.isOn(id);
      return on === SWITCHES_ON_AT_START.includes(id) ? undefined : on;
    }),
    lines: recordOf(GEAR_LINE_KEYS, lineNow),
    experienceLimit: limit === components.DEFAULT_ASSISTANT_EXPERIENCE_LIMIT ? null : limit,
    endless: [...components.INFINITE_COUNTER_KINDS].filter((kind) => settings.counter(kind).infinite),
  };
}

/** Set a game that has just started to `memory`, rows the window does not show included: one that appears
 *  later, as loot comes in, appears as it was remembered. Only what differs is written. */
export function recallSettings(memory: AssistantMemory, settings: AssistantSettings, names: GoodNames): void {
  for (const id of GIVE_SWITCH_IDS) {
    const give = memory.gives[id];
    if (give === undefined) continue;
    if (give.groups === null) settings.setOn(id, true);
    else settings.setAudience(id, give.groups);
    if (give.pair) settings.setPair(id, true);
  }
  for (const id of SIM_SWITCH_IDS) {
    const on = memory.switches[id];
    if (on !== undefined && on !== settings.isOn(id)) settings.setOn(id, on);
  }
  for (const line of settings.lines) {
    const now = namedLine(line.now(), names);
    const recalled = recalledLine(now, memory.lines[line.key]);
    if (sameGear(now, recalled)) continue;
    const typed = (goods: readonly string[]) => goods.flatMap((good) => names.goodTypeOf(good) ?? []);
    line.set({ order: typed(recalled.order), off: typed(recalled.off) });
  }
  if (memory.experienceLimit !== null) settings.setLimit(memory.experienceLimit);
  for (const kind of memory.endless) {
    settings.setCounter(kind, { value: settings.counter(kind).value, infinite: true });
  }
}

/** Whether both hold the same. Records compare as text, since every one is built in the order of its ids. */
export const sameMemory = (a: AssistantMemory, b: AssistantMemory): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

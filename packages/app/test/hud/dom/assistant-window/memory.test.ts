import {
  type AssistantMemory,
  NO_ASSISTANT_MEMORY,
  parseAssistantMemory,
} from '@open-northland/client-shell/settings/assistant-memory';
import { components } from '@open-northland/sim';
import {
  type AssistantGrantId,
  GIVE_SWITCH_IDS,
  type GiveSwitchId,
  GRANT_IDS,
  isGiveSwitch,
  SWITCHES_ON_AT_START,
} from '@open-northland/world/game/assistant-grant-ids';
import { describe, expect, it } from 'vitest';
import type { AssistantSource } from '../../../../src/hud/dom/assistant-window/index.js';
import {
  recalledLine,
  recallSettings,
  rememberedLine,
  rememberSettings,
  type ShownSettings,
  sameMemory,
} from '../../../../src/hud/dom/assistant-window/memory.js';
import {
  AUDIENCE_GROUPS,
  type GearLine,
  type RowAudience,
} from '../../../../src/hud/dom/assistant-window/model.js';
import {
  type AssistantSettings,
  createAssistantSettings,
} from '../../../../src/hud/dom/assistant-window/settings.js';

const LONG_BOW = 1;
const SHORT_BOW = 2;
const CROSSBOW = 3;
const GOOD_IDS = new Map([
  [LONG_BOW, 'bow_long'],
  [SHORT_BOW, 'bow_short'],
  [CROSSBOW, 'crossbow'],
]);
const NAMES = {
  goodIdOf: (good: number) => GOOD_IDS.get(good),
  goodTypeOf: (id: string) => [...GOOD_IDS].find(([, name]) => name === id)?.[0],
};
const EMPTY_LINE: GearLine = { order: [], off: [] };

interface Nation {
  /** The bows a game starts with, another nation's last. */
  readonly bows: readonly number[];
  readonly madeBows: readonly number[];
  readonly hiddenRows: readonly AssistantGrantId[];
}
const VIKINGS: Nation = {
  bows: [LONG_BOW, SHORT_BOW, CROSSBOW],
  madeBows: [LONG_BOW, SHORT_BOW],
  hiddenRows: ['giveBeer', 'practiseTrades'],
};
const FRANKS: Nation = {
  bows: [CROSSBOW, LONG_BOW, SHORT_BOW],
  madeBows: [CROSSBOW, LONG_BOW, SHORT_BOW],
  hiddenRows: ['giveBerserkerBrew', 'practiseTrades'],
};

/** A new game of `nation`, whose sim takes each order at once, and the writes it took. */
function newGame(nation: Nation): {
  settings: AssistantSettings;
  shown: ShownSettings;
  writes: string[];
  /** Run `press` while the session drops every order, which the window's seams do not hear of. */
  refusing: (press: () => void) => void;
} {
  const writes: string[] = [];
  let takes = true;
  const counters = components.defaultAssistantCounters();
  const on = Object.fromEntries(GRANT_IDS.map((id) => [id, SWITCHES_ON_AT_START.includes(id)])) as Record<
    AssistantGrantId,
    boolean
  >;
  const audiences = Object.fromEntries(GIVE_SWITCH_IDS.map((id) => [id, AUDIENCE_GROUPS])) as Record<
    GiveSwitchId,
    RowAudience
  >;
  const pairs = new Set<GiveSwitchId>();
  const bows: GearLine = { order: nation.bows, off: [] };
  let bowLine = bows;
  let limit = components.DEFAULT_ASSISTANT_EXPERIENCE_LIMIT;
  const write = (what: string, apply: () => void): true => {
    if (takes) {
      writes.push(what);
      apply();
    }
    return true;
  };
  const source: Parameters<typeof createAssistantSettings>[0] = {
    counters: {
      read: () => counters,
      set: (kind, state) =>
        write(kind, () => {
          counters[kind] = state;
        }),
    },
    switches: {
      read: () => ({ ...on }),
      set: (id, enabled) =>
        write(id, () => {
          on[id] = enabled;
        }),
      offered: () => true,
      readPair: (id) => pairs.has(id),
      setPair: (id, pair) => write(`pair:${id}`, () => (pair ? pairs.add(id) : pairs.delete(id))),
      readAudiences: () => ({ ...audiences }),
      setAudience: (id, groups) =>
        write(`audience:${id}`, () => {
          audiences[id] = groups;
        }),
      servesSoldiers: (id) => id !== 'giveBeer',
    },
    weapons: {
      read: (intent) => (intent === 'trainBow' ? bowLine : EMPTY_LINE),
      set: (_intent, choice) =>
        write('weapons', () => {
          bowLine = choice;
        }),
    },
    armor: { read: () => EMPTY_LINE, set: () => false },
    weaponLines: { read: () => EMPTY_LINE, set: () => false },
    standard: {
      weapons: (intent) => (intent === 'trainBow' ? bows : EMPTY_LINE),
      armor: () => EMPTY_LINE,
      weaponLine: () => EMPTY_LINE,
    } satisfies AssistantSource['standard'],
    experienceLimit: {
      read: () => limit,
      set: (percent) =>
        write('limit', () => {
          limit = percent;
        }),
    },
  };
  const settings = createAssistantSettings(source);
  return {
    settings,
    shown: {
      row: (id) => !nation.hiddenRows.includes(id),
      gear: (good) => nation.madeBows.includes(good),
    },
    writes,
    refusing: (press) => {
      takes = false;
      press();
      takes = true;
    },
  };
}

/** What a press remembers after a new game of `nation` recalled `memory` and the player did `play`. */
function playAndRemember(
  memory: AssistantMemory,
  nation: Nation,
  play: (settings: AssistantSettings) => void = () => undefined,
): AssistantMemory {
  const { settings, shown } = newGame(nation);
  recallSettings(memory, settings, NAMES);
  play(settings);
  // The store hands the next game what it parsed.
  return parseAssistantMemory(JSON.parse(JSON.stringify(rememberSettings(memory, settings, shown, NAMES))));
}

describe('the assistant memory', () => {
  it("keeps one nation's own good through a press in another nation's game", () => {
    const vikings = playAndRemember(NO_ASSISTANT_MEMORY, VIKINGS, (s) => s.setOn('giveBerserkerBrew', true));
    const franks = playAndRemember(vikings, FRANKS, (s) => {
      s.gear('weapons', 'trainBow').set({ order: [CROSSBOW, SHORT_BOW, LONG_BOW], off: [SHORT_BOW] });
    });
    const next = newGame(VIKINGS);
    recallSettings(franks, next.settings, NAMES);
    expect(next.settings.isOn('giveBerserkerBrew')).toBe(true);
    expect(next.settings.gear('weapons', 'trainBow').now()).toEqual({
      order: [CROSSBOW, SHORT_BOW, LONG_BOW],
      off: [SHORT_BOW],
    });
  });

  it('sets a row the window does not show, so loot finds it as remembered', () => {
    const memory = playAndRemember(NO_ASSISTANT_MEMORY, VIKINGS, (s) => s.setOn('giveBerserkerBrew', true));
    const franks = newGame(FRANKS);
    recallSettings(memory, franks.settings, NAMES);
    expect(franks.settings.isOn('giveBerserkerBrew')).toBe(true);
  });

  it('brings back every kind of setting, and of the counters only the endless ones', () => {
    const memory = playAndRemember(NO_ASSISTANT_MEMORY, VIKINGS, (s) => {
      s.setAudience('giveMead', ['workers']);
      s.setOn('giveFood', true);
      s.setPair('giveFood', true);
      s.setOn('upgradeTools', false);
      s.setOn('moveFlags', true);
      s.setLimit(40);
      s.setCounter('extraMen', { value: 3, infinite: true });
      s.setCounter('trainSword', { value: 20, infinite: false });
    });
    const { settings } = newGame(VIKINGS);
    recallSettings(memory, settings, NAMES);
    expect(settings.audience('giveMead')).toEqual(['workers']);
    expect(settings.isOn('giveFood') && settings.pair('giveFood')).toBe(true);
    expect(settings.isOn('upgradeTools')).toBe(false);
    expect(settings.isOn('moveFlags')).toBe(true);
    expect(settings.limit()).toBe(40);
    expect(settings.counter('extraMen')).toEqual({ value: 0, infinite: true });
    expect(settings.counter('trainSword')).toEqual({ value: 0, infinite: false });
  });

  it('remembers nothing of a game left as it started, and orders nothing for it', () => {
    expect(playAndRemember(NO_ASSISTANT_MEMORY, FRANKS)).toEqual(NO_ASSISTANT_MEMORY);
    const { settings, writes } = newGame(FRANKS);
    recallSettings(NO_ASSISTANT_MEMORY, settings, NAMES);
    expect(writes).toEqual([]);
  });

  it('orders a setting the player pressed while the session took no orders', () => {
    const memory = playAndRemember(NO_ASSISTANT_MEMORY, VIKINGS, (s) => s.setOn('moveFlags', true));
    const { settings, refusing, writes } = newGame(VIKINGS);
    refusing(() => settings.setOn('moveFlags', true));
    expect(settings.isOn('moveFlags')).toBe(true);
    settings.dropHeld();
    recallSettings(memory, settings, NAMES);
    expect(writes).toEqual(['moveFlags']);
  });

  it('forgets a shown row switched off again', () => {
    const on = playAndRemember(NO_ASSISTANT_MEMORY, VIKINGS, (s) => s.setAudience('giveMead', ['soldiers']));
    expect(playAndRemember(on, VIKINGS, (s) => s.setAudience('giveMead', []))).toEqual(NO_ASSISTANT_MEMORY);
  });

  it('reads as kept in the next game of any nation, until something changes', () => {
    const memory = playAndRemember(NO_ASSISTANT_MEMORY, FRANKS, (s) => {
      s.setOn('giveBeer', true);
      s.gear('weapons', 'trainBow').set({ order: [SHORT_BOW, CROSSBOW, LONG_BOW], off: [CROSSBOW] });
    });
    for (const nation of [FRANKS, VIKINGS]) {
      const { settings, shown } = newGame(nation);
      recallSettings(memory, settings, NAMES);
      const now = () => rememberSettings(memory, settings, shown, NAMES);
      expect(sameMemory(now(), memory)).toBe(true);
      settings.setOn('giveBoots', true);
      expect(sameMemory(now(), memory)).toBe(false);
    }
  });

  it('serves everyone a good serves, whichever groups that is', () => {
    const memory = playAndRemember(NO_ASSISTANT_MEMORY, FRANKS, (s) =>
      s.setAudience('giveBeer', ['civilians', 'workers']),
    );
    expect(memory.gives.giveBeer?.groups).toBeNull();
    expect(isGiveSwitch('giveBeer')).toBe(true);
  });
});

describe('recalledLine', () => {
  it('orders the goods it knows among themselves and leaves the rest in place', () => {
    expect(
      recalledLine({ order: ['a', 'b', 'c'], off: ['b'] }, { order: ['c', 'x', 'a'], off: ['a'] }),
    ).toEqual({
      order: ['c', 'b', 'a'],
      off: ['b', 'a'],
    });
  });
});

describe('rememberedLine', () => {
  const standard = { order: ['a', 'b', 'c'], off: [] };

  it('keeps the place and state of a good off the strip', () => {
    expect(
      rememberedLine({ order: ['c', 'a', 'b'], off: ['c'] }, { order: ['b', 'a'], off: [] }, standard),
    ).toEqual({ order: ['c', 'b', 'a'], off: ['c'] });
  });

  it('puts a good new to it behind the one before it on the strip', () => {
    expect(
      rememberedLine({ order: ['b', 'x', 'a'], off: [] }, { order: ['b', 'c', 'a'], off: [] }, standard),
    ).toEqual({ order: ['b', 'c', 'x', 'a'], off: [] });
  });

  it("drops a line put back to the game's own start", () => {
    expect(rememberedLine({ order: ['b', 'a'], off: [] }, standard, standard)).toBeUndefined();
  });
});

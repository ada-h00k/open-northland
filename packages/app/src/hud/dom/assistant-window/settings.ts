import type { GearLineKey } from '@open-northland/client-shell/settings/assistant-memory';
import { components } from '@open-northland/sim';
import {
  type AssistantGrantId,
  type GiveSwitchId,
  WEAPON_LINE_SWITCH_IDS,
} from '@open-northland/world/game/assistant-grant-ids';
import type { AssistantSource, ClassIntent } from './index.js';
import {
  type AudienceGroup,
  type GearLine,
  NOBODY,
  PressHold,
  type RowAudience,
  sameAudience,
  sameCounter,
  sameGear,
} from './model.js';

type CounterKind = components.AssistantCounterKind;
type CounterState = components.AssistantCounterState;
export type GearKind = 'weapons' | 'armor';

/** One gear line of the seat. */
export interface LineSetting {
  readonly key: GearLineKey;
  /** The give row that carries the line; null for a weapon class's own. */
  readonly row: GiveSwitchId | null;
  now(): GearLine;
  /** The line as the seat's game started with it. */
  standard(): GearLine;
  /** False when the write was rejected. */
  set(choice: GearLine): boolean;
}

/**
 * The seat's assistant settings as its window shows them: a value just set stands over the live one until the
 * sim shows it ({@link PressHold}). Every setter answers false when the write was rejected, and then changes
 * nothing.
 */
export interface AssistantSettings {
  /** Take the live values of `tick`. */
  refresh(tick: number): void;
  /** Let every live value lead again, for orders the session never took. */
  dropHeld(): void;
  counter(kind: CounterKind): CounterState;
  setCounter(kind: CounterKind, state: CounterState): boolean;
  isOn(id: AssistantGrantId): boolean;
  setOn(id: AssistantGrantId, on: boolean): boolean;
  pair(id: GiveSwitchId): boolean;
  setPair(id: GiveSwitchId, pair: boolean): boolean;
  /** The groups the row's good goes to; none while it is off. */
  audience(id: GiveSwitchId): RowAudience;
  /** No group is the row off. */
  setAudience(id: GiveSwitchId, groups: RowAudience): boolean;
  /** Whether the assistant hands the row's good to `group` at all: no soldier takes a company draught. */
  serves(id: GiveSwitchId, group: AudienceGroup): boolean;
  gear(kind: GearKind, intent: ClassIntent): LineSetting;
  /** The weapon line of a give switch of {@link WEAPON_LINE_SWITCH_IDS}. */
  weaponLine(id: GiveSwitchId): LineSetting;
  readonly lines: readonly LineSetting[];
  limit(): number;
  setLimit(percent: number): boolean;
}

export function createAssistantSettings(
  source: Pick<
    AssistantSource,
    'counters' | 'switches' | 'weapons' | 'armor' | 'weaponLines' | 'standard' | 'experienceLimit'
  >,
): AssistantSettings {
  const { counters, switches, weaponLines, standard, experienceLimit } = source;
  let tick = 0;
  let liveCounters = counters.read();
  let liveSwitches = switches.read();
  let liveAudiences = switches.readAudiences();

  const heldCounters = new PressHold<CounterKind, CounterState>(sameCounter);
  const heldSwitches = new PressHold<AssistantGrantId, boolean>((a, b) => a === b);
  const heldPairs = new PressHold<GiveSwitchId, boolean>((a, b) => a === b);
  const heldAudiences = new PressHold<GiveSwitchId, RowAudience>(sameAudience);
  const heldLines = new PressHold<GearLineKey, GearLine>(sameGear);
  const heldLimit = new PressHold<'experience', number>((a, b) => a === b);

  /** Write a value and hold it over `live`, what the sim showed at the press. */
  const put = <K, T>(hold: PressHold<K, T>, key: K, value: T, live: T, write: () => boolean): boolean => {
    if (!write()) return false;
    hold.hold(key, value, live, tick);
    return true;
  };

  const line = (
    key: GearLineKey,
    row: GiveSwitchId | null,
    read: () => GearLine,
    atStart: () => GearLine,
    write: (choice: GearLine) => boolean,
  ): LineSetting => ({
    key,
    row,
    now: () => heldLines.shown(key, read(), tick),
    standard: atStart,
    set: (choice) => put(heldLines, key, choice, read(), () => write(choice)),
  });
  const gearLine = (kind: GearKind, intent: ClassIntent): LineSetting =>
    line(
      `${kind}:${intent}`,
      null,
      () => source[kind].read(intent),
      () => standard[kind](intent),
      (choice) => source[kind].set(intent, choice),
    );
  const perIntent = (kind: GearKind): Readonly<Record<ClassIntent, LineSetting>> => ({
    trainSword: gearLine(kind, 'trainSword'),
    trainSpear: gearLine(kind, 'trainSpear'),
    trainBow: gearLine(kind, 'trainBow'),
  });
  const gear: Readonly<Record<GearKind, Readonly<Record<ClassIntent, LineSetting>>>> = {
    weapons: perIntent('weapons'),
    armor: perIntent('armor'),
  };
  const lineSettings = new Map(
    WEAPON_LINE_SWITCH_IDS.map((id) => [
      id,
      line(
        `line:${id}`,
        id,
        () => weaponLines.read(id),
        () => standard.weaponLine(id),
        (choice) => weaponLines.set(id, choice),
      ),
    ]),
  );

  const isOn = (id: AssistantGrantId): boolean => heldSwitches.shown(id, liveSwitches[id], tick);
  const setOn = (id: AssistantGrantId, on: boolean): boolean =>
    put(heldSwitches, id, on, liveSwitches[id], () => switches.set(id, on));
  const serves = (id: GiveSwitchId, group: AudienceGroup): boolean =>
    group !== 'soldiers' || switches.servesSoldiers(id);

  return {
    refresh(now) {
      tick = now;
      liveCounters = counters.read();
      liveSwitches = switches.read();
      liveAudiences = switches.readAudiences();
    },
    dropHeld() {
      const holds = [heldCounters, heldSwitches, heldPairs, heldAudiences, heldLines, heldLimit];
      for (const hold of holds) hold.clear();
    },
    counter: (kind) => heldCounters.shown(kind, liveCounters[kind], tick),
    setCounter: (kind, state) =>
      put(heldCounters, kind, state, liveCounters[kind], () => counters.set(kind, state)),
    isOn,
    setOn,
    pair: (id) => heldPairs.shown(id, switches.readPair(id), tick),
    setPair: (id, pair) => put(heldPairs, id, pair, switches.readPair(id), () => switches.setPair(id, pair)),
    serves,
    audience: (id) =>
      isOn(id)
        ? heldAudiences.shown(id, liveAudiences[id], tick).filter((group) => serves(id, group))
        : NOBODY,
    setAudience: (id, groups) => {
      if (groups.length === 0) return setOn(id, false);
      // The groups go first, so no man outside them is dressed in the tick between them and the grant.
      return (
        put(heldAudiences, id, groups, liveAudiences[id], () => switches.setAudience(id, groups)) &&
        setOn(id, true)
      );
    },
    gear: (kind, intent) => gear[kind][intent],
    weaponLine: (id) => {
      const setting = lineSettings.get(id);
      if (setting === undefined) throw new Error(`assistant: ${id} has no weapon line`);
      return setting;
    },
    lines: [
      ...components.ASSISTANT_ARMING_INTENTS.flatMap((intent) => [gear.weapons[intent], gear.armor[intent]]),
      ...lineSettings.values(),
    ],
    limit: () => heldLimit.shown('experience', experienceLimit.read(), tick),
    setLimit: (percent) =>
      put(heldLimit, 'experience', percent, experienceLimit.read(), () => experienceLimit.set(percent)),
  };
}

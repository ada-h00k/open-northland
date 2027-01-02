import { messages } from '@open-northland/i18n';

export const CONTROL_GROUP_ACTIONS = [
  'controlGroup1',
  'controlGroup2',
  'controlGroup3',
  'controlGroup4',
  'controlGroup5',
  'controlGroup6',
  'controlGroup7',
  'controlGroup8',
  'controlGroup9',
  'controlGroup0',
] as const;

export type ControlGroupAction = (typeof CONTROL_GROUP_ACTIONS)[number];
export type ControlGroupMode = 'recall' | 'replace' | 'add';

const CONTROL_GROUP_REPLACE_ACTIONS = CONTROL_GROUP_ACTIONS.map((group) => `${group}Replace` as const);
const CONTROL_GROUP_ADD_ACTIONS = CONTROL_GROUP_ACTIONS.map((group) => `${group}Add` as const);

export const CONTROL_GROUP_BINDING_ACTIONS = [
  ...CONTROL_GROUP_ACTIONS,
  ...CONTROL_GROUP_REPLACE_ACTIONS,
  ...CONTROL_GROUP_ADD_ACTIONS,
] as const;

export type ControlGroupBindingAction = (typeof CONTROL_GROUP_BINDING_ACTIONS)[number];

/** A spectator's keys to watch the first nine seats of its picker, in the picker's order. */
export const SPECTATOR_SEAT_ACTIONS = [
  'watchSeat1',
  'watchSeat2',
  'watchSeat3',
  'watchSeat4',
  'watchSeat5',
  'watchSeat6',
  'watchSeat7',
  'watchSeat8',
  'watchSeat9',
] as const;

export const SPECTATOR_ACTIONS = [
  ...SPECTATOR_SEAT_ACTIONS,
  'watchPlayersSight',
  'watchRevealedMap',
] as const;

export type SpectatorAction = (typeof SPECTATOR_ACTIONS)[number];

/** The keys that press the buttons a map pins to its shortcut row, in the row's order. */
export const MAP_BUTTON_ACTIONS = [
  'mapButton1',
  'mapButton2',
  'mapButton3',
  'mapButton4',
  'mapButton5',
  'mapButton6',
  'mapButton7',
  'mapButton8',
] as const;

export type MapButtonAction = (typeof MAP_BUTTON_ACTIONS)[number];

/** Display order of the bindings table; also the priority order when stored bindings collide. */
export const KEYBINDING_ACTIONS = [
  'panUp',
  'panDown',
  'panLeft',
  'panRight',
  'pauseToggle',
  'speedCycle',
  'gameMenu',
  'loadGame',
  'saveGame',
  'quickLoad',
  'quickSave',
  'mission',
  'construction',
  'residents',
  'assistant',
  'statistics',
  'diplomacy',
  'diplomacyMap',
  'knowledge',
  'network',
  'hudToggle',
  'revealToggle',
  'jumpToStore',
  'actionRing',
  'professionPicker',
  'equipmentPicker',
  'assignWorkplace',
  'assignHome',
  'attackMove',
  'patrol',
  'dockShips',
  'workFlagOrder',
  'mapPingMode',
  'roadTool',
  'palisadeTool',
  'upgradeGround',
  'gateTool',
  'stoneWallTool',
  'forbiddenZoneBrush',
  'turnWallPiece',
  'upgradeBuilding',
  'prioritizeSite',
  'defenceOn',
  'defenceOff',
  'buildingAlarm',
  'nextAlike',
  'nextCivilian',
  'addNextCivilian',
  'selectCivilians',
  'addCivilians',
  'nextScout',
  'addNextScout',
  'selectScouts',
  'addScouts',
  'nextSingleWoman',
  'addNextSingleWoman',
  'selectSingleWomen',
  'addSingleWomen',
  'nextBuilder',
  'addNextBuilder',
  'selectBuilders',
  'addBuilders',
  'selectSoldiers',
  'addSoldiers',
  'selectHeroes',
  'addHeroes',
  'keepHeroes',
  'keepSoldiers',
  ...MAP_BUTTON_ACTIONS,
  ...CONTROL_GROUP_BINDING_ACTIONS,
  ...SPECTATOR_ACTIONS,
] as const;

/** Rebindable player actions. */
export type KeybindingAction = (typeof KEYBINDING_ACTIONS)[number];

/** An action answers to up to two chords; labels name the main one while it is bound. */
export const KEYBINDING_SLOTS = ['main', 'alternative'] as const;
export type KeybindingSlot = (typeof KEYBINDING_SLOTS)[number];

/** A binding is a normalized input chord; `null` is unbound. */
export type SlotBindings = Readonly<Record<KeybindingAction, string | null>>;
export type KeyBindings = Readonly<Record<KeybindingSlot, SlotBindings>>;

const controlGroupDefaults = Object.fromEntries(
  CONTROL_GROUP_ACTIONS.flatMap((action, index) => {
    const digit = index === 9 ? 0 : index + 1;
    return [
      [action, `Digit${digit}`],
      [`${action}Replace`, `Ctrl+Digit${digit}`],
      [`${action}Add`, `Shift+Digit${digit}`],
    ];
  }),
) as Pick<SlotBindings, ControlGroupBindingAction>;

const spectatorSeatDefaults = Object.fromEntries(
  SPECTATOR_SEAT_ACTIONS.map((action, index) => [action, `Digit${index + 1}`]),
) as Pick<SlotBindings, (typeof SPECTATOR_SEAT_ACTIONS)[number]>;

const mapButtonDefaults = Object.fromEntries(
  MAP_BUTTON_ACTIONS.map((action, index) => [action, `Shift+F${index + 1}`]),
) as Pick<SlotBindings, MapButtonAction>;

/** The default key that hides the interface, the game's and the map editor's alike. */
export const HUD_TOGGLE_KEY = 'F8';
/** The default key of the see-through view, the game's and the map editor's alike. */
export const REVEAL_TOGGLE_KEY = 'Tab';

const DEFAULT_MAIN_BINDINGS: SlotBindings = {
  panLeft: 'ArrowLeft',
  panRight: 'ArrowRight',
  panUp: 'ArrowUp',
  panDown: 'ArrowDown',
  // The defaults follow the original's keys where it has one: F3 load, F4 save, F5 diplomacy, F6
  // statistics, B, E, S, D, Shift+D, V, Shift+V, P, L, H, the selection keys . , / M F Y, C, W and the
  // digit groups. Ours: Esc's game menu (the original's options sit on F2), F1 the mission (the
  // original's help), F2 the subjects (the original's F7), F7 the knowledge (the original's technology
  // tree on F8), F8 the HUD, N the network panel of a relayed game (a letter: Mac keyboards give F9 to
  // media keys), O the diplomacy map, Q for the original's A (Assign Work Place), so A stays
  // attack-move, Tab the see-through view and U the shown site's build priority (the original has
  // neither), J the patrol, the last free letter since P pauses, R the shown building's Upgrade, Alt+V
  // the shown building's alarm beside the original's V, Shift+Tab the next of the shown one's kind, I the
  // selection's equipment window (the common inventory key), Z the selected ships' dock order, Shift with
  // F1 to F8 a map's pinned buttons,
  // ' the next free builder beside the original's . , and /; with those four, Shift adds the next
  // one the key picks, Alt selects all of them and Shift+Alt adds them all. Shift+F adds every hero as
  // the original's Shift+M adds the soldiers.
  pauseToggle: 'KeyP',
  speedCycle: 'KeyL',
  gameMenu: 'Escape',
  loadGame: 'F3',
  saveGame: 'F4',
  // Ours, on the two F-row keys the others leave free.
  quickSave: 'F9',
  quickLoad: 'F10',
  mission: 'F1',
  construction: 'KeyB',
  residents: 'F2',
  assistant: 'KeyE',
  statistics: 'F6',
  diplomacy: 'F5',
  diplomacyMap: 'KeyO',
  knowledge: 'F7',
  network: 'KeyN',
  hudToggle: HUD_TOGGLE_KEY,
  revealToggle: REVEAL_TOGGLE_KEY,
  jumpToStore: 'KeyH',
  actionRing: 'Space',
  professionPicker: 'KeyC',
  equipmentPicker: 'KeyI',
  assignWorkplace: 'KeyQ',
  assignHome: 'KeyW',
  attackMove: 'KeyA',
  patrol: 'KeyJ',
  dockShips: 'KeyZ',
  workFlagOrder: 'Primary+Mouse2',
  // A multiplayer ping: arms it for the next left click.
  mapPingMode: 'KeyT',
  roadTool: 'KeyS',
  palisadeTool: 'KeyD',
  // Beside the road and wall keys, with F left to the original's heroes key; a rare order, so it
  // toggles rather than taking a held modifier.
  upgradeGround: 'KeyG',
  gateTool: 'Shift+KeyD',
  stoneWallTool: 'KeyK',
  // Every letter is taken, so it sits over the road key among the tools drawn on the ground.
  forbiddenZoneBrush: 'Shift+KeyS',
  // Answers only while a wall piece is held, where it outranks the shown building's Upgrade on R.
  turnWallPiece: 'KeyR',
  upgradeBuilding: 'KeyR',
  prioritizeSite: 'KeyU',
  defenceOn: 'KeyV',
  defenceOff: 'Shift+KeyV',
  buildingAlarm: 'Alt+KeyV',
  nextAlike: 'Shift+Tab',
  nextCivilian: 'Period',
  addNextCivilian: 'Shift+Period',
  selectCivilians: 'Alt+Period',
  addCivilians: 'Shift+Alt+Period',
  nextScout: 'Comma',
  addNextScout: 'Shift+Comma',
  selectScouts: 'Alt+Comma',
  addScouts: 'Shift+Alt+Comma',
  nextSingleWoman: 'Slash',
  addNextSingleWoman: 'Shift+Slash',
  selectSingleWomen: 'Alt+Slash',
  addSingleWomen: 'Shift+Alt+Slash',
  nextBuilder: 'Quote',
  addNextBuilder: 'Shift+Quote',
  selectBuilders: 'Alt+Quote',
  addBuilders: 'Shift+Alt+Quote',
  selectSoldiers: 'KeyM',
  addSoldiers: 'Shift+KeyM',
  selectHeroes: 'KeyF',
  addHeroes: 'Shift+KeyF',
  keepHeroes: null,
  keepSoldiers: 'KeyY',
  ...mapButtonDefaults,
  ...controlGroupDefaults,
  // A spectator's digits pick the seats, 0 the revealed map beside them, the key left of 1 the
  // players' sight.
  ...spectatorSeatDefaults,
  watchPlayersSight: 'Backquote',
  watchRevealedMap: 'Digit0',
};

const NO_BINDINGS = Object.fromEntries(KEYBINDING_ACTIONS.map((action) => [action, null])) as SlotBindings;

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  main: DEFAULT_MAIN_BINDINGS,
  alternative: {
    ...NO_BINDINGS,
    // X puts the free civilians under the left hand, beside Q, W and C.
    nextCivilian: 'KeyX',
    addNextCivilian: 'Shift+KeyX',
    selectCivilians: 'Alt+KeyX',
    addCivilians: 'Shift+Alt+KeyX',
  },
};

/** The chords `action` answers to, the main one first. */
export function chordsOf(bindings: KeyBindings, action: KeybindingAction): readonly string[] {
  return KEYBINDING_SLOTS.flatMap((slot) => bindings[slot][action] ?? []);
}

const SPECTATOR_ACTION_SET: ReadonlySet<string> = new Set(SPECTATOR_ACTIONS);
const CONTROL_GROUP_BINDING_SET: ReadonlySet<string> = new Set(CONTROL_GROUP_BINDING_ACTIONS);

export function isSpectatorAction(action: KeybindingAction): action is SpectatorAction {
  return SPECTATOR_ACTION_SET.has(action);
}

/**
 * Whether two actions may not hold the same chord. A spectator's keys answer only while it watches,
 * where its control groups give way to them, so the two may share one. The turn key answers only while
 * a wall piece is held, where no building is shown to upgrade, so those two may share one as well; every
 * other pair conflicts.
 */
export function bindingsConflict(a: KeybindingAction, b: KeybindingAction): boolean {
  const spectatorBesideGroup =
    (isSpectatorAction(a) && CONTROL_GROUP_BINDING_SET.has(b)) ||
    (isSpectatorAction(b) && CONTROL_GROUP_BINDING_SET.has(a));
  const turnBesideUpgrade =
    (a === 'turnWallPiece' && b === 'upgradeBuilding') || (b === 'turnWallPiece' && a === 'upgradeBuilding');
  return !spectatorBesideGroup && !turnBesideUpgrade;
}

export function controlGroupBinding(action: ControlGroupBindingAction): {
  readonly group: ControlGroupAction;
  readonly mode: ControlGroupMode;
} {
  const group = CONTROL_GROUP_ACTIONS.find((candidate) => action.startsWith(candidate));
  if (group === undefined) throw new Error(`Unknown control-group binding: ${action}`);
  return {
    group,
    mode: action.endsWith('Replace') ? 'replace' : action.endsWith('Add') ? 'add' : 'recall',
  };
}

/** The game's F-row. F11 and F12 stay the browser's (fullscreen, developer tools); the running game
 *  takes the rest from it, F5's reload included (the app's `hud/tool-panel/input.ts`). */
const FUNCTION_KEY_CODE = /^F([1-9]|10)$/;

export function isFunctionKeyCode(code: string): boolean {
  return FUNCTION_KEY_CODE.test(code);
}

/** Codes a binding may take. Escape stays the fixed cancel key and may hold only the game menu, which
 *  opens once there is nothing left to cancel (`bindingAllowedFor`); Enter stays out. */
const BINDABLE_KEY_CODE =
  /^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|Arrow(Left|Right|Up|Down)|Space|Escape|Tab|Comma|Period|Slash|Semicolon|Quote|BracketLeft|BracketRight|Minus|Equal|Backquote|Home|End|PageUp|PageDown|Insert|Delete)$/;
const ESCAPE_ACTION: KeybindingAction = 'gameMenu';
const BINDABLE_POINTER_CODE = /^Mouse[012]$/;
const MODIFIER_ORDER = ['Primary', 'Ctrl', 'Shift', 'Alt', 'Meta'] as const;

export function isBindableCode(code: string): boolean {
  return BINDABLE_KEY_CODE.test(code) || isFunctionKeyCode(code);
}

export function isBindableBinding(binding: string): boolean {
  const parts = binding.split('+');
  const code = parts.pop();
  if (code === undefined || (!isBindableCode(code) && !BINDABLE_POINTER_CODE.test(code))) return false;
  if (code === 'Escape' && parts.length > 0) return false;
  const modifiers = new Set(parts);
  if (
    modifiers.size !== parts.length ||
    parts.some((part) => !MODIFIER_ORDER.some((item) => item === part)) ||
    (modifiers.has('Primary') && (modifiers.has('Ctrl') || modifiers.has('Meta')))
  ) {
    return false;
  }
  const normalized = MODIFIER_ORDER.filter((modifier) => modifiers.has(modifier));
  return normalized.every((modifier, index) => parts[index] === modifier);
}

export type ModifierState = Pick<KeyboardEvent | MouseEvent, 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'>;
/** A mouse press as a binding reads it: its button and the modifiers held. */
export type MousePress = ModifierState & Pick<MouseEvent, 'button'>;

/** The fields a key binding reads off a press. */
export type KeyPress = ModifierState & Pick<KeyboardEvent, 'code'>;

function eventBinding(code: string, event: ModifierState): string {
  const modifiers = [
    ...(event.ctrlKey ? ['Ctrl'] : []),
    ...(event.shiftKey ? ['Shift'] : []),
    ...(event.altKey ? ['Alt'] : []),
    ...(event.metaKey ? ['Meta'] : []),
  ];
  return [...modifiers, code].join('+');
}

export function bindingFromKeyboardEvent(event: KeyPress): string | null {
  return isBindableCode(event.code) ? eventBinding(event.code, event) : null;
}

export function bindingFromMouseEvent(event: MousePress): string | null {
  const code = `Mouse${event.button}`;
  return BINDABLE_POINTER_CODE.test(code) ? eventBinding(code, event) : null;
}

/** Whether the press is one of `chords`. */
export function matchesKeyboardBinding(event: KeyPress, chords: readonly string[]): boolean {
  const actual = bindingFromKeyboardEvent(event);
  return actual !== null && chords.some((chord) => matchesEventBinding(actual, chord));
}

/**
 * {@link matchesKeyboardBinding}, also taking the press with Shift held over a chord without Shift: the
 * key of an order the player gives while queueing orders with Shift.
 */
export function matchesKeyboardBindingUnderShift(event: KeyPress, chords: readonly string[]): boolean {
  if (matchesKeyboardBinding(event, chords)) return true;
  if (!event.shiftKey) return false;
  const { code, ctrlKey, altKey, metaKey } = event;
  return matchesKeyboardBinding({ code, ctrlKey, shiftKey: false, altKey, metaKey }, chords);
}

export function matchesMouseBinding(event: MousePress, chords: readonly string[]): boolean {
  const actual = bindingFromMouseEvent(event);
  return actual !== null && chords.some((chord) => matchesEventBinding(actual, chord));
}

function matchesEventBinding(actual: string, expected: string): boolean {
  if (!expected.startsWith('Primary+')) return actual === expected;
  const rest = expected.slice('Primary+'.length);
  return actual === `Ctrl+${rest}` || actual === `Meta+${rest}`;
}

export function bindingAllowedFor(action: KeybindingAction, binding: string): boolean {
  const parts = binding.split('+');
  const code = parts.at(-1) ?? '';
  const mouse = code.startsWith('Mouse');
  if (code === 'Escape') return action === ESCAPE_ACTION && parts.length === 1;
  if (action === 'workFlagOrder') {
    // Shift + left and right click stay the selection toggle and the queued order.
    return (
      mouse &&
      code !== 'Mouse1' &&
      parts.length > 1 &&
      binding !== 'Shift+Mouse0' &&
      binding !== 'Shift+Mouse2'
    );
  }
  return !mouse && !parts.includes('Primary');
}

/** The bindings of `slot` a player moved off their defaults, which is all that settings keep. */
export function changedKeyBindings(bindings: KeyBindings, slot: KeybindingSlot): Partial<SlotBindings> {
  return Object.fromEntries(
    KEYBINDING_ACTIONS.filter((action) => bindings[slot][action] !== DEFAULT_KEY_BINDINGS[slot][action]).map(
      (action) => [action, bindings[slot][action]],
    ),
  );
}

/**
 * Parse the stored bindings of each slot, filling missing or malformed actions from the current defaults.
 * A stored chord claims its key before any default does, so a new default never takes a key the player
 * picked; within each pass the main slot and then the earlier action wins a chord two conflicting actions
 * claim and the later one is left unbound.
 */
export function parseKeyBindings(stored: Readonly<Record<KeybindingSlot, unknown>>): KeyBindings {
  const holders = new Map<string, KeybindingAction[]>();
  const claim = (action: KeybindingAction, binding: string | null): string | null => {
    if (binding === null) return null;
    const held = holders.get(binding) ?? [];
    if (held.some((other) => bindingsConflict(action, other))) return null;
    held.push(action);
    holders.set(binding, held);
    return binding;
  };
  const perSlot = <T>(read: (slot: KeybindingSlot) => T): Record<KeybindingSlot, T> => ({
    main: read('main'),
    alternative: read('alternative'),
  });
  const own = perSlot((slot) => {
    const value = stored[slot];
    const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
    const kept = new Map<KeybindingAction, string | null>();
    for (const action of KEYBINDING_ACTIONS) {
      const binding = record[action];
      if (binding === null) kept.set(action, null);
      else if (
        typeof binding === 'string' &&
        isBindableBinding(binding) &&
        bindingAllowedFor(action, binding)
      ) {
        kept.set(action, claim(action, binding));
      }
    }
    return kept;
  });
  return perSlot((slot) => {
    const result = {} as Record<KeybindingAction, string | null>;
    for (const action of KEYBINDING_ACTIONS) {
      const binding = own[slot].get(action);
      result[action] = binding !== undefined ? binding : claim(action, DEFAULT_KEY_BINDINGS[slot][action]);
    }
    return result;
  });
}

/** Put `binding` into a slot of `action`, or empty it with null; every other slot holding the same chord
 *  for the action itself or one conflicting with it becomes unbound. */
export function assignBinding(
  bindings: KeyBindings,
  action: KeybindingAction,
  slot: KeybindingSlot,
  binding: string | null,
): KeyBindings {
  const next: Record<KeybindingSlot, Record<KeybindingAction, string | null>> = {
    main: { ...bindings.main },
    alternative: { ...bindings.alternative },
  };
  if (binding !== null) {
    for (const held of KEYBINDING_SLOTS) {
      for (const other of KEYBINDING_ACTIONS) {
        if (next[held][other] === binding && bindingsConflict(action, other)) next[held][other] = null;
      }
    }
  }
  next[slot][action] = binding;
  return next;
}

const CODE_LABELS: Readonly<Record<string, string>> = {
  Escape: 'Esc',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
};

/** Player-facing label for a normalized binding chord. */
export function keyDisplayLabel(binding: string): string {
  const text = messages().mainMenu.settings;
  const parts = binding.split('+');
  const code = parts.pop() ?? binding;
  let codeLabel = CODE_LABELS[code] ?? code;
  if (code === 'Space') codeLabel = text.keySpace;
  else if (code === 'Mouse0') codeLabel = text.mouseLeft;
  else if (code === 'Mouse1') codeLabel = text.mouseMiddle;
  else if (code === 'Mouse2') codeLabel = text.mouseRight;
  else codeLabel = /^Key([A-Z])$/.exec(code)?.[1] ?? codeLabel;
  const digit = /^Digit([0-9])$/.exec(code)?.[1];
  if (digit !== undefined) codeLabel = digit;
  const numpad = /^Numpad([0-9])$/.exec(code)?.[1];
  if (numpad !== undefined) codeLabel = `Num ${numpad}`;
  return [...parts.map((part) => (part === 'Primary' ? 'Ctrl/Cmd' : part)), codeLabel].join(' + ');
}

/** The label of the chord that stands for `action` where the interface names one; null while unbound. */
export function bindingLabel(bindings: KeyBindings, action: KeybindingAction): string | null {
  const chord = chordsOf(bindings, action)[0];
  return chord === undefined ? null : keyDisplayLabel(chord);
}

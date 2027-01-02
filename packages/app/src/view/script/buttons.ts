import type { UiCue } from '@open-northland/audio';
import type { PlayerCommand, ShownButton, SimEvent } from '@open-northland/sim';
import { isActionHotkey } from '@open-northland/ui/hotkeys';
import { bindingLabel, type KeyBindings, MAP_BUTTON_ACTIONS } from '@open-northland/ui/keybindings';
import type { SessionHost } from '@open-northland/world/session/host';
import { createMapButtonsPanel } from '../../hud/dom/map-buttons/panel.js';
import {
  type MapButtonRow,
  mapButtonRows,
  rowsStaleTick,
  takesPress,
  withOwnRows,
} from '../../hud/dom/map-buttons/rows.js';

export interface ScriptButtonsDeps {
  readonly plane: HTMLElement;
  readonly host: Pick<SessionHost, 'shownButtons'>;
  /** The seat whose buttons show; null for a viewer who plays none. */
  readonly seat: () => number | null;
  /** False while the viewer may give no orders, as in a replay. */
  readonly canCommand: () => boolean;
  /** True while a window that owns the keyboard is open, as the game menu: the keys press nothing. */
  readonly modalOpen: () => boolean;
  /** The map's own strings by id, in the player's map text language. */
  readonly mapText: (stringId: number) => string | undefined;
  /** A good's name by its type id, which a button's cost reads. */
  readonly goodLabel: (goodType: number) => string | undefined;
  readonly submit: (command: PlayerCommand) => void;
  readonly bindings: KeyBindings;
  readonly cue: (cue: UiCue) => void;
  /** The buttons the seat's own houses give it, read every frame: the same list while none changed. */
  readonly own: () => readonly OwnButton[];
}

/** A button a house of the seat's own gives it: its row, and what a press of it does. */
export interface OwnButton {
  readonly row: Omit<MapButtonRow, 'slot'>;
  readonly press: () => void;
}

/** The buttons a map's rules show the viewer's seat and its own houses give it: their panel, their keys and
 *  the press command. */
export interface ScriptButtons {
  onEvents(events: readonly SimEvent[]): void;
  /** Once a frame, with the frame's tick. */
  frame(tick: number): void;
  /** The player bound the keys anew. */
  showKeys(): void;
  dispose(): void;
}

const NO_BUTTONS: readonly ShownButton[] = [];
const NO_ROWS: readonly MapButtonRow[] = [];
/** How often, in ticks, the list is read again while a shown button has a cost: the seat's stock
 *  moves without any word from the script. One game second. */
const STOCK_REREAD_TICKS = 12;

export function mountScriptButtons(deps: ScriptButtonsDeps): ScriptButtons {
  let disposed = false;
  let shown = NO_BUTTONS;
  let rows = NO_ROWS;
  /** The seat's own buttons, and the rows with theirs after the map's: {@link joined} of {@link joinedOf}
   *  and the own rows' words {@link joinedKey}. */
  let own: readonly OwnButton[] = [];
  let joined = NO_ROWS;
  let joinedOf = NO_ROWS;
  let joinedKey = '';
  let firstFrame = true;
  /** The seat the list was last asked for, and the asks made, so a late answer never overwrites a newer. */
  let askedSeat: number | null | undefined;
  let asks = 0;
  /** The buttons of the asked seat's last answer; null until its first, which opens no sheet. */
  let held: ReadonlySet<number> | null = null;
  /** The tick the rows were made on, and the first from which a wait of theirs reads another second. */
  let rowsTick = 0;
  let rowsStale = Number.NEGATIVE_INFINITY;
  /** The frame's tick, and the tick the list was last asked on. */
  let frameTick = 0;
  let readTick = 0;

  const press = (row: MapButtonRow): void => {
    const seat = deps.seat();
    if (seat === null || !deps.canCommand() || !takesPress(row)) {
      deps.cue('fail');
      return;
    }
    deps.cue('confirm');
    const ours = own.find((each) => each.row.button === row.button);
    if (ours !== undefined) ours.press();
    else deps.submit({ kind: 'pressButton', player: seat, button: row.button });
  };

  const panel = createMapButtonsPanel({
    plane: deps.plane,
    keyLabel: (slot) => {
      const action = MAP_BUTTON_ACTIONS[slot];
      return action === undefined ? null : bindingLabel(deps.bindings, action);
    },
    onPress: press,
    cue: deps.cue,
  });

  const reread = (): void => {
    const seat = deps.seat();
    if (seat !== askedSeat) held = null;
    askedSeat = seat;
    readTick = frameTick;
    const ask = ++asks;
    const take = (answer: readonly ShownButton[]): void => {
      if (disposed || ask !== asks) return;
      const before = held;
      if (before !== null && answer.some((button) => !before.has(button.button))) panel.reveal();
      held = new Set(answer.map((button) => button.button));
      shown = answer;
      rowsStale = Number.NEGATIVE_INFINITY;
    };
    if (seat === null) take(NO_BUTTONS);
    else void deps.host.shownButtons(seat).then(take);
  };

  /** Join the seat's own buttons to the map's rows; a house that has just given one opens the sheet, as a
   *  button new to the script does. */
  const joinOwn = (seatChanged: boolean): void => {
    const before = own;
    own = deps.own();
    if (own === before && joinedOf === rows) return;
    const given = own.some(({ row }) => !before.some((each) => each.row.button === row.button));
    if (given && !seatChanged && !firstFrame) panel.reveal();
    const key = JSON.stringify(own.map((each) => each.row));
    if (key === joinedKey && joinedOf === rows) return;
    joinedKey = key;
    joinedOf = rows;
    joined =
      own.length === 0
        ? rows
        : withOwnRows(
            rows,
            own.map((each) => each.row),
          );
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    const slot = MAP_BUTTON_ACTIONS.findIndex((action) => isActionHotkey(e, deps.bindings, action));
    if (slot < 0 || deps.modalOpen()) return;
    if (e.target instanceof Element && e.target.closest('[aria-modal="true"]') !== null) return;
    const row = joined.find((each) => each.slot === slot);
    if (row === undefined) return;
    e.preventDefault();
    panel.flash(row.button);
    press(row);
  };
  document.addEventListener('keydown', onKeyDown);
  reread();

  return {
    onEvents(events) {
      const seat = deps.seat();
      if (
        events.some(
          (event) => event.kind === 'missionButtons' && (event.seat === null || event.seat === seat),
        )
      )
        reread();
    },
    frame(tick) {
      const seatChanged = deps.seat() !== askedSeat;
      if (seatChanged) reread();
      else if (tick - readTick >= STOCK_REREAD_TICKS && shown.some((button) => button.cost.length > 0))
        reread();
      frameTick = tick;
      // A wait counts down on the frame's tick, between the answers; a tick going back makes them anew.
      if (tick >= rowsStale || tick < rowsTick) {
        rowsTick = tick;
        rowsStale = rowsStaleTick(shown, tick);
        rows = shown.length === 0 ? NO_ROWS : mapButtonRows(shown, tick, deps.mapText, deps.goodLabel);
      }
      joinOwn(seatChanged);
      firstFrame = false;
      panel.update(joined, deps.canCommand());
    },
    showKeys: () => panel.showKeys(),
    dispose() {
      disposed = true;
      document.removeEventListener('keydown', onKeyDown);
      panel.dispose();
    },
  };
}

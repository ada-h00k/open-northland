import { type ShownButton, TICKS_PER_SECOND } from '@open-northland/sim';
import { MAP_BUTTON_ACTIONS } from '@open-northland/ui/keybindings';
import { secondsLeft } from '@open-northland/world/game/map/countdown';
import type { ButtonPicture } from '../button-picture.js';

/** What the seat holds of something several of its own buttons spend, shown once over the first of them. */
export interface ButtonStore {
  readonly icon: ButtonPicture;
  readonly label: string;
  readonly held: number;
  readonly max: number;
  readonly hint: string;
}

/** One button of the panel as it shows to the viewer's seat: a map's, or what a house of the seat's own
 *  does. */
export interface MapButtonRow {
  /** The button's index in the script, which the press command names, or one of {@link OWN_BUTTONS}. */
  readonly button: number;
  readonly caption: string;
  readonly hint: string | null;
  readonly icon: ButtonPicture;
  /** Its place on the shortcut row, from 0, whose key presses it; null for a button of the list alone. */
  readonly slot: number | null;
  readonly locked: boolean;
  readonly lockReason: string | null;
  /** Game seconds until it takes a press again; 0 when ready. */
  readonly waitSeconds: number;
  /** What an answered press takes from the seat's stock, in words; empty for a free one. */
  readonly cost: readonly { readonly good: string; readonly amount: number; readonly onHand: number }[];
  /** Whether the seat's stock holds the whole cost. */
  readonly payable: boolean;
  /** What the seat's own house says of its button: a few signs over the picture, whether a press is taken,
   *  and the store its cost comes out of, null for none; null for a map's button. */
  readonly own: {
    readonly status: string;
    readonly ready: boolean;
    readonly store: ButtonStore | null;
  } | null;
  /** Its press armed a pick that still waits for its spot. */
  readonly armed: boolean;
}

/** The buttons of the seat's own houses, under indexes no script gives. */
export const OWN_BUTTONS = { sandstorm: -1, divineCare: -2, goldenAge: -3 } as const;

/** The shortcut row holds as many buttons as there are keys for it; a further pinned one lists only. */
export const SHORTCUT_SLOTS = MAP_BUTTON_ACTIONS.length;

/** Whether a press of `row` would be taken now. */
export const takesPress = (row: MapButtonRow): boolean =>
  !row.locked && row.waitSeconds === 0 && row.payable && row.own?.ready !== false;

/**
 * The panel's rows for the buttons a seat holds shown, in the script's order, at `tick`. The pinned
 * ones take the shortcut slots in that order. A text the map's table lacks reads as empty, as does a
 * good the content has no name for.
 */
export function mapButtonRows(
  shown: readonly ShownButton[],
  tick: number,
  mapText: (stringId: number) => string | undefined,
  goodLabel: (goodType: number) => string | undefined,
): MapButtonRow[] {
  let pinned = 0;
  return shown.map((button) => ({
    button: button.button,
    caption: mapText(button.stringId) ?? '',
    hint: button.hintStringId === null ? null : (mapText(button.hintStringId) ?? null),
    icon: button.icon,
    slot: button.pinned && pinned < SHORTCUT_SLOTS ? pinned++ : null,
    locked: button.locked,
    lockReason: button.lockStringId === null ? null : (mapText(button.lockStringId) ?? null),
    waitSeconds: secondsLeft(button.readyTick, tick),
    cost: button.cost.map((each) => ({
      good: goodLabel(each.good) ?? '',
      amount: each.amount,
      onHand: each.onHand,
    })),
    payable: button.payable,
    own: null,
    armed: false,
  }));
}

/** `rows` with the seat's `own` after them, on the shortcut slots they leave free. */
export function withOwnRows(
  rows: readonly MapButtonRow[],
  own: readonly Omit<MapButtonRow, 'slot'>[],
): readonly MapButtonRow[] {
  const taken = rows.filter((row) => row.slot !== null).length;
  return [
    ...rows,
    ...own.map((row, index) => ({ ...row, slot: taken + index < SHORTCUT_SLOTS ? taken + index : null })),
  ];
}

/** The first tick from which a wait of `shown` reads one game second less than at `tick`, so the rows
 *  made at `tick` stand until then; infinite while none waits. */
export function rowsStaleTick(shown: readonly ShownButton[], tick: number): number {
  let stale = Number.POSITIVE_INFINITY;
  for (const button of shown) {
    const seconds = secondsLeft(button.readyTick, tick);
    if (seconds > 0) stale = Math.min(stale, button.readyTick - (seconds - 1) * TICKS_PER_SECOND);
  }
  return stale;
}

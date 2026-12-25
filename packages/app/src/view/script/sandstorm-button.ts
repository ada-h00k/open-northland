import type { ContentSet } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import type { WorldSnapshot } from '@open-northland/sim';
import type { UnitPanelModelContext } from '../../hud/details-panel/model/index.js';
import { OWN_BUTTONS } from '../../hud/dom/map-buttons/rows.js';
import { stormWords } from '../../hud/storm-words.js';
import { memoBySnapshot, seatStormOf } from '../projections/index.js';
import type { UnitControls } from '../unit-controls/index.js';
import type { OwnButton } from './buttons.js';

export interface SandstormButtonDeps {
  readonly content: ContentSet;
  /** The goods as the panels name them, in the player's language. */
  readonly goods: Pick<UnitPanelModelContext, 'goods'>;
  readonly snapshot: () => WorldSnapshot;
  /** The seat whose house it is; null for a viewer who plays none. */
  readonly seat: () => number | null;
  /** The map's controls; null until they are mounted. */
  readonly controls: () => Pick<UnitControls, 'armSandstorm' | 'sandstormArmed' | 'cancelPick'> | null;
}

const NO_BUTTONS: readonly OwnButton[] = [];

/** The button that calls the sandstorm of the seat's house: greyed with its charge while it fills, it arms
 *  the aiming once full, and a press while aiming calls that off. None while the seat has no such house. */
export function sandstormButton(deps: SandstormButtonDeps): () => readonly OwnButton[] {
  const types = deps.content.buildings.filter((type) => type.sandstorm !== undefined);
  if (types.length === 0) return () => NO_BUTTONS;
  let seat: number | null = null;
  let seatVersion = 0;
  const stormOf = memoBySnapshot(
    (snapshot) => (seat === null ? null : seatStormOf(deps.goods, types, snapshot, seat)),
    () => seatVersion,
  );
  return () => {
    if (deps.seat() !== seat) {
      seat = deps.seat();
      seatVersion++;
    }
    const storm = stormOf(deps.snapshot());
    if (storm === null) return NO_BUTTONS;
    const copy = messages().hud.sandstorm;
    const { charge, building } = storm;
    const armed = deps.controls()?.sandstormArmed() === true;
    const state = charge.ready
      ? copy.ready
      : `${charge.label}. ${formatMessage(copy.charging, { pct: charge.pct })}`;
    return [
      {
        row: {
          button: OWN_BUTTONS.sandstorm,
          caption: copy.name,
          hint: `${armed ? copy.call : state}\n${stormWords(charge.power)}`,
          icon: 'whirlwind',
          locked: false,
          lockReason: null,
          waitSeconds: 0,
          cost: [],
          payable: true,
          own: { status: charge.ready ? '' : `${charge.pct}%`, ready: charge.ready, store: null },
          armed,
        },
        press: () => {
          if (armed) deps.controls()?.cancelPick();
          else deps.controls()?.armSandstorm(building);
        },
      },
    ];
  };
}

import type { ContentSet } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import type { WorldSnapshot } from '@open-northland/sim';
import { OWN_BUTTONS } from '../../hud/dom/map-buttons/rows.js';
import { stormWords } from '../../hud/storm-words.js';
import { memoBySnapshot, seatStormOf } from '../projections/index.js';
import type { UnitControls } from '../unit-controls/index.js';
import type { OwnButton } from './buttons.js';

export interface SandstormButtonDeps {
  readonly content: ContentSet;
  readonly snapshot: () => WorldSnapshot;
  /** The seat whose house it is; null for a viewer who plays none. */
  readonly seat: () => number | null;
  /** The map's controls; null until they are mounted. */
  readonly controls: () => Pick<UnitControls, 'armSandstorm' | 'sandstormArmed' | 'cancelPick'> | null;
}

type StormCopy = ReturnType<typeof messages>['hud']['sandstorm'];

const NO_BUTTONS: readonly OwnButton[] = [];

/** The button that calls the sandstorm of the seat's house: greyed with its charge while it fills, it arms
 *  the aiming once full, and a press while aiming calls that off. None while the seat has no such house. */
export function sandstormButton(deps: SandstormButtonDeps): () => readonly OwnButton[] {
  const types = deps.content.buildings.filter((type) => type.sandstorm !== undefined);
  if (types.length === 0) return () => NO_BUTTONS;
  const buttonsFor = (
    snapshot: WorldSnapshot,
    seat: number | null,
    armed: boolean,
    copy: StormCopy,
  ): readonly OwnButton[] => {
    const storm = seat === null ? null : seatStormOf(deps.content, types, snapshot, seat);
    if (storm === null) return NO_BUTTONS;
    const { charge, building } = storm;
    const state = charge.ready
      ? copy.ready
      : `${charge.label}. ${formatMessage(copy.charging, { pct: charge.pct })}`;
    return [
      {
        row: {
          button: OWN_BUTTONS.sandstorm,
          caption: copy.name,
          hint: `${armed ? copy.call : state}\n\n${stormWords(charge)}`,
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
  let seat: number | null = null;
  let armed = false;
  let copy = messages().hud.sandstorm;
  let version = 0;
  const buttonsOf = memoBySnapshot(
    (snapshot) => buttonsFor(snapshot, seat, armed, copy),
    () => version,
  );
  return () => {
    const seatNow = deps.seat();
    const armedNow = deps.controls()?.sandstormArmed() === true;
    const copyNow = messages().hud.sandstorm;
    if (seatNow !== seat || armedNow !== armed || copyNow !== copy) {
      seat = seatNow;
      armed = armedNow;
      copy = copyNow;
      version++;
    }
    return buttonsOf(deps.snapshot());
  };
}

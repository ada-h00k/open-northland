import { formatMessage, messages } from '@open-northland/i18n';
import { entitiesWith, type PlayerCommand, systems, type WorldSnapshot } from '@open-northland/sim';
import { ownerPlayerOf } from '@open-northland/world/game/snapshot/index';
import { countdownText } from '../../hud/countdown.js';
import {
  type RiteModel,
  type TempleRitesModel,
  templeRitesModel,
} from '../../hud/details-panel/model/index.js';
import { type ButtonStore, OWN_BUTTONS } from '../../hud/dom/map-buttons/rows.js';
import { riteWords } from '../../hud/rite-words.js';
import { memoBySnapshot } from '../projections/index.js';
import type { OwnButton } from './buttons.js';

export interface RiteButtonsDeps {
  /** The content the panels read, its goods named in the player's language. */
  readonly content: () => Parameters<typeof templeRitesModel>[0] | null;
  readonly snapshot: () => WorldSnapshot;
  /** The seat whose temples they are; null for a viewer who plays none. */
  readonly seat: () => number | null;
  readonly submit: (command: PlayerCommand) => void;
}

const NO_BUTTONS: readonly OwnButton[] = [];
const PERCENT = 100;

/** The rites of `player`, and whether he has priests of whom none gathers grace; null without a temple. */
function seatRitesOf(
  content: Parameters<typeof templeRitesModel>[0],
  snapshot: WorldSnapshot,
  player: number,
): { readonly model: TempleRitesModel; readonly nobodyGathers: boolean } | null {
  const models = entitiesWith(snapshot, 'TempleRites')
    .filter((ent) => ownerPlayerOf(ent) === player)
    .flatMap((ent) => templeRitesModel(content, snapshot, ent) ?? []);
  const [model] = models;
  if (model === undefined) return null;
  const nobodyGathers =
    models.some((each) => each.priests > 0) && models.every((each) => each.gatherers === 0);
  return { model, nobodyGathers };
}

/** What stands over a rite's picture: its clock while it works, else how far the grace covers it. */
function statusText(rite: RiteModel, grace: number): string {
  if (rite.secondsLeft !== null) return countdownText(rite.secondsLeft);
  return grace >= rite.cost ? '' : `${Math.floor((grace * PERCENT) / rite.cost)}%`;
}

/** The buttons that call the seat's rites down: greyed until its grace covers the cost, and with the clock
 *  while the rite works. None while the seat has no temple with rites. */
export function riteButtons(deps: RiteButtonsDeps): () => readonly OwnButton[] {
  let seat: number | null = null;
  let seatVersion = 0;
  const buttonsOf = memoBySnapshot(
    (snapshot): readonly OwnButton[] => {
      const content = deps.content();
      if (seat === null || content === null) return NO_BUTTONS;
      const player = seat;
      const held = seatRitesOf(content, snapshot, player);
      if (held === null) return NO_BUTTONS;
      const copy = messages().hud.buildingPanel.rites;
      const { model, nobodyGathers } = held;
      const { graceMax, gracePerUnit } = model.rules;
      const store: ButtonStore = {
        icon: 'grace',
        label: copy.grace,
        held: model.grace,
        max: graceMax,
        hint: formatMessage(copy.graceTooltip, { good: model.good, grace: gracePerUnit }),
      };
      return model.rites.map((rite) => {
        const payable = model.grace >= rite.cost;
        const hint = [
          rite.secondsLeft === null ? '' : copy.runningTooltip,
          `${copy.grace}: ${model.grace}/${graceMax}`,
          riteWords(rite.rite, model.rules, model.good),
          formatMessage(copy.cost, { step: systems.RITE_PEOPLE_STEP }),
          !payable && nobodyGathers ? copy.nobodyGathersHint : '',
        ];
        return {
          row: {
            button: OWN_BUTTONS[rite.rite],
            caption: copy.names[rite.rite],
            hint: hint.filter((line) => line !== '').join('\n'),
            icon: rite.rite,
            locked: false,
            lockReason: null,
            waitSeconds: 0,
            cost: [{ good: copy.graceUnits, amount: rite.cost, onHand: model.grace }],
            payable,
            own: {
              status: statusText(rite, model.grace),
              ready: payable && rite.secondsLeft === null,
              store,
            },
            armed: false,
          },
          press: () => deps.submit({ kind: 'callRite', player, rite: rite.rite }),
        };
      });
    },
    // The panels' content comes with the map's controls, a moment after the first frame may ask.
    () => (deps.content() === null ? -1 : seatVersion),
  );
  return () => {
    if (deps.seat() !== seat) {
      seat = deps.seat();
      seatVersion++;
    }
    return buttonsOf(deps.snapshot());
  };
}

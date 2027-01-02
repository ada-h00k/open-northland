import type { UiCue } from '@open-northland/audio';
import { teamSwatchHex } from '@open-northland/client-shell/accessibility/team-colour';
import type { PlayerCommand, SimEvent } from '@open-northland/sim';
import type { KeyBindings } from '@open-northland/ui/keybindings';
import type { SessionHost } from '@open-northland/world/session/index';
import { mountScriptButtons, type OwnButton } from '../script/buttons.js';
import type { ContestNaming } from '../script/contest.js';
import { mountScriptNotices } from '../script/notices.js';
import { mountScriptQuestions } from '../script/questions.js';
import { riteButtons } from '../script/rite-buttons.js';
import { sandstormButton } from '../script/sandstorm-button.js';
import type { UnitControls } from '../unit-controls/index.js';
import type { LocalSeat } from './seat/local-seat.js';

/** What a map's script puts on the viewer's screen: its notices, its buttons and its questions. The buttons of
 *  the seat's own houses join the map's buttons; storms, rites and surrenders join its notices. */
export interface ScriptHud {
  onEvents(events: readonly SimEvent[]): void;
  /** Once a frame, with the frame's tick. */
  frame(tick: number): void;
  /** The player bound the keys anew. */
  showKeys(): void;
  /** Who the players of the map's contest are to the viewer. */
  readonly contest: ContestNaming;
  /** Its parts' ends in mount order, handed over one by one so that none depends on another's. */
  readonly disposers: readonly (() => void)[];
}

export function mountScriptHud(deps: {
  readonly plane: HTMLElement;
  readonly host: Pick<SessionHost, 'content' | 'snapshot' | 'shownButtons' | 'openQuestions'>;
  readonly seat: LocalSeat;
  readonly lifetime: AbortSignal;
  readonly modalOpen: () => boolean;
  readonly mapText: (stringId: number) => string | undefined;
  readonly goodLabel: (goodType: number) => string | undefined;
  readonly pictureUrl: (asset: string) => string | null;
  readonly submit: (command: PlayerCommand) => void;
  readonly bindings: KeyBindings;
  /** Hold the game paused while a question's window is open. */
  readonly hold: (held: boolean) => void;
  readonly cue: (cue: UiCue) => void;
  /** The map's controls; null until they are mounted. */
  readonly controls: () => Pick<
    UnitControls,
    'armSandstorm' | 'sandstormArmed' | 'cancelPick' | 'panelModelContext'
  > | null;
  /** What a seat is called on screen, a person's nick first. */
  readonly seatName: (player: number) => string;
  readonly playerColourOf: ((player: number) => number) | undefined;
  /** Whether two seats are each other's friends. */
  readonly allied: (a: number, b: number) => boolean;
  readonly replayPlayback: boolean;
}): ScriptHud {
  const { plane, host, seat, lifetime, mapText, submit, cue, seatName } = deps;
  const { viewer } = seat;
  const canCommand = (): boolean => !seat.readOnly() && !lifetime.aborted;
  const asked = (): number | null => (viewer.wholeMap() ? null : viewer.seat());
  const stormButton = sandstormButton({
    content: host.content,
    snapshot: () => host.snapshot(),
    seat: asked,
    controls: deps.controls,
  });
  const templeButtons = riteButtons({
    content: () => deps.controls()?.panelModelContext ?? null,
    snapshot: () => host.snapshot(),
    seat: asked,
    submit,
  });
  let own: readonly OwnButton[] = [];
  let stormOwn = own;
  let templeOwn = own;
  /** The same list while neither house's buttons changed. */
  const ownButtons = (): readonly OwnButton[] => {
    const storm = stormButton();
    const temple = templeButtons();
    if (storm !== stormOwn || temple !== templeOwn) {
      stormOwn = storm;
      templeOwn = temple;
      own = [...storm, ...temple];
    }
    return own;
  };
  const contest: ContestNaming = {
    self: () => (seat.watching() || deps.replayPlayback ? null : viewer.seat()),
    seatName,
    seatColour: (player) => teamSwatchHex(deps.playerColourOf?.(player) ?? player),
    allied: deps.allied,
    mapText,
  };
  const notices = mountScriptNotices({
    plane,
    mapText,
    now: () => performance.now(),
    seat: asked,
    seatName,
    contest,
  });
  const buttons = mountScriptButtons({
    plane,
    host,
    seat: asked,
    canCommand,
    modalOpen: deps.modalOpen,
    mapText,
    goodLabel: deps.goodLabel,
    submit,
    bindings: deps.bindings,
    cue,
    own: ownButtons,
  });
  const questions = mountScriptQuestions({
    plane,
    host,
    seat: asked,
    canCommand,
    mapText,
    pictureUrl: deps.pictureUrl,
    submit,
    hold: deps.hold,
    cue,
  });
  return {
    onEvents(events) {
      notices.onEvents(events);
      buttons.onEvents(events);
      questions.onEvents(events);
    },
    frame(tick) {
      notices.frame();
      buttons.frame(tick);
      questions.frame();
    },
    showKeys: () => buttons.showKeys(),
    contest,
    disposers: [notices.dispose, buttons.dispose, questions.dispose],
  };
}

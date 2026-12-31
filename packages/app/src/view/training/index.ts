import type { UiCue } from '@open-northland/audio';
import { messages } from '@open-northland/i18n';
import { createCentreNotice } from '../../hud/dom/centre-notice.js';
import { type BannerContent, createRankedBanner } from '../../hud/dom/ranked/banner.js';
import { mountStartCard, type StartCardContent } from '../../hud/dom/ranked/start-card.js';
import { orderRefusal } from '../../hud/ranked/order-refusal.js';
import {
  type GameSpeedControl,
  type GameSpeedStateSpec,
  presetAtOrBelow,
  type RunningGameSpeed,
} from '../../hud/tool-panel/game-speed.js';
import type { SpeedChange } from '../../hud/tool-panel/speed-control.js';
import type { TrainingClock } from './clock.js';

/** How long a short notice stands in the middle of the screen. */
const NOTICE_MS = 3500;

/** A training match, as the running game plays it. */
export interface TrainingSource {
  readonly clock: TrainingClock;
  /** The speed the match runs at. */
  readonly speed: number;
  /** What the match opens with. */
  readonly opening: Pick<StartCardContent, 'map' | 'players' | 'goal'>;
}

/** The clock rules of a ranked match over a training one: what may be pressed, what waits and what says so. */
export interface TrainingMatch {
  readonly fixedSpeed: { readonly running: RunningGameSpeed; readonly title: string };
  refusesSpeed(change: SpeedChange): boolean;
  /** What the bar's pause and the pause key ask for. */
  setSpeed(spec: GameSpeedStateSpec): void;
  clockPaused(): boolean;
  /** What the bar shows. */
  shownSpeed(): GameSpeedControl;
  ordersWait(): boolean;
  /** {@link ordersWait}, having told the player so when it does. */
  refusesOrder(): boolean;
  /** Lets an order of the menu land, whatever stands. */
  runNow(): void;
  /** Once a frame; `held` while a window or a way out stops the clock. */
  frame(held: boolean): void;
  dispose(): void;
}

export function mountTraining(
  { clock, speed, opening }: TrainingSource,
  deps: { readonly plane: HTMLElement; readonly cue: (cue: UiCue) => void },
): TrainingMatch {
  const { pause, training } = messages().rankedGame;
  const card = mountStartCard();
  const banner = createRankedBanner(deps.plane);
  const notice = createCentreNotice(deps.plane, NOTICE_MS);
  const tellRefusal = orderRefusal(notice, () => performance.now());
  const paused: BannerContent = {
    key: 'paused',
    title: pause.plain,
    detail: training.paused,
    seconds: null,
    actions: [
      {
        label: pause.resume,
        primary: true,
        run: () => {
          deps.cue('confirm');
          clock.resume();
        },
      },
    ],
  };
  const draw = (): void => {
    const hold = clock.hold();
    const opens = hold?.kind === 'countdown' && hold.cause === 'start';
    card.show(opens ? { ...opening, kicker: training.title, seconds: hold.seconds, hold: null } : null);
    if (hold === null || opens) banner.show(null);
    else if (hold.kind === 'paused') banner.show(paused);
    else
      banner.show({
        key: 'countdown',
        title: pause.resumesIn,
        detail: null,
        seconds: hold.seconds,
        actions: [],
      });
  };
  const running = presetAtOrBelow(speed);
  return {
    fixedSpeed: { running, title: training.fixedSpeed },
    refusesSpeed(change) {
      const refused = change === 'speed' || (change === 'pause' && clock.opening());
      if (refused) deps.cue('fail');
      return refused;
    },
    setSpeed: ({ state }) => (state === 'paused' ? clock.pause() : clock.resume()),
    clockPaused: () => clock.paused(),
    shownSpeed: () => ({ running, paused: clock.paused() }),
    ordersWait: () => !clock.running(),
    refusesOrder() {
      if (clock.running()) return false;
      tellRefusal();
      return true;
    },
    runNow: () => clock.runNow(),
    frame(held) {
      clock.frame(held);
      draw();
    },
    dispose() {
      card.dispose();
      banner.dispose();
      notice.dispose();
    },
  };
}

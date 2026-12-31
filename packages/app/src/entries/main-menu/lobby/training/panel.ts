import { segControl } from '@open-northland/client-shell/settings/controls';
import { formatMessage, messages } from '@open-northland/i18n';
import type { ComputerDifficulty } from '@open-northland/lockstep';
import { RANKED_COUNTDOWN_MS } from '@open-northland/net-protocol';
import { components } from '@open-northland/sim';
import { node } from '../../dom.js';
import { wantedNations } from '../../network/ranked/kept-nations.js';
import { type NationMemory, nationCard, STORED_NATIONS } from '../../network/ranked/nations.js';
import type { TrainingChoice } from './choice.js';
import { type TrainingTerms, trainingSpeed } from './model.js';
import '../../network/network.css';
import '../../network/ranked/ranked.css';

const { COMPUTER_DIFFICULTIES } = components;
const MS_PER_SECOND = 1000;

export interface TrainingPanel {
  /** Who plays whom, in the place of an ordinary game's seats. */
  readonly seats: HTMLElement;
  /** What the match is played by, in the place of an ordinary game's settings. */
  readonly rules: HTMLElement;
  update(terms: TrainingTerms, choice: TrainingChoice): void;
}

/** A training match as the room of a ranked game shows one. `change` hears each pick; the player's nations are
 *  those of their ranked games, and `opponent` holds the computer's. */
export function trainingPanel(
  change: (pick: Partial<TrainingChoice>) => void,
  opponent: NationMemory,
): TrainingPanel {
  const { training } = messages().rankedGame;
  const { room, rules: words } = messages().networkRanked;
  const { lobby, mapSelect } = messages().mainMenu;

  const own = nationCard(() => change({}));
  const other = nationCard(() => change({}), {
    memory: opponent,
    title: training.opponentNation,
    group: 'computer-nation',
  });
  const difficulty = segControl<ComputerDifficulty>(
    COMPUTER_DIFFICULTIES.map((id) => ({ id, label: lobby.difficulty[id] })),
    'hard',
    (level) => change({ difficulty: level }),
    lobby.difficultyHeader,
  );
  const side = (name: string, nations: HTMLElement, ...controls: readonly HTMLElement[]): HTMLElement => {
    const head = node('header', 'main-menu__training-name');
    head.append(node('h3', '', name), ...controls);
    const root = node('div', 'main-menu__training-side');
    root.append(head, nations);
    return root;
  };
  const versus = node('span', 'network-duel__versus', 'VS');
  versus.setAttribute('aria-hidden', 'true');
  const duel = node('section', 'menu-panel network-duel');
  duel.append(
    side(messages().networkRoom.you, own.root),
    versus,
    side(lobby.vacantComputer, other.root, difficulty.root),
  );
  const seats = node('div', 'network-menu');
  const title = node('div', 'main-menu__lobby-bar');
  title.append(node('h2', 'main-menu__lobby-heading', mapSelect.traitCaptions.players));
  seats.append(title, duel);

  const facts = node('ul', 'network-facts');
  const fact = (name: string, value: string | HTMLElement): HTMLElement => {
    const row = node('li');
    const held = node('span');
    held.append(value);
    row.append(node('span', '', name), held);
    facts.append(row);
    return held;
  };
  let speeds = segControl<string>([], '', () => undefined);
  let listed = '';
  const speed = fact(room.speed, speeds.root);
  fact(training.places, training.placesDrawn);
  const peace = fact(words.peace, '');
  fact(
    training.countdown,
    formatMessage(training.countdownWhen, { seconds: RANKED_COUNTDOWN_MS / MS_PER_SECOND }),
  );
  fact(words.pauses, training.pausesFree);
  fact(lobby.papers.label, lobby.papers.off);
  const rules = node('div', 'network-menu main-menu__lobby-card');
  rules.append(node('div', 'main-menu__lobby-card-title', words.title), facts);

  /** The slowest first, as in a ranked room. */
  function laySpeeds(offered: readonly number[]): void {
    const key = offered.join();
    if (key === listed) return;
    listed = key;
    speeds = segControl(
      [...offered].sort((a, b) => a - b).map((each) => ({ id: String(each), label: `×${each}` })),
      '',
      (id) => change({ speed: Number(id) }),
      room.speed,
    );
    speed.replaceChildren(speeds.root);
  }
  return {
    seats,
    rules,
    update(terms, choice) {
      laySpeeds(terms.speeds);
      speeds.setActive(String(trainingSpeed(choice, terms)));
      const view = { pool: terms.nations, settled: false, drawn: null, connected: true };
      own.update({ ...view, chosen: wantedNations(STORED_NATIONS.read(), terms.nations) });
      other.update({ ...view, chosen: wantedNations(choice.opponent, terms.nations) });
      difficulty.setActive(choice.difficulty);
      peace.textContent = formatMessage(words.minutes, { minutes: terms.peace });
    },
  };
}

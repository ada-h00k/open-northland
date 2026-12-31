import { segControl } from '@open-northland/client-shell/settings/controls';
import { formatMessage, messages } from '@open-northland/i18n';
import type { ComputerDifficulty } from '@open-northland/lockstep';
import { RANKED_COUNTDOWN_MS } from '@open-northland/net-protocol';
import { components } from '@open-northland/sim';
import { levelBonusText } from '@open-northland/world/game/match/level-bonus';
import { node } from '../../dom.js';
import { colorCard } from '../../network/ranked/colors.js';
import { type SideMemory, STORED_SIDE, wantedNations } from '../../network/ranked/kept-side.js';
import { nationCard } from '../../network/ranked/nations.js';
import type { TrainingChoice } from './choice.js';
import { opponentColor, type TrainingTerms, trainingSpeed } from './model.js';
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

/** A training match as the room of a ranked game shows one. `change` hears each pick; the player's nations and
 *  colour are those of their ranked games, and `opponent` holds the computer's. */
export function trainingPanel(
  change: (pick: Partial<TrainingChoice>) => void,
  opponent: SideMemory,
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
  const ownColor = colorCard(() => change({}));
  const otherColor = colorCard(() => change({}), {
    memory: opponent,
    title: training.opponentColor,
    group: 'computer-color',
  });
  const difficulty = segControl<ComputerDifficulty>(
    COMPUTER_DIFFICULTIES.map((id) => {
      const tip = levelBonusText(id);
      return { id, label: lobby.difficulty[id], ...(tip === undefined ? {} : { tip }) };
    }),
    'hard',
    (level) => change({ difficulty: level }),
    lobby.difficultyHeader,
  );
  const side = (
    name: string,
    choices: readonly HTMLElement[],
    ...controls: readonly HTMLElement[]
  ): HTMLElement => {
    const head = node('header', 'main-menu__training-name');
    head.append(node('h3', '', name), ...controls);
    const root = node('div', 'main-menu__training-side');
    root.append(head, ...choices);
    return root;
  };
  const versus = node('span', 'network-duel__versus', 'VS');
  versus.setAttribute('aria-hidden', 'true');
  const duel = node('section', 'menu-panel network-duel');
  duel.append(
    side(messages().networkRoom.you, [own.root, ownColor.root]),
    versus,
    side(lobby.vacantComputer, [other.root, otherColor.root], difficulty.root),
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
      const kept = STORED_SIDE.read();
      own.update({ ...view, chosen: wantedNations(kept, terms.nations) });
      other.update({ ...view, chosen: wantedNations(choice.opponent, terms.nations) });
      const colors = { own: kept.rankedColor, other: opponentColor(choice, kept) };
      const worn = { settled: false, worn: null, connected: true };
      ownColor.update({ ...worn, chosen: colors.own, taken: colors.other });
      otherColor.update({ ...worn, chosen: colors.other, taken: colors.own });
      difficulty.setActive(choice.difficulty);
      peace.textContent = formatMessage(words.minutes, { minutes: terms.peace });
    },
  };
}

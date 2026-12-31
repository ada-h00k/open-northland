import { segControl } from '@open-northland/client-shell/settings/controls';
import { formatMessage, messages, tribeName } from '@open-northland/i18n';
import type { ComputerDifficulty } from '@open-northland/lockstep';
import { RANKED_COUNTDOWN_MS } from '@open-northland/net-protocol';
import { components } from '@open-northland/sim';
import { dropdownControl } from '@open-northland/ui/parts/dropdown';
import { node } from '../../dom.js';
import type { NationChoice, TrainingChoice, TrainingTerms } from './model.js';

const { COMPUTER_DIFFICULTIES } = components;
const MS_PER_SECOND = 1000;
/** The dropdown id of a nation drawn at the start. */
const DRAWN = '';

const nationId = (nation: NationChoice): string => (nation === null ? DRAWN : String(nation));

export interface TrainingPanel {
  readonly root: HTMLElement;
  update(terms: TrainingTerms, choice: TrainingChoice): void;
}

/** The two seats of a training match and what it is played by. `change` hears each pick. */
export function trainingPanel(change: (pick: Partial<TrainingChoice>) => void): TrainingPanel {
  const { training } = messages().rankedGame;
  const { room, rules } = messages().networkRanked;
  const { lobby } = messages().mainMenu;
  const root = node('section', 'main-menu__training');

  const nations = (label: string, pick: (nation: NationChoice) => void) =>
    dropdownControl<string>({
      label,
      className: 'main-menu__dropdown',
      entries: [],
      active: DRAWN,
      onPick: (id) => pick(id === DRAWN ? null : Number(id)),
    });
  const own = nations(`${messages().networkRoom.you}: ${lobby.tribe}`, (nation) => change({ nation }));
  const opponents = nations(`${training.opponent}: ${lobby.tribe}`, (opponentNation) =>
    change({ opponentNation }),
  );
  const difficulty = dropdownControl<ComputerDifficulty>({
    label: `${training.opponent}: ${lobby.difficultyHeader}`,
    className: 'main-menu__dropdown',
    entries: COMPUTER_DIFFICULTIES.map((id) => ({
      id,
      label: `${lobby.vacantComputer} · ${lobby.difficulty[id]}`,
    })),
    active: 'hard',
    onPick: (level) => change({ difficulty: level }),
  });
  const seat = (name: string, className: string, ...controls: readonly HTMLElement[]): HTMLElement => {
    const row = node('div', `main-menu__lobby-row main-menu__training-seat ${className}`.trim());
    row.append(node('span', 'main-menu__lobby-name', name), ...controls);
    return row;
  };
  const seats = node('div', 'main-menu__lobby-list');
  seats.append(
    seat(messages().networkRoom.you, 'is-yours', own.root),
    seat(training.opponent, '', opponents.root, difficulty.root),
  );

  const facts = node('ul', 'main-menu__training-facts');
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
  fact(training.places, training.placesDrawn);
  const speed = fact(room.speed, speeds.root);
  const peace = fact(rules.peace, '');
  fact(
    training.countdown,
    formatMessage(training.countdownWhen, { seconds: RANKED_COUNTDOWN_MS / MS_PER_SECOND }),
  );
  fact(rules.pauses, training.pausesFree);
  fact(lobby.papers.label, lobby.papers.off);

  root.append(
    node('p', 'main-menu__training-about', training.about),
    seats,
    node('h2', 'main-menu__lobby-heading main-menu__training-rules', rules.title),
    facts,
  );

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
    root,
    update(terms, choice) {
      laySpeeds(terms.speeds);
      speeds.setActive(String(choice.speed));
      const entries = [
        { id: DRAWN, label: training.drawnNation },
        ...terms.nations.map((nation) => ({ id: String(nation), label: tribeName(nation) })),
      ];
      for (const [control, nation] of [
        [own, choice.nation],
        [opponents, choice.opponentNation],
      ] as const) {
        control.setEntries(entries);
        control.setActive(nationId(nation));
      }
      difficulty.setActive(choice.difficulty);
      peace.textContent = formatMessage(rules.minutes, { minutes: terms.peace });
    },
  };
}

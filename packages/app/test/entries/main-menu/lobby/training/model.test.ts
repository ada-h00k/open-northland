import { targetSearch } from '@open-northland/client-shell/target-search';
import type { MapsIndexPlayerSlot, RankedSettings } from '@open-northland/data';
import { MAP_TYPE } from '@open-northland/data';
import { DEFAULT_DAY_NIGHT_MODE, DEFAULT_WEATHER_MODE } from '@open-northland/lockstep';
import { rankedRules } from '@open-northland/net-protocol';
import { mapSession } from '@open-northland/world/game/match/session-url';
import { describe, expect, it } from 'vitest';
import {
  initialTrainingChoice,
  type TrainingChoice,
} from '../../../../../src/entries/main-menu/lobby/training/choice.js';
import {
  type Draw,
  opponentColor,
  type TrainingTerms,
  trainingSpeed,
  trainingStartEntry,
  trainingTerms,
} from '../../../../../src/entries/main-menu/lobby/training/model.js';

const [VIKING, FRANK, EGYPTIAN] = [1, 2, 7];
const [BLUE, GREEN, PINK] = [0, 4, 15];

const slot = (player: number, over: Partial<MapsIndexPlayerSlot> = {}): MapsIndexPlayerSlot => ({
  player,
  type: 'human',
  tribeId: VIKING,
  colorId: player,
  claimable: true,
  hidden: false,
  aiAllowed: true,
  noneAllowed: true,
  hasComputerControl: true,
  ...over,
});
/** Four places in two pairs, and a camp of the map's own. */
const VALLEY = {
  id: 'dolina',
  types: [MAP_TYPE.MULTI_PLAYER_FREE],
  options: [],
  players: [
    slot(0),
    slot(1),
    slot(2),
    slot(3),
    slot(4, { type: 'ai', claimable: false, noneAllowed: false }),
  ],
};
const SETTINGS: RankedSettings = {
  closesAt: null,
  vetoes: 0,
  peaceMinutes: 60,
  speeds: [3, 2],
  nations: [VIKING, FRANK, EGYPTIAN],
  pool: [
    {
      map: 'dolina',
      pairs: [
        [0, 2],
        [1, 3],
      ],
      peaceMinutes: 45,
    },
    { map: 'inna', pairs: [[0, 1]] },
  ],
};

function termsOn(players: readonly MapsIndexPlayerSlot[] = VALLEY.players): TrainingTerms {
  const terms = trainingTerms({ ...VALLEY, players }, SETTINGS);
  if (terms === null) throw new Error('no training on the map');
  return terms;
}

describe('the terms of training', () => {
  it('are those of the pool, and none are offered outside it or without its answer', () => {
    expect(termsOn()).toMatchObject({ speeds: [3, 2], peace: 45, nations: SETTINGS.nations });
    expect(termsOn().placements).toHaveLength(4);
    expect(trainingTerms({ ...VALLEY, id: 'spoza_puli' }, SETTINGS)).toBeNull();
    expect(trainingTerms(VALLEY, null)).toBeNull();
  });

  it('seat the computer only where the map lets it play', () => {
    const barred = VALLEY.players.map((each) => (each.player === 0 ? { ...each, aiAllowed: false } : each));
    expect(termsOn(barred).placements.map(({ own, opponent }) => [own, opponent])).toEqual([
      [0, 2],
      [1, 3],
      [3, 1],
    ]);
    const hidden = [...VALLEY.players, slot(5, { type: 'ai', hidden: true })];
    expect(trainingTerms({ ...VALLEY, players: hidden }, SETTINGS)).toBeNull();
    const nobody = VALLEY.players.map((each) => ({ ...each, aiAllowed: false }));
    expect(trainingTerms({ ...VALLEY, players: nobody }, SETTINGS)).toBeNull();
  });
});

describe('the speed of training', () => {
  it('is the first of the pool until chosen, and again once the pool lost the chosen one', () => {
    const choice = initialTrainingChoice();
    const played = [null, 2, 5].map((speed) => trainingSpeed({ ...choice, speed }, termsOn()));
    expect(played).toEqual([3, 2, 3]);
  });
});

describe('the start of training', () => {
  const choice: TrainingChoice = {
    on: true,
    speed: 2,
    opponent: {
      rankedNation: null,
      rankedNationDraw: true,
      rankedNations: [VIKING, EGYPTIAN],
      rankedColor: null,
    },
    difficulty: 'medium',
  };
  const own = { rankedNation: FRANK, rankedNationDraw: false, rankedNations: [], rankedColor: GREEN };
  /** Started from a menu that still carries the rules of the last game. */
  const started = (draw: Draw) => {
    const menu = new URLSearchParams('weathermode=off&daynight=off&needs=off&fog=recon');
    const entry = trainingStartEntry(VALLEY, termsOn(), choice, own, 7, draw);
    return mapSession(new URLSearchParams(targetSearch(entry, menu)), VALLEY.players);
  };

  it('plays the drawn pair alone, by the rules and in the player’s colour, which a camp gives up', () => {
    const last: Draw = (count) => count - 1;
    expect(started(last)).toEqual({
      world: { kind: 'map', mapId: 'dolina' },
      seed: 7,
      localSeat: 3,
      seats: [
        { player: 0, mode: 'absent', color: 0 },
        { player: 1, mode: 'computer', color: 9, tribe: EGYPTIAN, difficulty: 'medium' },
        { player: 2, mode: 'absent', color: 2 },
        { player: 3, mode: 'human', color: GREEN, tribe: FRANK },
        { player: 4, mode: 'map-ai', color: BLUE, difficulty: 'hard' },
      ],
      rules: { ...rankedRules(45), weather: DEFAULT_WEATHER_MODE, dayNight: DEFAULT_DAY_NIGHT_MODE },
      speed: 2,
      duel: true,
    });
  });

  it('gives the computer the colour chosen for it, but for one the player took since', () => {
    const wants = (rankedColor: number) => ({ ...choice, opponent: { ...choice.opponent, rankedColor } });
    expect([BLUE, PINK, GREEN].map((color) => opponentColor(wants(color), own))).toEqual([BLUE, PINK, null]);
    const entry = trainingStartEntry(VALLEY, termsOn(), wants(PINK), own, 7, (count) => count - 1);
    const { seats } = mapSession(
      new URLSearchParams(targetSearch(entry, new URLSearchParams())),
      VALLEY.players,
    );
    expect(seats[1]).toMatchObject({ mode: 'computer', color: PINK });
  });

  it('keeps the speed chosen from one the menu still carries', () => {
    const slow = { ...termsOn(), speeds: [1] };
    const entry = trainingStartEntry(VALLEY, slow, choice, own, 7);
    expect(new URLSearchParams(targetSearch(entry, new URLSearchParams('speed=3'))).get('speed')).toBe('1');
  });

  it('can put the player on every place of the pairs', () => {
    const places = [0, 1, 2, 3].map((at) => started((count) => at % count).localSeat);
    expect([...places].sort()).toEqual([0, 1, 2, 3]);
  });
});

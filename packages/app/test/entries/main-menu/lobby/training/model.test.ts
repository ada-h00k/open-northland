import { targetSearch } from '@open-northland/client-shell/target-search';
import type { MapsIndexPlayerSlot, RankedSettings } from '@open-northland/data';
import { MAP_TYPE } from '@open-northland/data';
import { DEFAULT_DAY_NIGHT_MODE, DEFAULT_WEATHER_MODE } from '@open-northland/lockstep';
import { rankedRules } from '@open-northland/net-protocol';
import { mapSession } from '@open-northland/world/game/match/session-url';
import { describe, expect, it } from 'vitest';
import {
  allowedChoice,
  type Draw,
  initialTrainingChoice,
  type TrainingChoice,
  type TrainingTerms,
  trainingStartEntry,
  trainingTerms,
} from '../../../../../src/entries/main-menu/lobby/training/model.js';

const [VIKING, FRANK, EGYPTIAN] = [1, 2, 7];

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
const NO_NATION = { rankedNation: null, rankedNationDraw: false };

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

describe('the choice of training', () => {
  it('starts with the nation of ranked games against a drawn one', () => {
    const start = (kept: Parameters<typeof initialTrainingChoice>[1]) =>
      initialTrainingChoice(termsOn(), kept);
    expect(start(NO_NATION)).toMatchObject({ on: false, speed: 3, nation: VIKING, opponentNation: null });
    expect(start({ rankedNation: FRANK, rankedNationDraw: false }).nation).toBe(FRANK);
    expect(start({ rankedNation: FRANK, rankedNationDraw: true }).nation).toBeNull();
  });

  it('lets go of a speed and a nation the pool no longer has', () => {
    const kept: TrainingChoice = {
      on: true,
      speed: 5,
      nation: FRANK,
      opponentNation: EGYPTIAN,
      difficulty: 'easy',
    };
    expect(allowedChoice(kept, { ...termsOn(), nations: [VIKING, FRANK] })).toEqual({
      ...kept,
      speed: 3,
      opponentNation: null,
    });
  });
});

describe('the start of training', () => {
  const choice: TrainingChoice = {
    on: true,
    speed: 2,
    nation: FRANK,
    opponentNation: null,
    difficulty: 'medium',
  };
  /** Started from a menu that still carries the rules of the last game. */
  const started = (draw: Draw) => {
    const menu = new URLSearchParams('weathermode=off&daynight=off&needs=off&fog=recon');
    const entry = trainingStartEntry(VALLEY, termsOn(), choice, 7, draw);
    return mapSession(new URLSearchParams(targetSearch(entry, menu)), VALLEY.players);
  };

  it('plays the drawn pair alone, by the rules and in the colours of a ranked match', () => {
    const last: Draw = (count) => count - 1;
    expect(started(last)).toEqual({
      world: { kind: 'map', mapId: 'dolina' },
      seed: 7,
      localSeat: 3,
      seats: [
        { player: 0, mode: 'absent', color: 0 },
        { player: 1, mode: 'computer', color: 0, tribe: EGYPTIAN, difficulty: 'medium' },
        { player: 2, mode: 'absent', color: 2 },
        { player: 3, mode: 'human', color: 4, tribe: FRANK },
        { player: 4, mode: 'map-ai', color: 4, difficulty: 'hard' },
      ],
      rules: { ...rankedRules(45), weather: DEFAULT_WEATHER_MODE, dayNight: DEFAULT_DAY_NIGHT_MODE },
      speed: 2,
      duel: true,
    });
  });

  it('can put the player on every place of the pairs', () => {
    const places = [0, 1, 2, 3].map((at) => started((count) => at % count).localSeat);
    expect([...places].sort()).toEqual([0, 1, 2, 3]);
  });
});

import type { MenuSettings } from '@open-northland/client-shell/settings/store';
import type { MapSelectItem } from '@open-northland/content/map-source/listing';
import type { RankedSettings } from '@open-northland/data';
import {
  type ComputerDifficulty,
  DEFAULT_DAY_NIGHT_MODE,
  DEFAULT_WEATHER_MODE,
  type PeaceMinutes,
} from '@open-northland/lockstep';
import { RANKED_COLORS, rankedRules } from '@open-northland/net-protocol';
import { formatSearch } from '@open-northland/platform/url-params';
import { initialMapOptions } from '@open-northland/world/game/match/map-options';
import { DEFAULT_SESSION_SPEED, sessionSearch } from '@open-northland/world/game/match/session-url';
import { rosterSession } from '../model.js';
import { initialRosterState, type MapPlayerSlot, type RosterState } from '../roster-state.js';

/** Ranked training: a match against the computer player, on a map of the ranked pool and by its rules. */

type Pair = readonly [number, number];

/** One way a match may put the player and the computer on the map. */
interface Placement {
  readonly pair: Pair;
  readonly own: number;
  readonly opponent: number;
}

/** What a training match on one map is played under, as the accounts server says it for ranked games. */
export interface TrainingTerms {
  readonly placements: readonly Placement[];
  /** The first is where a new choice starts. */
  readonly speeds: readonly number[];
  readonly nations: readonly number[];
  readonly peace: PeaceMinutes;
}

/** A nation by tribe number, or null for one drawn at the start. */
export type NationChoice = number | null;

export interface TrainingChoice {
  /** Whether Start begins a training match rather than an ordinary game. */
  readonly on: boolean;
  readonly speed: number;
  readonly nation: NationChoice;
  readonly opponentNation: NationChoice;
  readonly difficulty: ComputerDifficulty;
}

/** Draws a whole number from 0 up to `count`, itself left out. */
export type Draw = (count: number) => number;
const drawAny: Draw = (count) => Math.floor(Math.random() * count);

/** The terms of training on `map`; null for a map outside the pool, with no place for a computer player, or
 *  with a hidden one of its own, which would make three. */
export function trainingTerms(
  map: Pick<MapSelectItem, 'id' | 'players'>,
  settings: RankedSettings | null,
): TrainingTerms | null {
  const listed = settings?.pool.find((each) => each.map === map.id);
  if (settings === null || listed === undefined) return null;
  if (map.players.some((slot) => slot.hidden && slot.claimable && slot.type === 'ai' && slot.aiAllowed))
    return null;
  const slots = new Map(map.players.map((slot) => [slot.player, slot]));
  const placements = listed.pairs
    .flatMap((pair): Placement[] => {
      const [first, second] = pair;
      return [
        { pair, own: first, opponent: second },
        { pair, own: second, opponent: first },
      ];
    })
    .filter(({ own, opponent }) => isOpen(slots.get(own)) && takesComputer(slots.get(opponent)));
  if (placements.length === 0) return null;
  return {
    placements,
    speeds: settings.speeds,
    nations: settings.nations,
    peace: listed.peaceMinutes ?? settings.peaceMinutes,
  };
}

const isOpen = (slot: MapPlayerSlot | undefined): boolean => slot?.claimable === true && !slot.hidden;
const takesComputer = (slot: MapPlayerSlot | undefined): boolean => isOpen(slot) && slot?.aiAllowed === true;

/** What a lobby offers first: an ordinary game, and in training the nation of the player's ranked games
 *  against a drawn one. */
export function initialTrainingChoice(
  terms: TrainingTerms,
  { rankedNation, rankedNationDraw }: Pick<MenuSettings, 'rankedNation' | 'rankedNationDraw'>,
): TrainingChoice {
  return {
    on: false,
    speed: terms.speeds[0] ?? DEFAULT_SESSION_SPEED,
    nation: rankedNationDraw ? null : (rankedNation ?? terms.nations[0] ?? null),
    opponentNation: null,
    difficulty: 'hard',
  };
}

/** `choice` as far as `terms` still allow it: the pool's speeds and nations change with a season. */
export function allowedChoice(choice: TrainingChoice, terms: TrainingTerms): TrainingChoice {
  const nation = (wanted: NationChoice): NationChoice =>
    wanted !== null && terms.nations.includes(wanted) ? wanted : null;
  return {
    ...choice,
    speed: terms.speeds.includes(choice.speed) ? choice.speed : (terms.speeds[0] ?? choice.speed),
    nation: nation(choice.nation),
    opponentNation: nation(choice.opponentNation),
  };
}

/** The `?map=` entry of a training match: the places, and the nations nobody chose, are drawn here. */
export function trainingStartEntry(
  map: Pick<MapSelectItem, 'id' | 'players' | 'types' | 'options'>,
  terms: TrainingTerms,
  choice: TrainingChoice,
  seed: number,
  draw: Draw = drawAny,
): string {
  const { pair, own, opponent } = drawn(terms.placements, draw);
  const nationOf = (chosen: NationChoice): number => chosen ?? drawn(terms.nations, draw);
  const authored = initialRosterState(map.players, map.types);
  const roster: RosterState = {
    seat: own,
    colors: new Map([
      ...authored.colors,
      ...pair.map((seat, i) => [seat, RANKED_COLORS[i] ?? seat] as const),
    ]),
    tribes: new Map([
      ...authored.tribes,
      [own, nationOf(choice.nation)],
      [opponent, nationOf(choice.opponentNation)],
    ]),
    vacantModes: new Map([
      ...map.players.map(({ player }) => [player, 'absent'] as const),
      [opponent, 'computer'],
    ]),
    difficulties: new Map([[opponent, choice.difficulty]]),
  };
  const options = initialMapOptions(map.options, undefined);
  const session = rosterSession(map.id, roster, map.players, seed, {
    // Named, so that the last game's choice in the menu's address does not reach the match.
    rules: {
      ...rankedRules(terms.peace),
      weather: DEFAULT_WEATHER_MODE,
      dayNight: DEFAULT_DAY_NIGHT_MODE,
    },
    ...(options === undefined ? {} : { options }),
    speed: choice.speed,
  });
  return formatSearch(sessionSearch({ ...session, duel: true }, map.players));
}

function drawn<T>(from: readonly T[], draw: Draw): T {
  const entry = from[draw(from.length)];
  if (entry === undefined) throw new Error(`nothing drawn of ${from.length}`);
  return entry;
}

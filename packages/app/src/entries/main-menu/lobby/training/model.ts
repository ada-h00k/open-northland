import type { MapSelectItem } from '@open-northland/content/map-source/listing';
import type { RankedSettings } from '@open-northland/data';
import { DEFAULT_DAY_NIGHT_MODE, DEFAULT_WEATHER_MODE, type PeaceMinutes } from '@open-northland/lockstep';
import { RANKED_COLORS, rankedRules } from '@open-northland/net-protocol';
import { formatSearch } from '@open-northland/platform/url-params';
import { initialMapOptions } from '@open-northland/world/game/match/map-options';
import { DEFAULT_SESSION_SPEED, sessionSearch } from '@open-northland/world/game/match/session-url';
import { type KeptNations, wantedNations } from '../../network/ranked/kept-nations.js';
import { rosterSession } from '../model.js';
import { initialRosterState, type MapPlayerSlot, type RosterState } from '../roster-state.js';
import type { TrainingChoice } from './choice.js';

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

/** The speed of `choice` as far as the pool still offers it: its speeds change with a season. */
export function trainingSpeed({ speed }: TrainingChoice, { speeds }: TrainingTerms): number {
  return speeds.find((each) => each === speed) ?? speeds[0] ?? DEFAULT_SESSION_SPEED;
}

/** The `?map=` entry of a training match with the player's nations `kept`: the places are drawn here, and the
 *  nations where a side has several. */
export function trainingStartEntry(
  map: Pick<MapSelectItem, 'id' | 'players' | 'types' | 'options'>,
  terms: TrainingTerms,
  choice: TrainingChoice,
  kept: KeptNations,
  seed: number,
  draw: Draw = drawAny,
): string {
  const { pair, own, opponent } = drawn(terms.placements, draw);
  const nationOf = (side: KeptNations): number => drawn(wantedNations(side, terms.nations), draw);
  const authored = initialRosterState(map.players, map.types);
  const roster: RosterState = {
    seat: own,
    colors: new Map([
      ...authored.colors,
      ...pair.map((seat, i) => [seat, RANKED_COLORS[i] ?? seat] as const),
    ]),
    tribes: new Map([...authored.tribes, [own, nationOf(kept)], [opponent, nationOf(choice.opponent)]]),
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
    speed: trainingSpeed(choice, terms),
  });
  return formatSearch(sessionSearch({ ...session, duel: true }, map.players));
}

function drawn<T>(from: readonly T[], draw: Draw): T {
  const entry = from[draw(from.length)];
  if (entry === undefined) throw new Error(`nothing drawn of ${from.length}`);
  return entry;
}

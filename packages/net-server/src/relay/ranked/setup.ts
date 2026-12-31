import { isDeepStrictEqual } from 'node:util';
import {
  MAX_SEED,
  type OfficialMap,
  type RankedColorChoice,
  type RankedColors,
  type RankedSeat,
  type RoomSeatSetup,
  type RoomSettings,
  rankedColors,
  sameLobbySettings,
} from '@open-northland/net-protocol';
import type { OfficialHost } from '../official-host.js';

/** What one client read from the room's map. */
export interface RankedSetup {
  readonly settings: RoomSettings;
  readonly seats: readonly RoomSeatSetup[];
}

/** The options the room's settings are compared without: which of them a map has only a client can say. */
function withoutOptions({ options: _options, ...settings }: RoomSettings): RoomSettings {
  return settings;
}

/** Whether `setup` plays `map` by the room's own `settings` and has every seat a match on it needs. */
export function setupFits(setup: RankedSetup, settings: RoomSettings, map: OfficialMap): boolean {
  if (setup.settings.initialSave !== undefined) return false;
  if (!isDeepStrictEqual(setup.settings.world, settings.world)) return false;
  if (!sameLobbySettings(withoutOptions(setup.settings), withoutOptions(settings))) return false;
  const open = new Map<number, RoomSeatSetup>();
  for (const seat of setup.seats) if (seat.claimable) open.set(seat.player, seat);
  // Which pair is drawn is not told before the start, so each of them has to be playable.
  return map.pairs.every(
    (pair) =>
      pair.every((player) => open.get(player)?.authoredTribe !== undefined) &&
      [...open.values()].every((seat) => pair.includes(seat.player) || seat.offers.includes('absent')),
  );
}

export function sameSetup(a: RankedSetup, b: RankedSetup): boolean {
  return isDeepStrictEqual(a, b);
}

/** What a player leaves the draw to choose from. */
export interface RankedWish {
  readonly nations: readonly number[];
  readonly color: RankedColorChoice;
}

/** What the relay draws once both setups agree. `seats` holds the players' places in their order. */
export interface RankedDraw {
  readonly seed: number;
  readonly seats: readonly Omit<RankedSeat, 'nick'>[];
  readonly colors: RankedColors;
}

/** Which pair of `map` meets, which player takes which side, one nation of each player's wish, the seed, and
 *  the colours nobody chose. `authored` are the map's seats. */
export function drawMatch(
  map: OfficialMap,
  authored: readonly RoomSeatSetup[],
  wishes: readonly RankedWish[],
  random: OfficialHost['random'],
): RankedDraw {
  const pair = drawn(map.pairs, random);
  const side = random(pair.length);
  const seats = wishes.map(({ nations }, i) => ({
    seat: at(pair, (side + i) % pair.length),
    nation: drawn(nations, random),
  }));
  const seed = random(MAX_SEED + 1);
  const camps = authored.flatMap(({ claimable, color }) => (claimable ? [] : [color]));
  return {
    seed,
    seats,
    colors: rankedColors(
      wishes.map(({ color }) => color),
      camps,
      random,
    ),
  };
}

export function drawn<T>(from: readonly T[], random: OfficialHost['random']): T {
  return at(from, random(from.length));
}

/** The agreed seats as the match plays them: the drawn ones in their nation and colour, the other open
 *  ones out of the game, the map's own as it authors them but for a player's colour. */
export function matchSeats(
  seats: readonly RoomSeatSetup[],
  { seats: taken, colors }: Pick<RankedDraw, 'seats' | 'colors'>,
): readonly RoomSeatSetup[] {
  return seats.map((seat) => {
    if (!seat.claimable) return { ...seat, color: colors.camps.get(seat.color) ?? seat.color };
    const i = taken.findIndex((each) => each.seat === seat.player);
    if (i < 0) return { ...seat, mode: 'absent' };
    return { ...seat, tribe: at(taken, i).nation, color: at(colors.players, i) };
  });
}

function at<T>(list: readonly T[], index: number): T {
  const entry = list[index];
  if (entry === undefined) throw new Error(`nothing at ${index} of ${list.length}`);
  return entry;
}

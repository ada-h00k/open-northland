import { playerSwatchHex } from '@open-northland/content/catalog/roster';
import { localizedMapText } from '@open-northland/content/map/strings';
import { currentLocale, messages, tribeName } from '@open-northland/i18n';
import { duelSeatsOf, localPlayerOf, type SessionDriver, type SessionSeat } from '@open-northland/lockstep';
import { playerTribe } from '@open-northland/world/game/map/roster';
import type { StartCardPlayer } from '../../hud/dom/ranked/start-card.js';
import { createTrainingClock } from '../../view/training/clock.js';
import type { TrainingSource } from '../../view/training/index.js';
import type { AssembledMapWorld } from './boot.js';
import { duelGoalText } from './duel-goal-text.js';

/** The training match a world plays by itself on this machine, its first tick still held; null for any other
 *  local game. A duel of this machine alone is one: a ranked match plays on a relay. */
export function trainingOf(
  world: AssembledMapWorld,
  driver: Pick<SessionDriver, 'paused' | 'setPaused'>,
): TrainingSource | null {
  const { session, meta } = world;
  const seats = session.duel === true ? duelSeatsOf(session.seats) : null;
  if (seats === null) return null;
  const own = localPlayerOf(session);
  const { lobby } = messages().mainMenu;
  const player = (seat: SessionSeat): StartCardPlayer => ({
    nick:
      seat.player === own
        ? messages().networkRoom.you
        : [
            lobby.vacantComputer,
            ...(seat.difficulty === undefined ? [] : [lobby.difficulty[seat.difficulty]]),
          ].join(' · '),
    nation: tribeName(playerTribe({ players: world.seatedPlayers }, seat.player)),
    points: null,
    color: playerSwatchHex(seat.color),
    status: null,
  });
  return {
    clock: createTrainingClock(driver, world.plan.stagedSave === null),
    speed: session.speed,
    opening: {
      map: localizedMapText(meta?.title, currentLocale()) ?? world.plan.mapId ?? '',
      players: session.seats
        .filter((seat) => seats.includes(seat.player))
        .sort((a, b) => Number(b.player === own) - Number(a.player === own))
        .map(player),
      goal: duelGoalText(world, own),
    },
  };
}

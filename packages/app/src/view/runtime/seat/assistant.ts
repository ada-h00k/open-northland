import { patchStoredSettings, readStoredSettings } from '@open-northland/client-shell/settings/store';
import { components, type PlayerCommand } from '@open-northland/sim';
import { assistantShortagesOf, heldWeaponsOf } from '@open-northland/world/game/assistant-shortages';
import { seatHomeTribeOf } from '@open-northland/world/game/snapshot/index';
import type { SessionHost } from '@open-northland/world/session/index';
import type { AssistantSource } from '../../../hud/dom/assistant-window/index.js';
import { seatBookingsOf } from '../../assistant/bookings.js';
import { assistantCountersSeam } from '../../assistant/counters.js';
import { assistantExperienceLimitSeam } from '../../assistant/experience-limit.js';
import {
  assistantArmorSeam,
  assistantWeaponLineSeam,
  assistantWeaponSeam,
} from '../../assistant/gear-lines.js';
import { assistantGrantsSeam, giveSwitchMadeBy, goodsMadeBy } from '../../assistant/grants.js';
import { standardLines } from '../../assistant/standard-lines.js';
import { memoBySnapshot } from '../../projections/index.js';
import type { LocalSeat } from './local-seat.js';

/** What the assistant window reads and orders for the watched seat. */
export function createSeatAssistant(
  deps: Pick<AssistantSource, 'tooltip' | 'paintGood'> & {
    readonly host: SessionHost;
    readonly seat: LocalSeat;
    readonly submit: (command: PlayerCommand) => void;
    /** The nation a roster names for a seat, read where the sim holds none. */
    readonly tribeOf: (player: number) => number;
    /** The nations a seat may build as. */
    readonly buildTribes: (player: number) => readonly number[];
    /** Whether the seat's settings are the player's to remember yet. */
    readonly memoryReady: () => boolean;
  },
): AssistantSource {
  const { host, seat, submit, tribeOf, buildTribes, memoryReady, tooltip, paintGood } = deps;
  const { viewer } = seat;
  // Asked at each press: a defeated seat that plays on gets its orders back.
  const writable = (): boolean => !seat.readOnly();
  const bookingsFor = memoBySnapshot(
    (snapshot) => seatBookingsOf(snapshot, viewer.seat()),
    () => viewer.version(),
  );
  const nations = (): readonly number[] => buildTribes(seat.viewerPlayer());
  const madeHere = goodsMadeBy(host.content, nations);
  const weaponsHeld = memoBySnapshot(
    (snapshot) => heldWeaponsOf(snapshot, viewer.seat()),
    () => viewer.version(),
  );
  const weaponLines = assistantWeaponLineSeam(host, host.content, viewer.seat, submit, writable);
  const experienceLimit = assistantExperienceLimitSeam(host, viewer.seat, submit, writable);
  const switches = assistantGrantsSeam(
    host,
    host.content,
    viewer.seat,
    // The home nation the sim holds, which a scene sets without a roster.
    (player) => seatHomeTribeOf(host.snapshot(), player) ?? tribeOf(player),
    submit,
    writable,
  );
  const shortagesFor = memoBySnapshot(
    (snapshot) =>
      assistantShortagesOf(
        snapshot,
        host.content,
        viewer.seat(),
        (id) => weaponLines.read(id).off,
        experienceLimit.read(),
        (id) => (switches.readPair(id) ? components.PAIR_GRANT_UNITS : 1),
      ),
    () => viewer.version(),
  );
  return {
    counters: assistantCountersSeam(host, viewer.seat, submit, writable),
    switches,
    weapons: assistantWeaponSeam(host, viewer.seat, submit, writable),
    armor: assistantArmorSeam(host, viewer.seat, submit, writable),
    weaponLines,
    standard: standardLines(host.content, nations),
    experienceLimit,
    memory: {
      read: () => readStoredSettings().assistantMemory,
      ready: memoryReady,
      write: (assistantMemory) => patchStoredSettings({ assistantMemory }),
    },
    bookings: () => bookingsFor(host.snapshot()),
    shortages: () => shortagesFor(host.snapshot()),
    madeBySeat: giveSwitchMadeBy(host.content, madeHere),
    gearKnown: (goodType) => madeHere([goodType]) || weaponsHeld(host.snapshot()).has(goodType),
    access: () => (viewer.seat() === null ? 'noSeat' : seat.readOnly() ? 'watching' : 'control'),
    tooltip,
    paintGood,
  };
}

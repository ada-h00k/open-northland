import type { WorldSnapshot } from '@open-northland/sim';
import type { ViewerSeat } from '@open-northland/world/game/viewer-seat';
import type { SessionHost } from '@open-northland/world/session/index';
import {
  type ResidentsProjectionContext,
  residentRows,
} from '../../../hud/tool-panel/residents/projection.js';
import type { ResidentRow } from '../../../hud/tool-panel/residents/rows.js';
import { switchWeaponLine } from '../../assistant/gear-lines.js';
import { memoBySnapshot } from '../../projections/index.js';

const NO_RESIDENTS: readonly ResidentRow[] = [];

/** The viewer's people as every window lists them, read once per snapshot. */
export interface SeatResidents {
  rows(snapshot: WorldSnapshot): readonly ResidentRow[];
  /** Names what each worker is set to make, which only the unit controls' panel can read. */
  setProducts(products: NonNullable<ResidentsProjectionContext['products']>): void;
}

export function createSeatResidents(deps: {
  readonly viewer: ViewerSeat;
  readonly host: Pick<SessionHost, 'assistantDraughtOrders' | 'assistantExperienceLimit' | 'content'>;
  readonly mapText: (stringId: number) => string | undefined;
  /** Moves when a technology answer lands, which a worker's products wait on. */
  readonly technologyVersion: () => number;
}): SeatResidents {
  const { viewer, host, mapText, technologyVersion } = deps;
  const { content } = host;
  let products: ResidentsProjectionContext['products'];
  return {
    rows: memoBySnapshot(
      (snapshot) => {
        const seat = viewer.seat();
        return seat === null
          ? NO_RESIDENTS
          : residentRows(snapshot, {
              localPlayer: seat,
              content,
              mapText,
              products,
              offWeapons: (id) => switchWeaponLine(host, content, seat, id).off,
              experienceLimit: host.assistantExperienceLimit(seat),
            });
      },
      // A paused snapshot would otherwise never relist for the products or a late answer.
      () => viewer.version() + technologyVersion() + Number(products !== undefined),
    ),
    setProducts(next) {
      products = next;
    },
  };
}

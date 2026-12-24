import { JOB_PRIEST } from '@open-northland/content/catalog/jobs';
import {
  liveAmounts,
  num,
  type SnapshotEntity,
  settlerJobType,
} from '@open-northland/world/game/snapshot/index';
import type { TempleBlessing } from './building-status.js';

/** The holy fire of a temple whose priests bless with oil, which its owner may put out. */
export interface TempleFireModel {
  readonly doused: boolean;
}

interface FireState {
  readonly burning: boolean;
  readonly doused: boolean;
  /** The oil the priests bless with, undefined for a map-scripted seat's temple, which blesses unfed. */
  readonly fuelGood: number | undefined;
}

function fireOf(ent: SnapshotEntity): FireState | null {
  const fire = ent.components.TempleFire as
    | { burning?: unknown; doused?: unknown; fuelGood?: unknown }
    | undefined;
  if (fire === undefined) return null;
  return { burning: fire.burning === true, doused: fire.doused === true, fuelGood: num(fire.fuelGood) };
}

/** Whether `ent` blesses the people around it by itself, as a map-scripted seat's unwounded temple does. */
export function blessesUnfed(ent: SnapshotEntity): boolean {
  const fire = fireOf(ent);
  return fire !== null && fire.fuelGood === undefined && fire.burning;
}

/** What `ent`, a temple with `staff` posted, blesses with or lacks for it. Null for any house the sim keeps
 *  no temple fire on. */
export function templeBlessing(ent: SnapshotEntity, staff: readonly SnapshotEntity[]): TempleBlessing | null {
  const fire = fireOf(ent);
  if (fire === null) return null;
  if (fire.fuelGood === undefined) return fire.burning ? 'on' : 'damaged';
  if (fire.doused) return 'doused';
  const priests = staff.filter((worker) => settlerJobType(worker) === JOB_PRIEST);
  if (priests.length === 0) return 'no-priests';
  const stored = liveAmounts(ent.components.Stockpile).get(fire.fuelGood) ?? 0;
  return stored > 0 || priests.some(holdsOil) ? 'on' : 'no-oil';
}

/** Whether `priest` heals the people around him: he kneels with oil in hand. */
export function kneelsToBless(priest: SnapshotEntity): boolean {
  const atomic = priest.components.CurrentAtomic as { effect?: { kind?: unknown } } | undefined;
  return atomic?.effect?.kind === 'bless' && holdsOil(priest);
}

/** Whether a priest still has oil in hand from what he took. */
function holdsOil(priest: SnapshotEntity): boolean {
  const oil = priest.components.BlessingOil as { hitpointsLeft?: unknown } | undefined;
  return (num(oil?.hitpointsLeft) ?? 0) > 0;
}

/** The fire `ent`'s owner may put out; null for any other house and a temple that blesses unfed. */
export function templeFireModel(ent: SnapshotEntity): TempleFireModel | null {
  const fire = fireOf(ent);
  return fire === null || fire.fuelGood === undefined ? null : { doused: fire.doused };
}

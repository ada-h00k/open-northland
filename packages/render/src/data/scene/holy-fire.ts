import { homeQualityView, type WorldSnapshot } from '@open-northland/sim';
import { ONE } from '../projection/index.js';
import { readNumField } from '../snapshot/index.js';
import type { InHouseOverlay } from './in-house.js';
import { readBuildingLook } from './snapshot-readers/index.js';

export interface HolyFirePoint {
  readonly x: number;
  readonly y: number;
  /** The loop of a flame that burns as long as the finished house stands, whatever lights the house's other
   *  fires. It gives way to one of those burning in the same bowl. */
  readonly eternal?: string;
}

export interface HolyFireBinding {
  readonly name: string;
  readonly points: readonly HolyFirePoint[];
  /** The fire of a prayer site: it burns from the day the building stands, with no oil delivered to it,
   *  a temple's only while it blesses. */
  readonly perpetual: boolean;
}

/** Source-authored holy-fire points of a building look at one `Building.level`, from the house record
 *  row of the stage that level stands at. */
export type HolyFireLookup = (look: number, level: number) => HolyFireBinding | undefined;

/** The looping flames a visible finished house stages this frame. A home's fire needs oil already
 * delivered; a temple's burns while it blesses, the headquarters' always, and that of a house that calls
 * sandstorms while it holds a charge. An eternal point asks for none of these. */
export function holyFireOverlays(
  snapshot: WorldSnapshot,
  building: number,
  components: Readonly<Record<string, unknown>>,
  lookup: HolyFireLookup | undefined,
): InHouseOverlay[] {
  if (lookup === undefined || 'UnderConstruction' in components) return [];
  const look = readBuildingLook(components);
  const level = readNumField(components, 'Building', 'level');
  const built = readNumField(components, 'Building', 'built');
  const player = readNumField(components, 'Owner', 'player');
  if (
    look === undefined ||
    level === undefined ||
    built === undefined ||
    built < ONE ||
    player === undefined
  ) {
    return [];
  }
  const binding = lookup(look, level);
  if (binding === undefined || binding.points.length === 0) return [];
  const lit = binding.perpetual
    ? templeFireBurns(components)
    : 'StormCharge' in components || (homeQualityView(snapshot, building)?.piety ?? 0) > 0;
  const holy = lit ? binding.points.filter((point) => point.eternal === undefined) : [];
  const eternal = binding.points.filter(
    (point) => point.eternal !== undefined && !holy.some(({ x, y }) => x === point.x && y === point.y),
  );
  return [...holy, ...eternal].map((point) => ({
    name: point.eternal ?? binding.name,
    dx: point.x,
    dy: point.y,
  }));
}

/** Whether the fire of a temple burns (its `TempleFire.burning`). The headquarters, on which the sim keeps
 *  no temple fire, always burns. */
function templeFireBurns(components: Readonly<Record<string, unknown>>): boolean {
  const fire = components.TempleFire as { readonly burning?: unknown } | undefined;
  return fire?.burning !== false;
}

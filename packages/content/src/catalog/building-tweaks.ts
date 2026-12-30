import type { FootprintCell } from '@open-northland/data';
import type { ErasedRegion, FiringPost } from '@open-northland/render';
import { VIKING } from './buildings.js';
import { BUILDING_HOME_03, BUILDING_HOME_04 } from './ids/buildings.js';

/**
 * Where the worker-icon and occupancy badges anchor, as an offset from the door node. The default of one
 * node right of the door fits almost every workplace; each override follows its own building's door
 * wall, and homes push a full field right so the dots clear the wide door graphic (observation).
 */
const DEFAULT_WORKER_ICON_OFFSET: FootprintCell = { dx: 1, dy: 0 };
const HOME_OCCUPANCY_OFFSET: FootprintCell = { dx: 2, dy: 0 };
const WORKER_ICON_OFFSETS: ReadonlyMap<string, FootprintCell> = new Map([
  ['headquarters', { dx: 2, dy: 0 }],
  ['barracks', { dx: 1, dy: 1 }],
  ['home_level_00', HOME_OCCUPANCY_OFFSET],
  ['home_level_01', HOME_OCCUPANCY_OFFSET],
  ['home_level_02', HOME_OCCUPANCY_OFFSET],
  ['home_level_03', HOME_OCCUPANCY_OFFSET],
  ['home_level_04', HOME_OCCUPANCY_OFFSET],
]);

/** The worker-icon offset for a building id, falling back to the default for an id with no override. */
export function workerIconOffset(buildingId?: string): FootprintCell {
  return (
    (buildingId !== undefined ? WORKER_ICON_OFFSETS.get(buildingId) : undefined) ?? DEFAULT_WORKER_ICON_OFFSET
  );
}

/** A garrison mast's foot in bob-anchor px (+y down). */
export interface PlacedGarrisonMast {
  readonly x: number;
  readonly y: number;
}

/**
 * Garrison masts for the tower records that author no `gfxsoldierflagpoint`, keyed by the record's
 * `EditName`, for every level of the record: without one the flag stands at the door. Approximation:
 * placed on each drawn roof by eye.
 */
export const PLACED_GARRISON_MASTS: ReadonlyMap<string, PlacedGarrisonMast> = new Map([
  // Behind the front merlons.
  ['byzantine tower', { x: 10, y: -212 }],
  // On the spire's tip, in front of the crescent.
  ['saracen tower', { x: 29, y: -267 }],
  // The middle of the flat wooden roof.
  ['Egypt Tower', { x: 6, y: -228 }],
]);

/** What a tower record's drawn bodies measure, one entry per level from the first; the last also stands for
 *  the levels above. */
type PerLevel<T> = readonly T[];

export function atLevel<T>(values: PerLevel<T> | undefined, level: number): T | undefined {
  return values?.[Math.min(level, values.length - 1)];
}

/** The tops of the front merlons of the byzantine stone tower. */
const BYZANTINE_MERLONS = -209;

/**
 * The height from which down a garrison's flag draws behind the tower's body, keyed by the record's
 * `EditName`, in bob-anchor px like the masts, for the roofs that have parts in front of the pole: the pole
 * rises from the byzantine merlons and the cloth's lower corner tucks behind the side ones. By eye.
 */
export const GARRISON_FLAG_CUTS: ReadonlyMap<string, PerLevel<number | undefined>> = new Map<
  string,
  PerLevel<number | undefined>
>([
  ['byzantine tower', [BYZANTINE_MERLONS]],
  ['byzantine tower open_northland', [undefined, BYZANTINE_MERLONS, undefined]],
]);

const FRANK_BATTLEMENTS: FiringPost = { x: -5, y: -212, halfWidth: 50 };
const EGYPT_PLATFORM: FiringPost = { x: 0, y: -195, halfWidth: 50 };
const BYZANTINE_BATTLEMENTS: FiringPost = { x: 3, y: -225, halfWidth: 42 };

/**
 * The level each tower record's garrison shoots from in defence mode, keyed by `EditName`, in bob-anchor
 * px (+y down): the middle of the firing level and the radius of the ring the archers stand on.
 * Approximation: placed on each drawn body by eye, the viking gallery and the windows under its stone
 * tower's roof, the frank and byzantine lookouts under their roofs and battlements, the saracen windows
 * under the dome and the egypt roof platforms.
 */
export const TOWER_FIRING_POSTS: ReadonlyMap<string, PerLevel<FiringPost>> = new Map<
  string,
  PerLevel<FiringPost>
>([
  ['viking tower', [{ x: -4, y: -146, halfWidth: 38 }]],
  ['frank tower', [FRANK_BATTLEMENTS]],
  ['frank tower open_northland', [FRANK_BATTLEMENTS, FRANK_BATTLEMENTS]],
  ['byzantine tower', [BYZANTINE_BATTLEMENTS]],
  [
    'byzantine tower open_northland',
    [{ x: 5, y: -197, halfWidth: 45 }, BYZANTINE_BATTLEMENTS, { x: 4, y: -207, halfWidth: 46 }],
  ],
  ['saracen tower', [{ x: 28, y: -162, halfWidth: 26 }]],
  ['saracen tower open_northland', [{ x: -7, y: -133, halfWidth: 27 }]],
  ['Egypt Tower', [EGYPT_PLATFORM]],
  ['Egypt Tower open_northland', [{ x: 12, y: -180, halfWidth: 36 }, EGYPT_PLATFORM]],
]);

/** The frank stone tower's pennant. */
const FRANK_PENNANT: ErasedRegion = [
  { minX: -9, minY: -316, maxX: 25, maxY: -290 },
  { minX: 2, minY: -290, maxX: 25, maxY: -279 },
];

/**
 * The roof finial a tower's garrison flag replaces, keyed by the record's `EditName`, in bob-anchor px like
 * the masts: the frank tower's pennant, a cut above its spire and a band right of
 * it, and the saracen tower's crescent. Intentional deviation: the original draws the flag over the
 * body's own finial, which shows through the gaps of the wave; boxes measured on the drawn bodies.
 */
export const GARRISON_FINIALS: ReadonlyMap<string, PerLevel<ErasedRegion | undefined>> = new Map<
  string,
  PerLevel<ErasedRegion | undefined>
>([
  ['frank tower', [FRANK_PENNANT]],
  ['frank tower open_northland', [undefined, FRANK_PENNANT]],
  ['saracen tower', [[{ minX: 14, minY: -289, maxX: 41, maxY: -266 }]]],
  ['saracen tower open_northland', [[{ minX: -23, minY: -266, maxX: 6, maxY: -242 }]]],
]);

/**
 * `GfxPalette` skins appended to one building type's `[GfxHouse]` rows, so its buildings cycle them by id
 * like the records that list several. Intentional deviation: the original draws every viking home in
 * `house01`; `house02`, which the viking workshops already carry, turns the tiled roofs of home levels 4
 * and 5 blue-grey. Level 3 keeps one look because its upper plank roof stays brown in either palette.
 */
export interface AddedHousePalettes {
  readonly tribeId: number;
  readonly typeId: number;
  readonly palettes: readonly string[];
}

export const ADDED_HOUSE_PALETTES: readonly AddedHousePalettes[] = [
  { tribeId: VIKING, typeId: BUILDING_HOME_03, palettes: ['house02'] },
  { tribeId: VIKING, typeId: BUILDING_HOME_04, palettes: ['house02'] },
];

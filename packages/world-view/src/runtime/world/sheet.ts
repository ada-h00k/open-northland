import type { WorldTribes } from '@open-northland/content/catalog/civilizations';
import { playedJobLookup } from '@open-northland/content/ir/played-jobs';
import type { ContentIr } from '@open-northland/content/ir/rows';
import type { GoodRef } from '@open-northland/content/settler-gfx/index';
import {
  type GrowingSpriteSheet,
  resolveGrowingSpriteSheet,
  type WorldLooks,
} from '@open-northland/content/sprite-sheet/index';
import type { VehicleArt } from '@open-northland/content/vehicle-gfx/index';
import { diag } from '@open-northland/platform/log';
import type { ViewerFogMemory, WorldRenderer } from '@open-northland/render';
import { entitiesWith, entityById, type SimEvent, type WorldSnapshot } from '@open-northland/sim';
import { houseOf, num, type SnapshotEntity } from '@open-northland/world/game/snapshot/index';
import type { PresentationPack } from '../../presentation-pack.js';

/**
 * The sheet a world draws its people, buildings, animals and vehicles with, kept open to the peoples and
 * building looks it gains while it draws: the presentation pack's, which draws its own art and takes
 * none, else the original art of the tribes and looks the world fields. `characterTribes` need settler
 * looks only. A pack's sheet that folds no settler into the job he is played as folds him through the
 * content's.
 */
export async function loadWorldSpriteSheet(
  pack: PresentationPack | null,
  ir: ContentIr | null,
  goods: readonly GoodRef[],
  params: URLSearchParams,
  tribes?: WorldTribes,
  looks?: WorldLooks,
  characterTribes?: readonly number[],
): Promise<GrowingSpriteSheet> {
  if (pack === null) return resolveGrowingSpriteSheet(goods, tribes, characterTribes, looks);
  const art = await pack.spriteSheet(ir, goods, params);
  const sheet = { ...art, playedJobOf: art.playedJobOf ?? playedJobLookup(ir) };
  return { sheet, grow: async () => {}, growVehicles: async () => {}, growLooks: async () => {} };
}

/** The looks the buildings of `snapshot` stand as: a walk over the buildings, for a world opened once. */
export function standingLooks(snapshot: WorldSnapshot): Set<number> {
  const looks = new Set<number>();
  for (const entity of entitiesWith(snapshot, 'Building')) {
    const look = houseOf(entity)?.look;
    if (look !== undefined) looks.add(look);
  }
  return looks;
}

/** What a snapshot vehicle draws as: the people it was built by, and its type. */
function vehicleArtOf(entity: SnapshotEntity): VehicleArt | undefined {
  const vehicle = entity.components.Vehicle as
    | { readonly tribe?: unknown; readonly vehicleType?: unknown }
    | undefined;
  return vehicleArt(num(vehicle?.tribe), num(vehicle?.vehicleType));
}

function vehicleArt(tribe: number | undefined, vehicleType: number | undefined): VehicleArt | undefined {
  if (tribe === undefined) return undefined;
  return vehicleType === undefined ? { tribe } : { tribe, vehicleType };
}

/**
 * Load into `sheet` the art of everything standing in `snapshot`, a walk over its buildings and vehicles:
 * a world may stand houses and ships of nations it does not field, authored or raised in a saved game.
 */
export async function growStanding(sheet: GrowingSpriteSheet, snapshot: WorldSnapshot): Promise<void> {
  const { looks, vehicles } = standingArt(snapshot);
  await Promise.all([sheet.growLooks(looks), sheet.growVehicles(vehicles)]);
}

/** {@link growStanding} beside a world that draws already: a failed load is reported. */
export function showStanding(sheet: GrowingSpriteSheet, snapshot: WorldSnapshot): void {
  const { looks, vehicles } = standingArt(snapshot);
  showLooks(sheet, looks);
  showVehicles(sheet, vehicles);
}

function standingArt(snapshot: WorldSnapshot): { looks: Set<number>; vehicles: VehicleArt[] } {
  const vehicles: VehicleArt[] = [];
  for (const entity of entitiesWith(snapshot, 'Vehicle')) {
    const art = vehicleArtOf(entity);
    if (art !== undefined) vehicles.push(art);
  }
  return { looks: standingLooks(snapshot), vehicles };
}

/**
 * Restore a save's fog `memory` into `renderer`, and load into `sheet` the art of what its seats remember:
 * a razed wonder or a ship that sailed off stands nowhere the boot looks, so its remembered ghost would
 * draw the default. The ghosts are read off `memory`, as the renderer shows a seat's only from that
 * seat's first view.
 */
export function restoreRemembered(
  renderer: Pick<WorldRenderer, 'restoreFogMemory'>,
  sheet: GrowingSpriteSheet,
  memory: ViewerFogMemory,
): void {
  renderer.restoreFogMemory(memory);
  const looks = new Set<number>();
  const vehicles: VehicleArt[] = [];
  for (const { statics } of memory.memories) {
    for (const ghost of statics.ghosts) {
      if (ghost.kind === 'building' && ghost.look !== undefined) looks.add(ghost.look);
      const art = ghost.kind === 'vehicle' ? vehicleArt(ghost.tribe, ghost.typeId) : undefined;
      if (art !== undefined) vehicles.push(art);
    }
  }
  showLooks(sheet, looks);
  showVehicles(sheet, vehicles);
}

/** Load the art of `looks` into `sheet`, which then draws them; a failed load is reported and the houses
 *  keep the default body. */
export function showLooks(sheet: GrowingSpriteSheet, looks: Iterable<number>): void {
  sheet
    .growLooks(looks)
    .catch((error: unknown) => diag.warn('content', `building art did not load (${String(error)})`));
}

/** Load the art of `vehicles` into `sheet`, which then draws them; a failed load is reported and they keep
 *  the base people's look. */
function showVehicles(sheet: GrowingSpriteSheet, vehicles: Iterable<VehicleArt>): void {
  sheet
    .growVehicles(vehicles)
    .catch((error: unknown) => diag.warn('content', `vehicle art did not load (${String(error)})`));
}

/**
 * The events handler that loads the art a thing takes while the world runs, which the world's boot did
 * not load: a wonder a seat starts, an upgrade into a look of another set, a ship of a nation the world
 * does not field. A house's look and a vehicle's people are read off `snapshot`; art already drawn costs
 * a set lookup. A mission's hand-over needs no event: it moves a thing only to the people its new seat
 * plays, which the boot loaded.
 */
export function bindArtGrowth(
  sheet: GrowingSpriteSheet,
  snapshot: () => WorldSnapshot,
): (events: readonly SimEvent[]) => void {
  return (events) => {
    let snap: WorldSnapshot | undefined;
    const looks: number[] = [];
    const vehicles: VehicleArt[] = [];
    for (const event of events) {
      if (
        event.kind !== 'buildingPlaced' &&
        event.kind !== 'buildingUpgraded' &&
        event.kind !== 'vehicleCreated'
      )
        continue;
      snap ??= snapshot();
      const entity = entityById(snap, event.entity);
      if (entity === undefined) continue;
      const look = houseOf(entity)?.look;
      const art = vehicleArtOf(entity);
      if (look !== undefined) looks.push(look);
      if (art !== undefined) vehicles.push(art);
    }
    if (looks.length > 0) showLooks(sheet, looks);
    if (vehicles.length > 0) showVehicles(sheet, vehicles);
  };
}

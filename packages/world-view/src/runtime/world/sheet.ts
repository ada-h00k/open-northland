import type { WorldTribes } from '@open-northland/content/catalog/civilizations';
import { playedJobLookup } from '@open-northland/content/ir/played-jobs';
import type { ContentIr } from '@open-northland/content/ir/rows';
import type { GoodRef } from '@open-northland/content/settler-gfx/index';
import {
  type GrowingSpriteSheet,
  resolveGrowingSpriteSheet,
  type WorldLooks,
} from '@open-northland/content/sprite-sheet/index';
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

/** The people a snapshot vehicle was built by, whose look it draws. */
function vehicleTribeOf(entity: SnapshotEntity): number | undefined {
  return num((entity.components.Vehicle as { readonly tribe?: unknown } | undefined)?.tribe);
}

/**
 * Load into `sheet` the art of everything standing in `snapshot`, a walk over its buildings and vehicles:
 * a world may stand houses and ships of nations it does not field, authored or raised in a saved game.
 */
export async function growStanding(sheet: GrowingSpriteSheet, snapshot: WorldSnapshot): Promise<void> {
  const { looks, nations } = standingArt(snapshot);
  await Promise.all([sheet.growLooks(looks), sheet.growVehicles(nations)]);
}

/** {@link growStanding} beside a world that draws already: a failed load is reported. */
export function showStanding(sheet: GrowingSpriteSheet, snapshot: WorldSnapshot): void {
  const { looks, nations } = standingArt(snapshot);
  showLooks(sheet, looks);
  showVehicles(sheet, nations);
}

function standingArt(snapshot: WorldSnapshot): { looks: Set<number>; nations: Set<number> } {
  const nations = new Set<number>();
  for (const entity of entitiesWith(snapshot, 'Vehicle')) {
    const nation = vehicleTribeOf(entity);
    if (nation !== undefined) nations.add(nation);
  }
  return { looks: standingLooks(snapshot), nations };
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
  const nations = new Set<number>();
  for (const { statics } of memory.memories) {
    for (const ghost of statics.ghosts) {
      if (ghost.kind === 'building' && ghost.look !== undefined) looks.add(ghost.look);
      if (ghost.kind === 'vehicle' && ghost.tribe !== undefined) nations.add(ghost.tribe);
    }
  }
  showLooks(sheet, looks);
  showVehicles(sheet, nations);
}

/** Load the art of `looks` into `sheet`, which then draws them; a failed load is reported and the houses
 *  keep the default body. */
export function showLooks(sheet: GrowingSpriteSheet, looks: Iterable<number>): void {
  sheet
    .growLooks(looks)
    .catch((error: unknown) => diag.warn('content', `building art did not load (${String(error)})`));
}

/** Load the vehicles of `tribes` into `sheet`, which then draws them; a failed load is reported and they
 *  keep the base people's look. */
function showVehicles(sheet: GrowingSpriteSheet, tribes: Iterable<number>): void {
  sheet
    .growVehicles(tribes)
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
    const nations: number[] = [];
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
      const nation = vehicleTribeOf(entity);
      if (look !== undefined) looks.push(look);
      if (nation !== undefined) nations.push(nation);
    }
    if (looks.length > 0) showLooks(sheet, looks);
    if (nations.length > 0) showVehicles(sheet, nations);
  };
}

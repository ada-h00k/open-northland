import { compareLabels } from '@open-northland/i18n';
import { entityById, type WorldSnapshot } from '@open-northland/sim';
import { buildingDef, buildingTitle } from '@open-northland/world/game/names';
import {
  buildingTypeOf,
  builtFractionOf,
  customRulesIn,
  isBuilding,
  type SnapshotEntity,
  storeSharedWithOf,
} from '@open-northland/world/game/snapshot/index';
import { pickableSeat } from '@open-northland/world/game/viewer-seat';
import { healthBar, pct } from '../details-panel/model/bars.js';
import {
  constructionBillRows,
  isProduct,
  shelfFactorOf,
  stockRows,
  usesAndMakes,
} from '../details-panel/model/building-materials.js';
import type { BuildingDef, BuildingStockContext } from '../details-panel/model/context.js';
import type { BuildingHoverModel, HoverCardRow } from './model.js';
import { type HoverOwnerContext, isForeign, namedOwner } from './owner.js';

/**
 * What the cursor card over a building says. Original behavior: the house's name, its construction or
 * upgrade state as a percentage, and one line per good it holds, sorted by the localized name, goods at
 * zero left out. Ours: what a site's bill still needs, the health, a workshop's used goods apart from
 * those it makes, the owner of another seat's house in place of its goods, and to a spectator every owner.
 */

export interface BuildingHoverContext extends BuildingStockContext, HoverOwnerContext {}

/** The card's model for the building under the cursor, or null when `entityId` is not a building. */
export function buildingHoverModel(
  snapshot: WorldSnapshot,
  entityId: number,
  ctx: BuildingHoverContext,
): BuildingHoverModel | null {
  const ent = entityById(snapshot, entityId);
  if (ent === undefined || !isBuilding(ent)) return null;
  const typeId = buildingTypeOf(ent);
  const def = buildingDef(ctx, typeId);
  const site = ent.components.UnderConstruction !== undefined;
  const foreign = isForeign(ent, ctx);
  const seat = pickableSeat(ctx.viewer);
  const sharesStore = foreign && seat !== null && (storeSharedWithOf(ent) & (1 << seat)) !== 0;
  const owner = namedOwner(ent, ctx);
  return {
    kind: 'building',
    entityId,
    title: buildingTitle(ctx, typeId),
    state: hoverState(ent),
    owner: owner !== null && sharesStore ? { ...owner, sharesStore } : owner,
    health: healthBar(ent),
    rows:
      foreign && !sharesStore
        ? []
        : sortByLabel(
            site
              ? billRows(ctx, ent, customRulesIn(snapshot).buildingCostFactor)
              : held(ctx, def, ent, shelfFactorOf(def, snapshot, ent)),
          ),
  };
}

function hoverState(ent: SnapshotEntity): BuildingHoverModel['state'] {
  if (ent.components.UnderConstruction === undefined) return null;
  const kind = ent.components.Upgrading !== undefined ? 'upgrade' : 'construction';
  return { kind, pct: pct(builtFractionOf(ent)) };
}

/** A site lists its bill, delivered against needed, since its hold carries materials rather than wares. */
function billRows(ctx: BuildingStockContext, ent: SnapshotEntity, costFactor: number): HoverCardRow[] {
  return constructionBillRows(ctx, ent, costFactor).map((row) => ({
    label: row.label,
    amount: row.delivered,
    needed: row.needed,
    ...(row.goodId !== undefined ? { goodId: row.goodId } : {}),
  }));
}

/** A standing building lists what it actually holds; an empty slot is no line, as in the original. Empty
 *  slots still count for the two runs, so a workshop out of materials says its goods are the made ones. */
function held(
  ctx: BuildingStockContext,
  def: BuildingDef | undefined,
  ent: SnapshotEntity,
  shelfFactor: number,
): HoverCardRow[] {
  const shelves = stockRows(
    ctx,
    def,
    shelfFactor,
    ent.components.Stockpile,
    ent.components.ProductionBonus,
    undefined,
    ent.components.OpenedStock,
  );
  const runs = usesAndMakes(def, shelves);
  return shelves
    .filter((row) => row.amount > 0)
    .map((row) => ({
      label: row.label,
      amount: row.amount,
      ...(row.goodId !== undefined ? { goodId: row.goodId } : {}),
      ...(row.openedPct !== undefined ? { openedPct: row.openedPct } : {}),
      ...(runs ? { craft: isProduct(def, row) ? 'makes' : 'uses' } : {}),
    }));
}

/** The original's order: the localized good name, so one store's lines never swap places mid-work. A
 *  workshop's runs keep it within themselves. */
function sortByLabel(rows: HoverCardRow[]): HoverCardRow[] {
  const compare = compareLabels();
  const run = (row: HoverCardRow): number => (row.craft === 'makes' ? 1 : 0);
  return rows.sort((a, b) => run(a) - run(b) || compare(a.label, b.label));
}

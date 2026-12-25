import { hexDistanceBetween } from '@open-northland/data';
import { entityById, nodeOfPosition, systems, type WorldSnapshot } from '@open-northland/sim';
import {
  healthOf,
  heldJobType,
  isFinishedBuilding,
  num,
  ownerPlayerOf,
  positionOf,
  settlersOwnedBy,
} from '@open-northland/world/game/snapshot/index';
import {
  type BuildingDef,
  ownedBuildingsOfType,
  type StormChargeModel,
  stormChargeModel,
  type UnitPanelModelContext,
} from '../../hud/details-panel/model/index.js';

/** The house a seat calls its sandstorm from, and what it has charged. */
export interface SeatStorm {
  readonly building: number;
  readonly charge: StormChargeModel;
}

/** The sandstorm `player`'s seat may call or is charging: its fullest finished house's, null while none
 *  stands. `types` are the content's houses that call storms. */
export function seatStormOf(
  ctx: Pick<UnitPanelModelContext, 'goods'>,
  types: readonly BuildingDef[],
  snapshot: WorldSnapshot,
  player: number,
): SeatStorm | null {
  let best: SeatStorm | null = null;
  for (const def of types) {
    for (const ent of ownedBuildingsOfType(snapshot, player, def.typeId)) {
      const charge = isFinishedBuilding(ent) ? stormChargeModel(ctx, def, ent) : null;
      if (charge !== null && (best === null || charge.pct > best.charge.pct))
        best = { building: ent.id, charge };
    }
  }
  return best;
}

/** Whether `building` still stands as `player`'s finished house with a charge of `chargeFull` or more. */
export function stormStillReady(
  snapshot: WorldSnapshot,
  player: number,
  building: number,
  chargeFull: number,
): boolean {
  const house = entityById(snapshot, building);
  if (house === undefined || ownerPlayerOf(house) !== player || !isFinishedBuilding(house)) return false;
  const charge = house.components.StormCharge as { readonly amount?: unknown } | undefined;
  return (num(charge?.amount) ?? 0) >= chargeFull;
}

/** Whether a fighter of `player` stands within `radius` map points of the node, as the sim asks before it
 *  lets the seat call a storm there. Costs the seat's settlers, so it is read only while the storm is aimed. */
export function seatFighterNear(
  content: Parameters<typeof systems.isFighterJob>[0] & Parameters<typeof heldJobType>[0],
  snapshot: WorldSnapshot,
  player: number,
  at: { readonly hx: number; readonly hy: number },
  radius: number,
): boolean {
  return settlersOwnedBy(snapshot, player).some((ent) => {
    const pos = positionOf(ent, snapshot.tick);
    if (pos === undefined || (healthOf(ent)?.hitpoints ?? 0) <= 0) return false;
    const node = nodeOfPosition(pos.x, pos.y);
    return (
      hexDistanceBetween(node.hx, node.hy, at.hx, at.hy) <= radius &&
      systems.isFighterJob(content, heldJobType(content, ent) ?? null)
    );
  });
}

import type { BuildingType } from '@open-northland/data';
import { Building, Stockpile, UnderConstruction, UpgradeLocked } from '../../components/index.js';
import type { PlayerCommand } from '../../core/commands/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { tierWithoutRoom } from '../footprint/index.js';
import { houseBuildEnabled, houseRaiseEnabled } from '../progression/index.js';
import { houseNationOf } from '../readviews/index.js';
import { upgradeBillOf } from '../stores/index.js';

/** The tiers above `type` on its upgrade chain that `seat` has enabled without a gap, lowest first, kept to
 *  `allowed` when given: each is a target `upgradeBuilding` accepts and, unless `enabled` asks for the tiers
 *  a standing house rises to, a type `placeBuilding` places. */
export function enabledTiersAbove(
  world: World,
  ctx: SystemContext,
  seat: number,
  nation: number | undefined,
  type: BuildingType,
  allowed?: ReadonlySet<number>,
  enabled: typeof houseBuildEnabled = houseBuildEnabled,
): BuildingType[] {
  const index = contentIndex(ctx.content);
  const tiers: BuildingType[] = [];
  for (let tier = type.upgradeTarget; tier !== undefined; ) {
    const next = index.buildings.get(tier);
    if (next === undefined || tiers.includes(next) || (allowed !== undefined && !allowed.has(tier))) break;
    if (!enabled(world, ctx, seat, nation, tier)) break;
    tiers.push(next);
    tier = next.upgradeTarget;
  }
  return tiers;
}

/** Owner ruling: the computer player raises a warehouse, and a colony home, at the top of its chain. The
 *  highest tier of `type`'s chain `seat` has enabled, else `type` itself. */
export function topEnabledTier(
  world: World,
  ctx: SystemContext,
  seat: number,
  tribe: number,
  type: BuildingType,
): BuildingType {
  return enabledTiersAbove(world, ctx, seat, tribe, type).at(-1) ?? type;
}

/** The highest tier above the built `building` that its owner `seat` has enabled and its ground has room for,
 *  or undefined: none, the building is a site or upgrading, or its map holds it to its tier. */
export function liftTarget(
  world: World,
  ctx: SystemContext,
  seat: number,
  building: Entity,
): BuildingType | undefined {
  if (world.has(building, UnderConstruction) || world.has(building, UpgradeLocked)) return undefined;
  const house = world.get(building, Building);
  const type = contentIndex(ctx.content).buildings.get(house.buildingType);
  if (type === undefined) return undefined;
  const nation = houseNationOf(ctx.content, house);
  const roomless = tierWithoutRoom(world, ctx, building);
  const tiers = enabledTiersAbove(world, ctx, seat, nation, type, undefined, houseRaiseEnabled);
  const past = tiers.findIndex((tier) => tier.typeId === roomless);
  return (past < 0 ? tiers : tiers.slice(0, past)).at(-1);
}

/** Whether `building`'s own pile holds the whole bill of upgrading it to `target`: the upgrade seeds its
 *  site from that pile, so it waits on no delivery. */
export function holdsUpgradeBill(
  world: World,
  ctx: SystemContext,
  building: Entity,
  target: number,
): boolean {
  const bill = upgradeBillOf(world, ctx, building, target);
  const pile = world.tryGet(building, Stockpile)?.amounts;
  return bill?.every((line) => (pile?.get(line.goodType) ?? 0) >= line.amount) ?? false;
}

/** The command upgrading `building` straight to `target`. */
export function liftCommand(building: Entity, target: BuildingType): PlayerCommand {
  return { kind: 'upgradeBuilding', building, target: target.typeId };
}

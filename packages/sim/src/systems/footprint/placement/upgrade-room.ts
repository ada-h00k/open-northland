import {
  type BuildingFootprint,
  type ContentSet,
  type FootprintCell,
  footprintCellDx,
} from '@open-northland/data';
import { Building, LevelPlot, Position, UpgradeLocked, Upgrading } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { DeepReadonly, Entity, World } from '../../../ecs/world.js';
import { nodeOfPosition } from '../../../nav/halfcell.js';
import type { TerrainGraph } from '../../../nav/terrain/index.js';
import { buildingClaimOf, cellKey, houseFootprintOf, houseUpgradeFootprintOf } from '../geometry.js';
import { type PlacementGrid, placementBlockerGrid } from './blocker-grid.js';
import { wallsInDoor } from './door-room.js';

/** What the check reads; without terrain every tier has room. */
interface RoomContext {
  readonly content: ContentSet;
  readonly terrain?: TerrainGraph | undefined;
}

/**
 * The lowest tier above `building` whose walls have no room now, or undefined when its whole chain has:
 * no upgrade reaches that tier or a higher one until the ground clears. The walls a tier adds may not stand
 * on closed ground, on a tree or stone, or on the plot of another building's present level; ground another
 * house only keeps for its own upgrade is free. The added margin is not asked about, since a map may author
 * houses closer than a placement allows. Walls, roads, vehicles and signposts never refuse: an upgrade
 * clears them. A tier whose walls would cut a door off from open ground has no room either
 * ({@link wallsInDoor}). Cost: the cells of the chain's walls and of the ring round them, and short floods
 * for a tier that comes up against something.
 */
export function tierWithoutRoom(world: World, ctx: RoomContext, building: Entity): number | undefined {
  const { content, terrain } = ctx;
  const house = world.tryGet(building, Building);
  const p = world.tryGet(building, Position);
  if (terrain === undefined || house === undefined || p === undefined || world.has(building, Upgrading))
    return undefined;
  const rises = risesOf(world, content, building, house);
  if (rises.length === 0) return undefined;
  const grid = placementBlockerGrid(world, content, terrain);
  const at = nodeOfPosition(p.x, p.y);
  for (const { tier, footprint, walls } of rises) {
    for (const wall of walls) {
      const { cell } = wall;
      if (!wallFits(grid, at.hx + footprintCellDx(at.hy, cell), at.hy + cell.dy, wall)) return tier;
    }
    if (
      footprint !== undefined &&
      wallsInDoor(world, content, terrain, { footprint, at, standing: building })
    )
      return tier;
  }
  return undefined;
}

/** A wall cell a tier adds, with what the building itself already stamps there. */
interface AddedWall {
  readonly cell: FootprintCell;
  readonly ownObstacle: number;
  readonly ownZone: number;
}

interface Rise {
  readonly tier: number;
  readonly footprint: BuildingFootprint | undefined;
  readonly walls: readonly AddedWall[];
}

/** Each content's rises by look, apart for a {@link LevelPlot}, whose claim differs. */
const risesByLook = new WeakMap<
  ContentSet,
  { readonly chain: Map<number, Rise[]>; readonly level: Map<number, Rise[]> }
>();

/** The tiers above a building not being upgraded, lowest first, each with the walls it adds. */
function risesOf(
  world: World,
  content: ContentSet,
  building: Entity,
  house: DeepReadonly<{ buildingType: number; look: number }>,
): readonly Rise[] {
  let held = risesByLook.get(content);
  if (held === undefined) {
    held = { chain: new Map(), level: new Map() };
    risesByLook.set(content, held);
  }
  const byLook = world.has(building, LevelPlot) ? held.level : held.chain;
  const known = byLook.get(house.look);
  if (known !== undefined) return known;
  const claim = buildingClaimOf(world, content, building);
  const present = (cells: readonly FootprintCell[], growth: readonly FootprintCell[]): Set<string> => {
    const kept = new Set(cells.map(cellKey));
    for (const c of growth) kept.delete(cellKey(c));
    return kept;
  };
  const body = present(claim.body, claim.growthBody);
  const zone = present(claim.zone, claim.growthZone);
  const buildings = contentIndex(content).buildings;
  const walls = new Set((houseFootprintOf(content, house)?.blocked ?? []).map(cellKey));
  const rises: Rise[] = [];
  const climbed = new Set<number>();
  for (
    let tier = buildings.get(house.buildingType)?.upgradeTarget;
    tier !== undefined && !climbed.has(tier);
  ) {
    climbed.add(tier);
    const added: AddedWall[] = [];
    const footprint = houseUpgradeFootprintOf(content, house, tier);
    for (const cell of footprint?.blocked ?? []) {
      const key = cellKey(cell);
      if (walls.has(key)) continue;
      walls.add(key);
      added.push({ cell, ownObstacle: body.has(key) ? 1 : 0, ownZone: zone.has(key) ? 1 : 0 });
    }
    rises.push({ tier, footprint, walls: added });
    tier = buildings.get(tier)?.upgradeTarget;
  }
  byLook.set(house.look, rises);
  return rises;
}

function wallFits(grid: PlacementGrid, x: number, y: number, own: AddedWall): boolean {
  const { terrain } = grid;
  if (!terrain.inBounds(x, y) || !terrain.isBuildable(terrain.nodeAt(x, y))) return false;
  const slot = y * terrain.width + x;
  const { obstacle, movableBody, growthBody, buildingZone, growthZone } = grid;
  return (
    (obstacle[slot] ?? 0) <= own.ownObstacle + (movableBody[slot] ?? 0) + (growthBody[slot] ?? 0) &&
    (buildingZone[slot] ?? 0) <= own.ownZone + (growthZone[slot] ?? 0)
  );
}

/** Whether nothing raises `building` now: its map holds it to its tier, or its next tier has no room. */
export function upgradeBarred(world: World, ctx: RoomContext, building: Entity): boolean {
  if (world.has(building, UpgradeLocked)) return true;
  const next = contentIndex(ctx.content).buildings.get(world.get(building, Building).buildingType);
  return next?.upgradeTarget !== undefined && tierWithoutRoom(world, ctx, building) === next.upgradeTarget;
}

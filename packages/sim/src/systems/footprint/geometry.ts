import {
  type BuildingFootprint,
  type ContentSet,
  type FootprintCell,
  footprintCellDx,
  footprintCellMaxAbsDx,
  hexDistanceBetween,
} from '@open-northland/data';
import { Building, LevelPlot, Upgrading } from '../../components/index.js';
import { lookOfType } from '../../core/content-index/looks.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import { type HouseKey, houseLookOf } from '../readviews/house.js';

/** Whether two cell sets hold exactly the same nodes - the blocked-set memo verifiers' held-vs-fresh
 *  compare. */
export function sameCells(a: ReadonlySet<NodeId>, b: ReadonlySet<NodeId>): boolean {
  if (a.size !== b.size) return false;
  for (const cell of a) if (!b.has(cell)) return false;
  return true;
}

/** Whether a per-node count array is positive exactly on `cells`, the invariant a counted walk-block
 *  layer's overlay reads rely on. */
export function countsMatchCells(counts: Uint16Array, cells: ReadonlySet<NodeId>): boolean {
  let positive = 0;
  for (const count of counts) if (count > 0) positive++;
  if (positive !== cells.size) return false;
  for (const cell of cells) if ((counts[cell] ?? 0) === 0) return false;
  return true;
}

/** The footprint `house` stands on: its look's. */
export function houseFootprintOf(content: ContentSet, house: HouseKey): BuildingFootprint | undefined {
  return houseLookOf(content, house)?.footprint;
}

/** The footprint `house` stands on once raised to `targetType`, a tier of its upgrade chain: the look it
 *  takes then ({@link lookOfType}). */
export function houseUpgradeFootprintOf(
  content: ContentSet,
  house: HouseKey,
  targetType: number,
): BuildingFootprint | undefined {
  const look = houseLookOf(content, house);
  return look === undefined
    ? undefined
    : lookOfType(contentIndex(content).looks, look, targetType)?.footprint;
}

/** Translate a footprint cell list onto an anchor node, applying the odd-row parity shift
 *  (`footprintCellDx`) and dropping cells outside the terrain grid, so a border-hugging building simply
 *  blocks or reserves fewer cells than its template. */
export function translatedCells(
  terrain: TerrainGraph,
  cells: readonly FootprintCell[],
  anchorX: number,
  anchorY: number,
): NodeId[] {
  const out: NodeId[] = [];
  for (const c of cells) {
    const x = anchorX + footprintCellDx(anchorY, c);
    const y = anchorY + c.dy;
    if (terrain.inBounds(x, y)) out.push(terrain.nodeAt(x, y));
  }
  return out;
}

/** The door node of `footprint` anchored at `(anchorX, anchorY)`, or null when it has no door or the door
 *  lies off the grid. */
export function doorNodeOf(
  terrain: TerrainGraph,
  footprint: BuildingFootprint | undefined,
  anchorX: number,
  anchorY: number,
): NodeId | null {
  const door = footprint?.door;
  if (door === undefined) return null;
  const x = anchorX + footprintCellDx(anchorY, door);
  const y = anchorY + door.dy;
  return terrain.inBounds(x, y) ? terrain.nodeAt(x, y) : null;
}

/** The 1-cell footprint a footprint-less building presents to placement checks. */
export const ANCHOR_ONLY: readonly FootprintCell[] = [{ dx: 0, dy: 0 }];

/** Ground a standing building reserves against fields, including walkable margins under its art; for a
 *  {@link LevelPlot} the ground it claims alone. */
export function buildingFieldZone(world: World, content: ContentSet, e: Entity): readonly FootprintCell[] {
  const house = world.tryGet(e, Building);
  const footprint = house === undefined ? undefined : houseFootprintOf(content, house);
  if (footprint?.reserved.length && world.has(e, LevelPlot)) return buildingClaimOf(world, content, e).zone;
  return fieldZoneOf(footprint);
}

function fieldZoneOf(footprint: BuildingFootprint | undefined): readonly FootprintCell[] {
  if (footprint?.reserved.length) return footprint.reserved;
  if (footprint?.blocked.length) return footprint.blocked;
  return ANCHOR_ONLY;
}

const fieldZoneReaches = new WeakMap<ContentSet, number>();

/** The Chebyshev bound of every look's {@link buildingFieldZone} in `content`: the box a building-index
 *  query spans to hold every building whose zone can cover a node. */
export function fieldZoneReach(content: ContentSet): number {
  let reach = fieldZoneReaches.get(content);
  if (reach === undefined) {
    reach = 0;
    for (const look of contentIndex(content).looks.byId)
      for (const c of fieldZoneOf(look.footprint))
        reach = Math.max(reach, footprintCellMaxAbsDx(c), Math.abs(c.dy));
    fieldZoneReaches.set(content, reach);
  }
  return reach;
}

const levelGrounds = new WeakMap<BuildingFootprint, readonly FootprintCell[]>();

/** The part of `footprint.reserved` its own level needs: its walls, its door and the margin round both. The
 *  records draw one margin for the whole chain, so a margin cell goes with this level when it touches it or
 *  lies as near to it as to the chain's largest body. Approximation: no source gives a margin per level. */
export function levelGroundOf(footprint: BuildingFootprint): readonly FootprintCell[] {
  const held = levelGrounds.get(footprint);
  if (held !== undefined) return held;
  const { blocked, familyBody, reserved, door } = footprint;
  let ground: readonly FootprintCell[] = reserved.length > 0 ? reserved : ANCHOR_ONLY;
  if (blocked.length > 0 && blocked.length < familyBody.length) {
    const own = door === undefined ? blocked : [...blocked, door];
    const nearest = (c: FootprintCell, cells: readonly FootprintCell[]): number =>
      cells.reduce((least, at) => Math.min(least, hexDistanceBetween(c.dx, c.dy, at.dx, at.dy)), Infinity);
    ground = reserved.filter((c) => {
      const distance = nearest(c, own);
      return distance <= 1 || distance <= nearest(c, familyBody);
    });
  }
  levelGrounds.set(footprint, ground);
  return ground;
}

/** The walls of `footprint`'s own level, anchor-relative; its family body where the content gives none. */
export function levelBodyOf(footprint: BuildingFootprint): readonly FootprintCell[] {
  if (footprint.blocked.length > 0) return footprint.blocked;
  return footprint.familyBody.length > 0 ? footprint.familyBody : ANCHOR_ONLY;
}

const upgradeReserves = new WeakMap<ContentSet, Map<number, readonly FootprintCell[]>>();

/** The `blocked` cells of every level above `house` in its chain, less its own, kept per content
 *  and house. A cell only a lower level stood on is no upgrade's ground. A footprint without walls,
 *  as the approximate catalog's, has no growth to tell from its body. */
export function upgradeReserveCells(content: ContentSet, house: HouseKey): readonly FootprintCell[] {
  let byLook = upgradeReserves.get(content);
  if (byLook === undefined) {
    byLook = new Map();
    upgradeReserves.set(content, byLook);
  }
  const held = byLook.get(house.look);
  if (held !== undefined) return held;
  const look = houseLookOf(content, house);
  const standing = look?.footprint?.blocked ?? [];
  const cells: FootprintCell[] = [];
  if (look !== undefined && standing.length > 0) {
    const buildingType = look.typeId;
    const seen = new Set(standing.map((c) => `${c.dx},${c.dy}`));
    const buildings = contentIndex(content).buildings;
    const climbed = new Set([buildingType]);
    for (let next = buildings.get(buildingType)?.upgradeTarget; next !== undefined && !climbed.has(next); ) {
      climbed.add(next);
      for (const c of houseUpgradeFootprintOf(content, house, next)?.blocked ?? []) {
        const at = `${c.dx},${c.dy}`;
        if (seen.has(at)) continue;
        seen.add(at);
        cells.push(c);
      }
      next = buildings.get(next)?.upgradeTarget;
    }
  }
  byLook.set(house.look, cells);
  return cells;
}

/** What a standing building claims against other placements, anchor-relative. */
export interface BuildingClaim {
  /** Ground for walls: its own level's and, but for a {@link LevelPlot}, those of the levels above it. Ground
   *  only a lower level stood on is let go, so a road reaches a door set back over it. */
  readonly body: readonly FootprintCell[];
  /** `body` with its margins. */
  readonly zone: readonly FootprintCell[];
  /** The parts of `body` and `zone` held only for later levels. */
  readonly growthBody: readonly FootprintCell[];
  readonly growthZone: readonly FootprintCell[];
}

const NO_CELLS: readonly FootprintCell[] = [];
const ANCHOR_CLAIM: BuildingClaim = {
  body: ANCHOR_ONLY,
  zone: ANCHOR_ONLY,
  growthBody: NO_CELLS,
  growthZone: NO_CELLS,
};
const chainClaims = new WeakMap<ContentSet, Map<number, BuildingClaim>>();

/** `e`'s {@link BuildingClaim}. One being upgraded stands on the ground of the level it rises to as well. */
export function buildingClaimOf(world: World, content: ContentSet, e: Entity): BuildingClaim {
  const house = world.tryGet(e, Building);
  const footprint = house === undefined ? undefined : houseFootprintOf(content, house);
  if (house === undefined || footprint === undefined) return ANCHOR_CLAIM;
  const target = world.tryGet(e, Upgrading)?.target;
  const rising = target === undefined ? undefined : houseUpgradeFootprintOf(content, house, target);
  if (world.has(e, LevelPlot)) {
    return {
      body: unionCells(levelBodyOf(footprint), rising === undefined ? NO_CELLS : levelBodyOf(rising)),
      zone: unionCells(levelGroundOf(footprint), rising === undefined ? NO_CELLS : levelGroundOf(rising)),
      growthBody: NO_CELLS,
      growthZone: NO_CELLS,
    };
  }
  if (rising !== undefined) return chainClaimOf(footprint, chainBodyOf(content, house, footprint), rising);
  let byLook = chainClaims.get(content);
  if (byLook === undefined) {
    byLook = new Map();
    chainClaims.set(content, byLook);
  }
  let claim = byLook.get(house.look);
  if (claim === undefined) {
    claim = chainClaimOf(footprint, chainBodyOf(content, house, footprint), undefined);
    byLook.set(house.look, claim);
  }
  return claim;
}

/** The walls of `house`'s level and of those above it: its family body less the cells only a level below
 *  stood on. */
function chainBodyOf(
  content: ContentSet,
  house: HouseKey,
  { blocked, familyBody }: BuildingFootprint,
): readonly FootprintCell[] {
  const type = houseLookOf(content, house)?.typeId;
  const hasLevelBelow = type !== undefined && contentIndex(content).buildingLevelBelow.has(type);
  if (blocked.length > 0 && hasLevelBelow) return unionCells(blocked, upgradeReserveCells(content, house));
  return familyBody.length > 0 ? familyBody : ANCHOR_ONLY;
}

function chainClaimOf(
  footprint: BuildingFootprint,
  body: readonly FootprintCell[],
  rising: BuildingFootprint | undefined,
): BuildingClaim {
  const zone = footprint.reserved.length > 0 ? footprint.reserved : ANCHOR_ONLY;
  const taken = new Set(
    unionCells(levelGroundOf(footprint), rising === undefined ? NO_CELLS : levelGroundOf(rising)).map(
      cellKey,
    ),
  );
  const grown = (c: FootprintCell): boolean => !taken.has(cellKey(c));
  return { body, zone, growthBody: body.filter(grown), growthZone: zone.filter(grown) };
}

/** A footprint cell as a map key within one footprint. */
export function cellKey(c: FootprintCell): string {
  return `${c.dx},${c.dy}`;
}

function unionCells(a: readonly FootprintCell[], b: readonly FootprintCell[]): readonly FootprintCell[] {
  if (b.length === 0) return a;
  const held = new Set(a.map(cellKey));
  return [...a, ...b.filter((c) => !held.has(cellKey(c)))];
}

/** The nodes a building anchored at `(anchorHx, anchorHy)` claims for its walls. No marker stands there: the
 *  OBSTACLE channel refuses one, and a placement pushes a standing one off, so the two cannot disagree. */
export function buildingFlagBodyNodes(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  building: Entity,
  anchorHx: number,
  anchorHy: number,
): Set<NodeId> {
  return new Set(
    translatedCells(terrain, buildingClaimOf(world, content, building).body, anchorHx, anchorHy),
  );
}

/** A building's reserved build-exclusion zone as {@link NodeId}s. See {@link reservedZoneOf}. */
export interface ReservedZone {
  readonly zone: ReadonlySet<NodeId>;
  /** Chebyshev bound of the reserved cells - the box `reach` a region-index `near` query must span to be a
   *  provable superset of the zone. */
  readonly reach: number;
}

/**
 * The reserved build-exclusion zone of `building`, anchored at half-cell `(anchorHx, anchorHy)`: its type's
 * `reserved` footprint cells, the ground a {@link LevelPlot} claims, or the bare anchor for a footprint-less
 * type, translated onto the anchor.
 * Undefined when the zone is empty, which needs a fully off-grid anchor.
 */
export function reservedZoneOf(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  building: Entity,
  anchorHx: number,
  anchorHy: number,
): ReservedZone | undefined {
  const house = world.tryGet(building, Building);
  const reserved = house === undefined ? undefined : houseFootprintOf(content, house)?.reserved;
  const cells = world.has(building, LevelPlot)
    ? buildingClaimOf(world, content, building).zone
    : (reserved ?? ANCHOR_ONLY);
  const zone = new Set<NodeId>(translatedCells(terrain, cells, anchorHx, anchorHy));
  if (zone.size === 0) return undefined;
  let reach = 0;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c === undefined) continue;
    reach = Math.max(reach, footprintCellMaxAbsDx(c), Math.abs(c.dy));
  }
  return { zone, reach };
}

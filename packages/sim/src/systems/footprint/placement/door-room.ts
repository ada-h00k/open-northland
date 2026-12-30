import { type BuildingFootprint, type ContentSet, footprintCellDx } from '@open-northland/data';
import { Building, Position, Upgrading } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { BlockOverlay } from '../../../nav/block-overlay.js';
import { type HalfCellNode, hexNeighboursOf, nodeOfPosition } from '../../../nav/halfcell.js';
import { type NodeId, StepBuffer, type TerrainGraph } from '../../../nav/terrain/index.js';
import { landscapeBlocks } from '../../landscape/view.js';
import { forEachBuildingNear } from '../../spatial/buildings.js';
import { buildingBodyCells, placedWalkBody, type WalkBody, walkBodyOf } from '../building-blocked-cache.js';
import { fieldZoneReach, houseUpgradeFootprintOf, levelGroundOf } from '../geometry.js';
import { resourceBlockedLayer } from '../resource-blocked-cache.js';

/** A door that reaches this many nodes stands on open ground, fewer and it is walled in. Approximation:
 *  above the yards houses leave between them, and small enough to flood at once. */
export const OPEN_GROUND_NODES = 128;

/** A house about to stand as `footprint` at `at`: a new one, or `standing` raised to it. */
interface RisingHouse {
  readonly footprint: BuildingFootprint;
  readonly at: HalfCellNode;
  readonly standing?: Entity;
}

/** A house whose walls the check reads otherwise than they stand. */
interface Reshaped {
  readonly present: WalkBody | null;
  readonly next: WalkBody;
}

/**
 * Whether the walls of `house` would cut a door off from open ground: its own, or one of the houses round
 * it. A door that reaches none before is not held against it. Houses being upgraded count at the tier they
 * rise to. Palisades are left out, since their owner opens them, and so are settlers and vehicles.
 *
 * While the open nodes round the walls hang together, whatever passed through the walls passes round them.
 * Only a house that parts them is flooded, each time at most {@link OPEN_GROUND_NODES} nodes from a start.
 */
export function wallsInDoor(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  house: RisingHouse,
): boolean {
  const { footprint, at, standing } = house;
  const present = standing === undefined ? null : placedWalkBody(world, content, terrain, standing);
  const others = risingHousesNear(world, content, terrain, house);
  const ground: Ground = {
    terrain,
    bodies: buildingBodyCells(world, { content }, terrain),
    resources: resourceBlockedLayer(world, terrain).counts,
    landscape: landscapeBlocks(world, terrain).walkCounts,
  };
  const ring = wallRingOf(footprint, at.hy);
  const now = new Walls(ground, [...others.values()]);
  const stretches = openStretches(now, present, ring, at);
  const doorFree = footprint.door === undefined || (ring.door !== undefined && ringIds[ring.door] !== CLOSED);
  if (stretches.length === 1 && doorFree) return false;

  const next = walkBodyOf(terrain, footprint, at.hx, at.hy);
  const raised = new Walls(ground, [...others.values(), { present, next }]);
  const seen = new Set<NodeId>();
  const starts = next.door === null ? stretches : [next.door, ...stretches];
  const wasOpen = (door: NodeId | null): boolean =>
    door !== null && pocketAt(terrain, now, door, new Set()) === null;
  const doorBefore = standing === undefined ? next.door : (present?.door ?? null);
  for (const start of starts) {
    if (seen.has(start) || raised.has(start)) continue;
    const pocket = pocketAt(terrain, raised, start, seen);
    if (pocket === null) continue;
    if (next.door !== null && pocket.has(next.door) && wasOpen(doorBefore)) return true;
    let cut = false;
    const reach = fieldZoneReach(content) + pocket.size;
    forEachBuildingNear(world, terrain.xOf(start), terrain.yOf(start), reach, (e) => {
      if (cut || e === standing) return;
      const door = (others.get(e)?.next ?? placedWalkBody(world, content, terrain, e))?.door ?? null;
      cut = door !== null && pocket.has(door) && wasOpen(door);
    });
    if (cut) return true;
  }
  return false;
}

/** What closes a step, the buildings' walls as they stand among it. */
interface Ground {
  readonly terrain: TerrainGraph;
  readonly bodies: ReadonlySet<NodeId>;
  readonly resources: Uint16Array;
  readonly landscape: Uint16Array;
}

/** What closes a step once every house of `reshaped` stands at its next shape. */
class Walls implements BlockOverlay {
  /** Read only as a sign that the overlay is not empty. */
  readonly size = 1;

  constructor(
    readonly ground: Ground,
    private readonly reshaped: readonly Reshaped[],
  ) {}

  has(node: NodeId): boolean {
    const { bodies, resources, landscape } = this.ground;
    if ((resources[node] ?? 0) > 0 || (landscape[node] ?? 0) > 0) return true;
    let standing = bodies.has(node);
    for (const { present, next } of this.reshaped) {
      if (next.body.has(node)) return true;
      if (standing && present?.body.has(node) === true) standing = false;
    }
    return standing;
  }
}

/** Scratch: a ring node's id while a walker passes it, or {@link CLOSED}, and the stretch it lies in. */
const ringIds: number[] = [];
const stretchOf: number[] = [];
const CLOSED = -1;

/** One node of each connected stretch of `ring` a walker passes, once the house now standing as `present` has
 *  given its own nodes up. Fills {@link ringIds}. */
function openStretches(walls: Walls, present: WalkBody | null, ring: WallRing, at: HalfCellNode): NodeId[] {
  const { terrain } = walls.ground;
  const { nodes, links } = ring;
  for (let i = 0; i < nodes.length; i++) {
    const c = nodes[i] as HalfCellNode;
    const x = at.hx + c.hx;
    const y = at.hy + c.hy;
    ringIds[i] = CLOSED;
    stretchOf[i] = i;
    if (!terrain.inBounds(x, y)) continue;
    const node = terrain.nodeAt(x, y);
    if (!terrain.isWalkable(node) || (walls.has(node) && present?.body.has(node) !== true)) continue;
    ringIds[i] = node;
  }
  const rootOf = (i: number): number => {
    let root = i;
    while (stretchOf[root] !== root) root = stretchOf[root] as number;
    stretchOf[i] = root;
    return root;
  };
  for (const [a, b] of links) {
    const from = ringIds[a] as NodeId;
    const to = ringIds[b] as NodeId;
    if (from === CLOSED || to === CLOSED || !terrain.joined(from, to)) continue;
    stretchOf[rootOf(b)] = rootOf(a);
  }
  const stretches: NodeId[] = [];
  for (let i = 0; i < nodes.length; i++) {
    if (ringIds[i] !== CLOSED && stretchOf[i] === i) stretches.push(ringIds[i] as NodeId);
  }
  return stretches;
}

const steps = new StepBuffer();

/** Every node a walk from `start` reaches, or null when it reaches open ground: {@link OPEN_GROUND_NODES}
 *  nodes, or one of `seen`, which holds what the floods before it reached. */
function pocketAt(
  terrain: TerrainGraph,
  walls: Walls,
  start: NodeId,
  seen: Set<NodeId>,
): ReadonlySet<NodeId> | null {
  const reached = new Set<NodeId>([start]);
  let open = false;
  // The set grows while it is walked.
  for (const node of reached) {
    terrain.stepsInto(node, walls, steps);
    for (let i = 0; i < steps.length; i++) {
      const next = steps.nodeAt(i);
      // A pocket has no way out, so an earlier flood met here had found open ground.
      if (seen.has(next)) open = true;
      reached.add(next);
    }
    if (reached.size >= OPEN_GROUND_NODES) open = true;
    if (open) break;
  }
  for (const node of reached) seen.add(node);
  return open ? null : reached;
}

/** The houses being upgraded whose walls may come to touch those of `house`. */
function risingHousesNear(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  { at, standing }: RisingHouse,
): ReadonlyMap<Entity, Reshaped> {
  const near = new Map<Entity, Reshaped>();
  const reach = 2 * fieldZoneReach(content);
  for (const e of world.query(Upgrading, Building, Position)) {
    if (e === standing) continue;
    const p = world.get(e, Position);
    const { hx, hy } = nodeOfPosition(p.x, p.y);
    if (Math.abs(hx - at.hx) > reach || Math.abs(hy - at.hy) > reach) continue;
    const { target } = world.get(e, Upgrading);
    const footprint = houseUpgradeFootprintOf(content, world.get(e, Building), target);
    if (footprint === undefined) continue;
    near.set(e, {
      present: placedWalkBody(world, content, terrain, e),
      next: walkBodyOf(terrain, footprint, hx, hy),
    });
  }
  return near;
}

/** The nodes round a footprint's walls, as offsets from its anchor. */
interface WallRing {
  readonly nodes: readonly HalfCellNode[];
  /** Index pairs of {@link nodes} one step apart. */
  readonly links: readonly (readonly [number, number])[];
  /** The door's index among them; undefined for one in the walls or away from them, and for none. */
  readonly door: number | undefined;
}

const wallRings = new WeakMap<BuildingFootprint, Map<number, WallRing>>();

/** `footprint`'s {@link WallRing} from an anchor on row `anchorHy`, whose parity alone shapes it. */
function wallRingOf(footprint: BuildingFootprint, anchorHy: number): WallRing {
  const parity = anchorHy & 1;
  let rings = wallRings.get(footprint);
  if (rings === undefined) {
    rings = new Map();
    wallRings.set(footprint, rings);
  }
  const held = rings.get(parity);
  if (held !== undefined) return held;
  const key = (hx: number, hy: number): string => `${hx},${hy}`;
  const walls = footprint.blocked.map((c) => ({ hx: footprintCellDx(parity, c), hy: parity + c.dy }));
  const inWalls = new Set(walls.map((c) => key(c.hx, c.hy)));
  const nodes: HalfCellNode[] = [];
  const indices = new Map<string, number>();
  for (const wall of walls) {
    for (const { hx, hy } of hexNeighboursOf(wall.hx, wall.hy)) {
      const at = key(hx, hy);
      if (inWalls.has(at) || indices.has(at)) continue;
      indices.set(at, nodes.length);
      nodes.push({ hx, hy: hy - parity });
    }
  }
  const links: [number, number][] = [];
  nodes.forEach((node, i) => {
    for (const { hx, hy } of hexNeighboursOf(node.hx, node.hy + parity)) {
      const other = indices.get(key(hx, hy));
      if (other !== undefined && other > i) links.push([i, other]);
    }
  });
  const { door } = footprint;
  const ring: WallRing = {
    nodes,
    links,
    door: door === undefined ? undefined : indices.get(key(footprintCellDx(parity, door), parity + door.dy)),
  };
  rings.set(parity, ring);
  return ring;
}

const keptRings = new WeakMap<BuildingFootprint, boolean>();

/** Whether the ground a house of `footprint` takes for its own level holds every node round its walls: a
 *  placement then leaves them open, and can wall in no door. */
export function keepsWayRound(footprint: BuildingFootprint): boolean {
  let kept = keptRings.get(footprint);
  if (kept === undefined) {
    const ground = new Set(levelGroundOf(footprint).map((c) => `${footprintCellDx(0, c)},${c.dy}`));
    kept = wallRingOf(footprint, 0).nodes.every((c) => ground.has(`${c.hx},${c.hy}`));
    keptRings.set(footprint, kept);
  }
  return kept;
}

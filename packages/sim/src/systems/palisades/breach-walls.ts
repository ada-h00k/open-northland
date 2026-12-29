import {
  Building,
  combatEnemyMask,
  Health,
  Owner,
  Palisade,
  PalisadeBlocking,
  Position,
} from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { BlockLanes, BlockOverlay } from '../../nav/block-overlay.js';
import { nodeOfPosition } from '../../nav/halfcell.js';
import { findPath, GoalSweep, type SearchStats } from '../../nav/pathfinding/index.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import { mayBreakWall } from '../conflict/targeting.js';
import type { SystemContext } from '../context.js';
import { buildingWalkBodyOf } from '../footprint/blocked.js';
import { translatedCells } from '../footprint/geometry.js';
import { walkBlockMask } from '../footprint/walk-block-mask.js';
import { isWallBuilding } from '../readviews/index.js';
import { hexNodeDistance } from '../spatial/metric.js';
import { canonicalById } from '../spatial/nodes.js';
import { BREACH_SPREAD, BreachLine, type WallGround } from './breach-line.js';

/** Which walls a breach may pick: a player's order breaks any wall its unit may attack, a fighter's own
 *  chase only an enemy's, so a map's ownerless wall stays up unless the player sends someone at it. */
export type BreachableWalls = 'attackable' | 'enemy';

/** The walls' cells a march plans for beyond the standing bodies: the passages of open enemy gates. */
type ProjectedGates = ReadonlyMap<NodeId, Entity>;

/** The admitted wall bodies, palisades and wall buildings, each cell assigned to its lowest-id wall. */
export function standingWallAt(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  admits: (wall: Entity) => boolean,
  options: {
    readonly projected?: ProjectedGates | undefined;
    readonly includeGatePassages?: boolean;
  } = {},
): Map<NodeId, Entity> {
  const wallAt = new Map<NodeId, Entity>();
  for (const wall of canonicalById(world.query(PalisadeBlocking, Palisade, Position))) {
    if (!admits(wall)) continue;
    const at = world.get(wall, Position);
    const { hx, hy } = nodeOfPosition(at.x, at.y);
    const body = world.get(wall, Palisade);
    const cells = options.includeGatePassages && body.gate !== null ? body.placementWalk : body.walk;
    for (const cell of translatedCells(terrain, cells, hx, hy)) {
      if (!wallAt.has(cell)) wallAt.set(cell, wall);
    }
  }
  for (const wall of world.query(Building, Position)) {
    if (!isWallBuilding(world, ctx, wall) || !admits(wall)) continue;
    for (const cell of buildingWalkBodyOf(world, ctx, terrain, wall)?.body ?? []) {
      const prior = wallAt.get(cell);
      if (prior === undefined || wall < prior) wallAt.set(cell, wall);
    }
  }
  for (const [cell, wall] of options.projected ?? []) {
    if (!admits(wall)) continue;
    const prior = wallAt.get(cell);
    if (prior === undefined || wall < prior) wallAt.set(cell, wall);
  }
  return wallAt;
}

/** Each wall's cells in `wallAt`. */
export function wallCellsOf(wallAt: ReadonlyMap<NodeId, Entity>): Map<Entity, NodeId[]> {
  const cellsOf = new Map<Entity, NodeId[]>();
  for (const [cell, wall] of wallAt) {
    const cells = cellsOf.get(wall);
    if (cells === undefined) cellsOf.set(wall, [cell]);
    else cells.push(cell);
  }
  return cellsOf;
}

/** What still blocks with the walls of `wallAt` taken for open ground, copied once into a byte per node, so
 *  a route search over a large map reads an array. */
class OpenedBlocks implements BlockOverlay {
  private readonly lanes: BlockLanes;
  readonly size: number;

  constructor(blocked: BlockOverlay, wallAt: ReadonlyMap<NodeId, Entity>, nodeCount: number) {
    const bytes = new Uint8Array(nodeCount);
    for (let node = 0; node < nodeCount; node++) if (blocked.has(node as NodeId)) bytes[node] = 1;
    for (const cell of wallAt.keys()) bytes[cell] = 0;
    this.lanes = { bytes, extra: undefined, players: undefined, hostile: 0 };
    this.size = blocked.size;
  }

  has(node: NodeId): boolean {
    return this.lanes.bytes[node] === 1;
  }

  blockLanes(): BlockLanes {
    return this.lanes;
  }
}

/** How many steps apart two breakers' goals must lie for neither to share the other's searches: the width of
 *  the stretch a squad fells, which spreads to either side of where its route meets the line. Authored. */
const SHARED_GOAL_REACH = 2 * BREACH_SPREAD;

/**
 * The share of the map's nodes the breakers sent to one place may settle in searches of their own before one
 * sweep serves the rest. Authored: a cost guard. Between the seats' starts of the shipped maps a sweep costs
 * what searches over a fifth to an eleventh of the nodes do; the limit lies above that, so that an ordinary
 * squad, whose men then meet the wall more spread out, finds its own ways.
 */
const OWN_SEARCH_NODE_SHARE = 4;

/** The searches one tick's breakers made for one place. */
interface SharedGoal {
  readonly goal: NodeId;
  /** What the breakers' own searches settled. */
  readonly own: SearchStats;
  sweep: GoalSweep | undefined;
}

/** The walls one side may break under one overlay, and what its breakers share of the way through them. */
export class BreachWalls implements WallGround {
  readonly wallAt: ReadonlyMap<NodeId, Entity>;
  readonly cellsOf: ReadonlyMap<Entity, readonly NodeId[]>;
  private openedBlocks: BlockOverlay | undefined;
  private readonly lines = new Map<Entity, Map<NodeId, BreachLine>>();
  /** The places the breakers of tick {@link askedAt} are sent to, over the ground as it stood at the
   *  resistance clock {@link askedGround}. */
  private readonly goals: SharedGoal[] = [];
  private askedAt = -1;
  private askedGround = -1;

  constructor(
    readonly terrain: TerrainGraph,
    readonly blocked: BlockOverlay,
    wallAt: ReadonlyMap<NodeId, Entity>,
  ) {
    this.wallAt = wallAt;
    this.cellsOf = wallCellsOf(wallAt);
  }

  /** {@link blocked} with every one of these walls taken for open ground. */
  get opened(): BlockOverlay {
    this.openedBlocks ??= new OpenedBlocks(this.blocked, this.wallAt, this.terrain.nodeCount);
    return this.openedBlocks;
  }

  /**
   * The route from `start` towards `goal` over {@link opened}, or null. The first breakers of a tick search on
   * their own; past {@link OWN_SEARCH_NODE_SHARE} one sweep leads the rest, each by his own cheapest way, to
   * the first goal asked for in that place. `joined` tells whether two goals lie on the same side of the
   * walls. What a breaker gets follows the order of asking, so nothing here outlives its tick: a peer joining
   * from a save holds none of it.
   */
  routeTowards(
    start: NodeId,
    goal: NodeId,
    tick: number,
    joined: (a: NodeId, b: NodeId) => boolean,
  ): readonly NodeId[] | null {
    const { terrain, opened } = this;
    const shared = this.sharedGoal(goal, tick, joined);
    if (shared.own.explored * OWN_SEARCH_NODE_SHARE < terrain.nodeCount)
      return findPath(terrain, start, goal, opened, shared.own);
    shared.sweep ??= new GoalSweep(terrain, shared.goal, opened);
    return shared.sweep.routeFrom(start);
  }

  /** The nearest of this tick's goals under {@link SHARED_GOAL_REACH} away on the side of `goal`, else `goal`
   *  itself, taken in. */
  private sharedGoal(goal: NodeId, tick: number, joined: (a: NodeId, b: NodeId) => boolean): SharedGoal {
    const ground = this.terrain.resistanceClock;
    if (this.askedAt !== tick || this.askedGround !== ground) {
      this.askedAt = tick;
      this.askedGround = ground;
      this.goals.length = 0;
    }
    let nearest: SharedGoal | undefined;
    let distance = SHARED_GOAL_REACH;
    for (const held of this.goals) {
      const apart = hexNodeDistance(this.terrain, goal, held.goal);
      if (apart >= distance || (apart > 0 && !joined(goal, held.goal))) continue;
      nearest = held;
      distance = apart;
    }
    if (nearest === undefined) {
      nearest = { goal, own: { explored: 0 }, sweep: undefined };
      this.goals.push(nearest);
    }
    return nearest;
  }

  /** Let go of the searches, which hold a number for every node of the map. */
  dropSearches(): void {
    this.goals.length = 0;
  }

  /** The line a route meets at the wall `first`, coming from the node `approach`. */
  lineAt(first: Entity, approach: NodeId): BreachLine {
    let byApproach = this.lines.get(first);
    if (byApproach === undefined) {
      byApproach = new Map();
      this.lines.set(first, byApproach);
    }
    let line = byApproach.get(approach);
    if (line === undefined) {
      line = new BreachLine(this, first, approach);
      byApproach.set(approach, line);
    }
    return line;
  }
}

interface HeldWalls {
  /** Who asked first; the entry serves every player with the same {@link enemies}. */
  readonly player: number;
  readonly enemies: number;
  readonly admitted: BreachableWalls;
  readonly projected: ProjectedGates | undefined;
  readonly walls: BreachWalls;
  /** {@link BreachWalls.wallAt} read afresh, for the verifier. */
  readonly derive: () => ReadonlyMap<NodeId, Entity>;
}

/** One world's {@link BreachWalls}, dropped when a wall, an owner, a wall's hitpoints or the walk block
 *  changes: a whole army ordered past a wall asks within one pass, which writes none of them. Derived,
 *  never hashed. */
interface HeldBreachWalls {
  readonly terrain: TerrainGraph;
  inputs: number;
  blockVersion: number;
  readonly held: HeldWalls[];
}

const heldByWorld = new WeakMap<World, HeldBreachWalls>();

/** A sum of counters that only grow, so any write to what {@link standingWallAt} and {@link mayBreakWall}
 *  read moves it; whom a player fights is part of the held key instead. */
function wallInputs(world: World): number {
  let version = 0;
  for (const component of [Palisade, PalisadeBlocking, Building, Owner, Health]) {
    version += world.componentGeneration(component) + world.componentValueGeneration(component);
  }
  return version;
}

/**
 * The walls `player`'s units may break under `blocked`, the walk blocks its breaker routes by, with the open
 * enemy gates a march plans for `projected` onto them.
 */
export function breachWalls(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  admitted: BreachableWalls,
  blocked: BlockOverlay,
  projected: ProjectedGates | undefined,
): BreachWalls {
  const inputs = wallInputs(world);
  const blockVersion = walkBlockMask(world, ctx, terrain).version;
  let memo = heldByWorld.get(world);
  if (memo === undefined || memo.terrain !== terrain) {
    memo = { terrain, inputs, blockVersion, held: [] };
    heldByWorld.set(world, memo);
    world.registerCacheVerifier('breachWalls', () => verifyBreachWalls(world));
  } else if (memo.inputs !== inputs || memo.blockVersion !== blockVersion) {
    memo.inputs = inputs;
    memo.blockVersion = blockVersion;
    memo.held.length = 0;
  }
  const enemies = combatEnemyMask(world, player);
  const held = memo.held.find(
    (entry) =>
      entry.enemies === enemies &&
      entry.admitted === admitted &&
      entry.projected === projected &&
      entry.walls.blocked === blocked,
  );
  if (held !== undefined) return held.walls;
  const derive = () =>
    standingWallAt(
      world,
      ctx,
      terrain,
      (wall) => (admitted === 'attackable' || world.has(wall, Owner)) && mayBreakWall(world, player, wall),
      { projected },
    );
  const walls = new BreachWalls(terrain, blocked, derive());
  memo.held.push({ player, enemies, admitted, projected, walls, derive });
  return walls;
}

/** Drop what this tick's breakers searched, once the last of them has asked. */
export function endBreachSearches(world: World): void {
  for (const { walls } of heldByWorld.get(world)?.held ?? []) walls.dropSearches();
}

function verifyBreachWalls(world: World): string[] {
  const memo = heldByWorld.get(world);
  if (memo === undefined || memo.inputs !== wallInputs(world)) return [];
  const stale = memo.held.some(({ player, enemies, walls: { wallAt }, derive }) => {
    if (combatEnemyMask(world, player) !== enemies) return false;
    const fresh = derive();
    return fresh.size !== wallAt.size || [...fresh].some(([cell, wall]) => wallAt.get(cell) !== wall);
  });
  return stale ? ['breachWalls holds other walls than a re-derivation'] : [];
}

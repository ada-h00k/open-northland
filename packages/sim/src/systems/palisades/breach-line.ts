import type { Entity } from '../../ecs/world.js';
import type { BlockOverlay } from '../../nav/block-overlay.js';
import { hexNeighboursOf } from '../../nav/halfcell.js';
import { type NodeId, StepBuffer, type TerrainGraph } from '../../nav/terrain/index.js';
import { manhattan } from '../spatial/metric.js';

/** A wall to break and the node to break it from, or null when no free one was found on the near side. */
export interface Breach {
  readonly wall: Entity;
  readonly stand: NodeId | null;
}

/** How many joints along the line from the first wall on the route a squad spreads its breakers. */
export const BREACH_SPREAD = 12;
/** How far from the line the near-side walk reaches, in lattice steps: past a post's own neighbours to the
 *  row behind them, so the walk follows the line round its turns. */
const NEAR_SIDE_REACH = 2;
/** How far from the line the walk through a fallen segment reaches: one step past the near side, so a second
 *  line close behind is crossed too. */
const THROUGH_REACH = NEAR_SIDE_REACH + 1;

/** The walls a breaker may fell, over the ground they stand on. */
export interface WallGround {
  readonly terrain: TerrainGraph;
  /** What blocks the breakers' walk, the walls included. */
  readonly blocked: BlockOverlay;
  /** Each cell of the walls' bodies, to its lowest-id wall. */
  readonly wallAt: ReadonlyMap<NodeId, Entity>;
  /** Each wall's cells in {@link wallAt}. */
  readonly cellsOf: ReadonlyMap<Entity, readonly NodeId[]>;
}

/** One segment of a line and the near-side nodes beside it, nearest the approach first. */
interface LineWall {
  readonly wall: Entity;
  readonly cells: readonly NodeId[];
  readonly stands: readonly NodeId[];
  /** Per stand asked about: whether this segment's fall opens the way from it past the first wall. */
  readonly opensFrom: Map<NodeId, boolean>;
}

/**
 * The stretch of wall a squad fells where its route meets the line: from the wall `first` on the route,
 * reached from the node `approach`, along the joined segments. The near side is walked from the approach,
 * so a node on the far side, which no route reaches, is never dealt. Project rule. Every walk stays within
 * {@link THROUGH_REACH} of the segments up to {@link BREACH_SPREAD} joints away, so the cost is that strip,
 * once per line and once more per segment and stand tried.
 */
export class BreachLine {
  private readonly walls: readonly LineWall[];
  private readonly strip: ReadonlyMap<NodeId, number>;
  /** The ground right behind the first wall, off the near side. */
  private readonly beyondFirst: readonly NodeId[];
  private readonly steps = new StepBuffer();

  constructor(
    private readonly ground: WallGround,
    private readonly first: Entity,
    approach: NodeId,
  ) {
    const { terrain, blocked, cellsOf } = ground;
    const joints = joinedWalls(ground, first);
    const strip = lineStrip(
      terrain,
      [...joints.keys()].flatMap((wall) => cellsOf.get(wall) ?? []),
    );
    this.strip = strip;
    const nearSide = this.walk(blocked, NEAR_SIDE_REACH, approach);
    const besides = (node: NodeId, cells: readonly NodeId[]): boolean =>
      cells.some((cell) => manhattan(terrain, node, cell) === 1);
    const firstCells = cellsOf.get(first) ?? [];
    this.beyondFirst = [...strip]
      .filter(
        ([node, reach]) =>
          reach === 1 &&
          !nearSide.has(node) &&
          terrain.isWalkable(node) &&
          !blocked.has(node) &&
          besides(node, firstCells),
      )
      .map(([node]) => node);
    const byApproach = (a: NodeId, b: NodeId): number =>
      manhattan(terrain, a, approach) - manhattan(terrain, b, approach) || a - b;
    this.walls = [...joints]
      .sort(([a, jointsA], [b, jointsB]) => jointsA - jointsB || a - b)
      .map(([wall]) => {
        const cells = cellsOf.get(wall) ?? [];
        const stands = [...nearSide].filter((node) => besides(node, cells)).sort(byApproach);
        return { wall, cells, stands, opensFrom: new Map() };
      });
  }

  /**
   * One breaker to a node: the nearest near-side node beside the first wall not `held`, else beside the
   * nearest joined segment whose fall opens onto the ground behind the first one, so a squad fells the
   * line along its length instead of queueing at one post.
   */
  deal(held: ReadonlySet<NodeId>): Breach {
    for (const segment of this.walls) {
      const stand = segment.stands.find((node) => !held.has(node));
      if (stand === undefined) continue;
      if (segment.wall !== this.first && !this.opensBehindFirst(segment, stand)) continue;
      return { wall: segment.wall, stand };
    }
    return { wall: this.first, stand: null };
  }

  /** Whether the fall of `segment` leads from `stand` to the ground behind the first wall; true when that
   *  wall has none. */
  private opensBehindFirst(segment: LineWall, stand: NodeId): boolean {
    if (this.beyondFirst.length === 0) return true;
    let opens = segment.opensFrom.get(stand);
    if (opens === undefined) {
      const { blocked } = this.ground;
      const through: BlockOverlay = {
        has: (node) => !segment.cells.includes(node) && blocked.has(node),
        get size() {
          return blocked.size;
        },
      };
      const reached = this.walk(through, THROUGH_REACH, stand);
      opens = this.beyondFirst.some((node) => reached.has(node));
      segment.opensFrom.set(stand, opens);
    }
    return opens;
  }

  /** The nodes `from` reaches under `blocked` without leaving the part of the strip within `reach` of the
   *  line. */
  private walk(blocked: BlockOverlay, reach: number, from: NodeId): Set<NodeId> {
    const { strip, steps } = this;
    const seen = new Set<NodeId>([from]);
    const queue = [from];
    for (let at = 0; at < queue.length; at++) {
      const node = queue[at];
      if (node === undefined) continue;
      this.ground.terrain.stepsInto(node, blocked, steps);
      for (let i = 0; i < steps.length; i++) {
        const next = steps.at(i).node;
        if (seen.has(next) || (strip.get(next) ?? Number.POSITIVE_INFINITY) > reach) continue;
        seen.add(next);
        queue.push(next);
      }
    }
    return seen;
  }
}

/** The walls joined to `first` along its line within {@link BREACH_SPREAD} joints, each with its joint count,
 *  nearest first. */
export function joinedWalls(
  { terrain, wallAt, cellsOf }: Pick<WallGround, 'terrain' | 'wallAt' | 'cellsOf'>,
  first: Entity,
): Map<Entity, number> {
  const joints = new Map<Entity, number>([[first, 0]]);
  const walls: Entity[] = [first];
  for (let at = 0; at < walls.length; at++) {
    const wall = walls[at];
    if (wall === undefined) continue;
    const depth = joints.get(wall) ?? 0;
    if (depth >= BREACH_SPREAD) continue;
    for (const cell of cellsOf.get(wall) ?? []) {
      const { x, y } = terrain.coordsOf(cell);
      for (const n of hexNeighboursOf(x, y)) {
        if (!terrain.inBounds(n.hx, n.hy)) continue;
        const next = wallAt.get(terrain.nodeAt(n.hx, n.hy));
        if (next === undefined || joints.has(next)) continue;
        joints.set(next, depth + 1);
        walls.push(next);
      }
    }
  }
  return joints;
}

/** Every node within {@link THROUGH_REACH} lattice steps of `cells`, with its distance to the nearest. */
function lineStrip(terrain: TerrainGraph, cells: readonly NodeId[]): Map<NodeId, number> {
  const strip = new Map<NodeId, number>();
  for (const cell of cells) {
    const { x, y } = terrain.coordsOf(cell);
    for (let dy = -THROUGH_REACH; dy <= THROUGH_REACH; dy++) {
      const span = THROUGH_REACH - Math.abs(dy);
      for (let dx = -span; dx <= span; dx++) {
        if (!terrain.inBounds(x + dx, y + dy)) continue;
        const node = terrain.nodeAt(x + dx, y + dy);
        const reach = Math.abs(dx) + Math.abs(dy);
        if (reach < (strip.get(node) ?? Number.POSITIVE_INFINITY)) strip.set(node, reach);
      }
    }
  }
  return strip;
}

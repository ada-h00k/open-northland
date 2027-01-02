import { footprintCellDx, HEX_EDGE_COUNT } from '@open-northland/data';
import { MAX_PLAYERS } from '../../../../components/index.js';
import { NodeMask } from '../../../../nav/block-overlay.js';
import type { HalfCellNode } from '../../../../nav/halfcell.js';
import { nearestUnblockedNode } from '../../../../nav/nearest.js';
import {
  DEFAULT_NODE_ROUGHNESS,
  NO_READMITTED,
  type NodeId,
  STEP_ROWS,
  StepGate,
  type TerrainGraph,
} from '../../../../nav/terrain/index.js';
import { placementBlockCells } from '../../../landscape/footprint.js';
import { authoredLandscapes } from '../../../landscape/view.js';

// The map's ground as it lay at the start: what a seat may know of every road on it. Everything here
// follows from the immutable terrain, so it is kept for the whole match and rebuilt the same after a load.

/** What {@link MarchField.lengthAt} reads for ground no march from the seed reaches. */
export const UNREACHED = 0xffff;

/** One hex node of open grass, a half column, in the units a {@link MarchField} measures by: an eighth of a
 *  tile times the ground's roughness, since the route search weighs a step by both. A step across rows is
 *  three quarters of it (`ROW_EDGE`). */
const COLUMN_STEP_UNITS = 4;
const ROW_STEP_UNITS = 3;
export const NODE_UNITS = COLUMN_STEP_UNITS * DEFAULT_NODE_ROUGHNESS;

/** The most a step onto `node` adds to a march. */
export function stepOnto(terrain: TerrainGraph, node: NodeId): number {
  return COLUMN_STEP_UNITS * roughnessAt(terrain, node);
}

function roughnessAt(terrain: TerrainGraph, node: NodeId): number {
  return Math.min(MAX_ROUGHNESS, Math.max(1, terrain.roughnessAt(node)));
}

/** The roughest ground a step is weighed by, over the 0 to 5 the maps carry: a bound for the flood's
 *  buckets, never met. */
const MAX_ROUGHNESS = 7;

/** How long the march is from one node to every node of its ground, as the route search weighs it but for the
 *  roads the players lay. */
export interface MarchField {
  /** The open node the march sets out from: the asked one, or the nearest one clear of the landscape. */
  readonly seed: NodeId;
  lengthAt(node: NodeId): number;
}

/** The walk blocks of the landscape the map was laid with: its rocks and trees, the harvestable ones
 *  included, for an army walks round a wood nobody has felled. */
function startBlocks(terrain: TerrainGraph): NodeMask {
  const mask = new NodeMask(terrain.nodeCount);
  const { placements, types } = authoredLandscapes(terrain);
  for (let i = 0; i < placements.length; i++) {
    const type = types.get(placements.typeId(i));
    if (type === undefined) continue;
    const hx = placements.hx(i);
    const hy = placements.hy(i);
    for (const cell of placementBlockCells(type, placements.level(i)).walk) {
      const x = hx + footprintCellDx(hy, cell);
      const y = hy + cell.dy;
      if (terrain.inBounds(x, y)) mask.set(terrain.nodeAt(x, y), true);
    }
  }
  return mask;
}

/** How many floods a terrain keeps, the least lately asked dropped first (authored): one per seat start of a
 *  full map and a few from elsewhere, at two bytes a node each. A dropped one is flooded again when asked. */
const HELD_FIELDS = MAX_PLAYERS + 4;

/** One terrain's {@link MarchField}s, one flood of the seed's ground each: a match asks for about one per
 *  seat start. */
class StartGround {
  private readonly blocks: NodeMask;
  private readonly fields = new Map<NodeId, MarchField | null>();

  constructor(private readonly terrain: TerrainGraph) {
    this.blocks = startBlocks(terrain);
  }

  holds(at: HalfCellNode): boolean {
    return this.fields.has(this.terrain.nodeAtClamped(at.hx, at.hy));
  }

  from(at: HalfCellNode): MarchField | null {
    const asked = this.terrain.nodeAtClamped(at.hx, at.hy);
    let field = this.fields.get(asked);
    if (field === undefined) {
      const seed = nearestUnblockedNode(this.terrain, asked, this.blocks);
      field = seed === null ? null : this.flood(seed);
    } else this.fields.delete(asked);
    this.fields.set(asked, field);
    if (this.fields.size > HELD_FIELDS) {
      const oldest = this.fields.keys().next().value;
      if (oldest !== undefined) this.fields.delete(oldest);
    }
    return field;
  }

  /** A shortest-path flood over small integer costs: a ring of buckets, one per cost a step can add, taken in
   *  turn, so the nodes settle in order of length without a heap. */
  private flood(seed: NodeId): MarchField {
    const { terrain, blocks } = this;
    const lengths = new Uint16Array(terrain.nodeCount).fill(UNREACHED);
    const gate = new StepGate();
    terrain.resetGate(gate, 'land', blocks, NO_READMITTED);
    const { lane } = gate;
    const buckets: number[][] = Array.from({ length: COLUMN_STEP_UNITS * MAX_ROUGHNESS + 1 }, () => []);
    lengths[seed] = 0;
    buckets[0]?.push(seed);
    for (let length = 0, waiting = 1; waiting > 0 && length < UNREACHED; length++) {
      const bucket = buckets[length % buckets.length] ?? [];
      waiting -= bucket.length;
      // A step costs at least one unit and at most a turn of the ring, so nothing joins the bucket in hand.
      for (let i = 0; i < bucket.length; i++) {
        const node = (bucket[i] ?? 0) as NodeId;
        if (lengths[node] !== length) continue;
        const open = lane[node] ?? 0;
        const offsets = terrain.stepOffsets(terrain.yOf(node));
        for (let edge = 0; edge < HEX_EDGE_COUNT; edge++) {
          if ((open & (1 << edge)) === 0) continue;
          const to = (node + (offsets[edge] ?? 0)) as NodeId;
          if (gate.closes(to)) continue;
          const stride = STEP_ROWS[edge] === 0 ? COLUMN_STEP_UNITS : ROW_STEP_UNITS;
          const next = length + stride * roughnessAt(terrain, to);
          if (next >= (lengths[to] ?? 0)) continue;
          lengths[to] = next;
          buckets[next % buckets.length]?.push(to);
          waiting++;
        }
      }
      bucket.length = 0;
    }
    return { seed, lengthAt: (node) => lengths[node] ?? UNREACHED };
  }
}

const grounds = new WeakMap<TerrainGraph, StartGround>();

function startGroundOf(terrain: TerrainGraph): StartGround {
  let ground = grounds.get(terrain);
  if (ground === undefined) {
    ground = new StartGround(terrain);
    grounds.set(terrain, ground);
  }
  return ground;
}

/** The march from `at` over the ground as the map was laid, or null for a spot no open ground lies by. */
export function marchOverStartGround(terrain: TerrainGraph, at: HalfCellNode): MarchField | null {
  return startGroundOf(terrain).from(at);
}

/** Flood the ground from the first of `spots` not held yet, ahead of the one who asks for all of them. It
 *  changes no answer, only when the floods are paid for. */
export function floodNextOf(terrain: TerrainGraph, spots: readonly HalfCellNode[]): void {
  const ground = startGroundOf(terrain);
  const next = spots.find((at) => !ground.holds(at));
  if (next !== undefined) ground.from(next);
}

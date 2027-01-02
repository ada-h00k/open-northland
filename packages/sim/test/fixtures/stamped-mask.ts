import { type BlockLanes, NodeMask } from '../../src/nav/block-overlay.js';
import { NodeChangeStamps } from '../../src/nav/change-stamps.js';
import type { NodeArea } from '../../src/nav/halfcell.js';
import type { FlipStampedBlocks } from '../../src/nav/pathfinding/cluster-regions.js';
import type { NodeId, TerrainGraph } from '../../src/nav/terrain/index.js';

/** A walk-block mask that stamps its flips as the world's structure mask does, flipped by hand. Nodes set in
 *  `extra` are blocked besides, and its owner flips them unstamped. */
export class StampedMask implements FlipStampedBlocks {
  private readonly mask: NodeMask;
  private readonly stamps: NodeChangeStamps;
  private readonly lanes: BlockLanes;
  version = 0;

  constructor(
    private readonly terrain: TerrainGraph,
    private readonly extra?: Uint8Array,
  ) {
    this.mask = new NodeMask(terrain.nodeCount);
    this.stamps = new NodeChangeStamps(terrain.width, terrain.height);
    this.lanes = { ...this.mask.blockLanes(), extra };
  }

  has(node: NodeId): boolean {
    return this.mask.has(node) || this.extra?.[node] === 1;
  }

  get size(): number {
    return this.mask.size + (this.extra?.includes(1) === true ? 1 : 0);
  }

  blockLanes(): BlockLanes {
    return this.lanes;
  }

  flippedSince(area: NodeArea, since: number, test: (x: number, y: number) => boolean): boolean {
    return this.stamps.anyChangedSince(area, since, test);
  }

  /** Flip `node`; `stamped: false` is the defect a cache verifier must catch. */
  flip(node: NodeId, stamped = true): void {
    this.mask.set(node, !this.mask.has(node));
    if (!stamped) return;
    this.version += 1;
    this.stamps.stamp(this.terrain.xOf(node), this.terrain.yOf(node), this.version);
  }
}
